/**
 * Descontos promocionais do aluno: reduções com descrição breve
 * (promoções, acordos, casos especiais) aplicáveis a uma parcela
 * específica ou a todas as parcelas do contrato.
 *
 * Regras:
 * - Cada desconto tem descrição obrigatória (aparece no
 *   financeiro, no recibo, no contrato e no portal da família),
 *   valor fixo em centavos por parcela OU percentual (pontos-base
 *   sobre o valor bruto da parcela, arredondado ao centavo).
 * - O desconto promocional reduz a parcela ANTES do desconto de
 *   pontualidade: o líquido é bruto − promocional − pontualidade
 *   (a pontualidade incide sobre o valor já reduzido). A multa
 *   por atraso também incide sobre o líquido após o promocional.
 * - Descontos só valem para cobranças em aberto/futuras: parcela
 *   já paga mantém o demonstrativo gravado no pagamento
 *   (`promoDiscountsApplied`) e nunca é recalculada.
 * - Vários descontos podem incidir na mesma parcela; o total
 *   nunca passa do valor bruto (aplicados na ordem cadastrada).
 */

import { isValidCents } from "../money/money";

export type PromoDiscountKind = "fixed" | "percent";

export type PromoDiscountScope =
  | { type: "all" }
  | { type: "installment"; month: number; year: number };

export interface PromotionalDiscount {
  id: string;
  /** Descrição breve obrigatória (ex.: "Promoção matrícula antecipada"). */
  description: string;
  kind: PromoDiscountKind;
  /** Valor fixo por parcela, em centavos (kind = "fixed"). */
  fixedCents?: number;
  /** Percentual em pontos-base, 1–10000 (kind = "percent"). */
  percentBps?: number;
  /** Todas as parcelas ou uma competência específica. */
  scope: PromoDiscountScope;
  active: boolean;
}

/** Desconto efetivamente aplicado numa parcela (demonstrativo). */
export interface AppliedPromoDiscount {
  description: string;
  amountCents: number;
}

export const MAX_PROMO_DISCOUNTS = 20;
export const MAX_PROMO_DESCRIPTION_LENGTH = 80;
export const MAX_PROMO_PERCENT_BPS = 10000;

function normalizeScope(raw: unknown): PromoDiscountScope | null {
  if (!raw || typeof raw !== "object") return null;
  const data = raw as Record<string, unknown>;
  if (data.type === "all") return { type: "all" };
  if (data.type === "installment") {
    const month = data.month;
    const year = data.year;
    if (
      typeof month === "number" &&
      Number.isSafeInteger(month) &&
      month >= 1 &&
      month <= 12 &&
      typeof year === "number" &&
      Number.isSafeInteger(year) &&
      year >= 2000 &&
      year <= 2100
    ) {
      return { type: "installment", month, year };
    }
  }
  return null;
}

/** Normaliza um desconto promocional (null se inválido). */
export function normalizePromoDiscount(
  raw: unknown
): PromotionalDiscount | null {
  if (!raw || typeof raw !== "object") return null;
  const data = raw as Record<string, unknown>;
  const id = typeof data.id === "string" ? data.id.trim() : "";
  const description =
    typeof data.description === "string" ? data.description.trim() : "";
  if (!id || id.length > 64) return null;
  if (!description || description.length > MAX_PROMO_DESCRIPTION_LENGTH) {
    return null;
  }
  const scope = normalizeScope(data.scope);
  if (!scope) return null;
  const active = data.active !== false;

  if (data.kind === "fixed") {
    if (!isValidCents(data.fixedCents) || data.fixedCents <= 0) return null;
    return {
      id,
      description,
      kind: "fixed",
      fixedCents: data.fixedCents,
      scope,
      active,
    };
  }
  if (data.kind === "percent") {
    const bps = data.percentBps;
    if (
      typeof bps !== "number" ||
      !Number.isSafeInteger(bps) ||
      bps < 1 ||
      bps > MAX_PROMO_PERCENT_BPS
    ) {
      return null;
    }
    return { id, description, kind: "percent", percentBps: bps, scope, active };
  }
  return null;
}

/** Normaliza a lista de descontos do aluno (inválidos são descartados). */
export function normalizePromoDiscounts(
  raw: unknown
): PromotionalDiscount[] {
  if (!Array.isArray(raw)) return [];
  const discounts: PromotionalDiscount[] = [];
  const seen = new Set<string>();
  for (const item of raw.slice(0, MAX_PROMO_DISCOUNTS)) {
    const parsed = normalizePromoDiscount(item);
    if (!parsed || seen.has(parsed.id)) continue;
    seen.add(parsed.id);
    discounts.push(parsed);
  }
  return discounts;
}

/** Normaliza o demonstrativo gravado num pagamento. */
export function normalizeAppliedPromoDiscounts(
  raw: unknown
): AppliedPromoDiscount[] {
  if (!Array.isArray(raw)) return [];
  const applied: AppliedPromoDiscount[] = [];
  for (const item of raw.slice(0, MAX_PROMO_DISCOUNTS)) {
    if (!item || typeof item !== "object") continue;
    const data = item as Record<string, unknown>;
    const description =
      typeof data.description === "string" ? data.description.trim() : "";
    if (
      !description ||
      description.length > MAX_PROMO_DESCRIPTION_LENGTH ||
      !isValidCents(data.amountCents) ||
      data.amountCents <= 0
    ) {
      continue;
    }
    applied.push({ description, amountCents: data.amountCents });
  }
  return applied;
}

/** O desconto incide nesta competência? */
export function promoAppliesTo(
  discount: PromotionalDiscount,
  month: number,
  year: number
): boolean {
  if (!discount.active) return false;
  if (discount.scope.type === "all") return true;
  return discount.scope.month === month && discount.scope.year === year;
}

/** Valor de um desconto sobre o bruto da parcela (antes do teto). */
export function promoAmountFor(
  discount: PromotionalDiscount,
  grossCents: number
): number {
  if (grossCents <= 0) return 0;
  if (discount.kind === "fixed") {
    return Math.min(discount.fixedCents ?? 0, grossCents);
  }
  return Math.round((grossCents * (discount.percentBps ?? 0)) / 10000);
}

export interface PromoApplication {
  items: AppliedPromoDiscount[];
  totalCents: number;
  /** Valor líquido da parcela após os descontos promocionais. */
  netCents: number;
}

/**
 * Descontos promocionais de uma competência sobre o valor bruto:
 * percentuais incidem sobre o bruto; o total é limitado ao bruto
 * (aplicados na ordem cadastrada, o excedente é cortado).
 */
export function promoDiscountsForCompetence(
  discounts: PromotionalDiscount[] | null | undefined,
  month: number,
  year: number,
  grossCents: number
): PromoApplication {
  const items: AppliedPromoDiscount[] = [];
  let remaining = Math.max(0, grossCents);
  for (const discount of discounts ?? []) {
    if (remaining <= 0) break;
    if (!promoAppliesTo(discount, month, year)) continue;
    const amount = Math.min(promoAmountFor(discount, grossCents), remaining);
    if (amount <= 0) continue;
    items.push({ description: discount.description, amountCents: amount });
    remaining -= amount;
  }
  const totalCents = Math.max(0, grossCents) - remaining;
  return { items, totalCents, netCents: remaining };
}

/** Rótulo do escopo para exibição ("Todas as parcelas" / "Parcela de mar/2027"). */
export function promoScopeLabel(scope: PromoDiscountScope): string {
  if (scope.type === "all") return "Todas as parcelas";
  const monthShort = [
    "jan", "fev", "mar", "abr", "mai", "jun",
    "jul", "ago", "set", "out", "nov", "dez",
  ][scope.month - 1];
  return `Parcela de ${monthShort}/${scope.year}`;
}

/** Rótulo do valor do desconto ("R$ 10,00 por parcela" / "10% por parcela"). */
export function promoValueLabel(
  discount: PromotionalDiscount,
  formatCents: (cents: number) => string
): string {
  if (discount.kind === "fixed") {
    return `${formatCents(discount.fixedCents ?? 0)} por parcela`;
  }
  const percent = (discount.percentBps ?? 0) / 100;
  const text = percent.toLocaleString("pt-BR", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
  return `${text}% por parcela`;
}
