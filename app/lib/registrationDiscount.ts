import { percentToBps } from "@/core/application/finance/financeSettings";
import {
  MAX_PROMO_DESCRIPTION_LENGTH,
  PromotionalDiscount,
  promoAmountFor,
} from "@/core/application/pricing/promotionalDiscounts";

export type RegistrationDiscountKind = "none" | "fixed" | "percent";
export type RegistrationDiscountScope = "all" | "first";

export interface RegistrationDiscountValues {
  discountKind: RegistrationDiscountKind;
  discountValue: string;
  discountDescription: string;
  discountScope: RegistrationDiscountScope;
}

/** Valor fixo do cadastro: reais inteiros ("10" = R$ 10,00 por parcela). */
export function parseWholeReaisInput(raw: string): number | null {
  const text = raw.trim().replace(/^R\$\s*/i, "");
  if (!/^\d+$/.test(text)) return null;
  const reais = Number.parseInt(text, 10);
  return Number.isSafeInteger(reais) && reais > 0 ? reais * 100 : null;
}

/** Percentual digitado ("10", "7,5") em pontos-base, ou null. */
export function parsePercentInput(raw: string): number | null {
  const text = raw.trim().replace(/%$/, "").trim();
  if (!/^\d+(?:[.,]\d{1,2})?$/.test(text)) return null;
  const percent = Number(text.replace(",", "."));
  if (!Number.isFinite(percent) || percent <= 0 || percent > 100) return null;
  const bps = percentToBps(percent);
  return bps >= 1 && bps <= 10000 ? bps : null;
}

export function registrationDiscountErrors(
  values: RegistrationDiscountValues,
  monthlyPaymentCents: number | null
): Record<string, string> {
  const errors: Record<string, string> = {};
  if (values.discountKind === "none") return errors;

  if (!values.discountDescription.trim()) {
    errors.discountDescription =
      "Informe uma descrição breve para o desconto (ex.: promoção de matrícula).";
  } else if (
    values.discountDescription.trim().length > MAX_PROMO_DESCRIPTION_LENGTH
  ) {
    errors.discountDescription = `A descrição deve ter no máximo ${MAX_PROMO_DESCRIPTION_LENGTH} caracteres.`;
  }

  if (values.discountKind === "fixed") {
    const fixedCents = parseWholeReaisInput(values.discountValue);
    if (fixedCents === null) {
      errors.discountValue =
        "Informe o desconto em reais inteiros (ex.: 10 para R$ 10,00).";
    } else if (
      monthlyPaymentCents !== null &&
      monthlyPaymentCents > 0 &&
      fixedCents > monthlyPaymentCents
    ) {
      errors.discountValue =
        "O desconto não pode ser maior que o valor da parcela.";
    }
  } else if (parsePercentInput(values.discountValue) === null) {
    errors.discountValue = "Informe um percentual entre 0,01% e 100%.";
  }

  return errors;
}

/**
 * Desconto promocional do cadastro, no mesmo formato já usado na
 * ficha do aluno: reduz a parcela antes da pontualidade e nunca
 * recalcula parcela paga.
 */
export function buildRegistrationDiscount(
  values: RegistrationDiscountValues,
  id: string,
  firstCompetence: { month: number; year: number }
): PromotionalDiscount | null {
  if (values.discountKind === "none") return null;
  const description = values.discountDescription.trim();
  const scope =
    values.discountScope === "first"
      ? {
          type: "installment" as const,
          month: firstCompetence.month,
          year: firstCompetence.year,
        }
      : { type: "all" as const };

  if (values.discountKind === "fixed") {
    const fixedCents = parseWholeReaisInput(values.discountValue);
    if (fixedCents === null || !description) return null;
    return { id, description, kind: "fixed", fixedCents, scope, active: true };
  }

  const percentBps = parsePercentInput(values.discountValue);
  if (percentBps === null || !description) return null;
  return {
    id,
    description,
    kind: "percent",
    percentBps,
    scope,
    active: true,
  };
}

/** Prévia antes/depois sobre o valor bruto da parcela. */
export function registrationDiscountPreview(
  values: RegistrationDiscountValues,
  grossCents: number | null
): { discountCents: number; netCents: number } | null {
  if (values.discountKind === "none" || !grossCents || grossCents <= 0) {
    return null;
  }
  const discount = buildRegistrationDiscount(values, "preview", {
    month: 1,
    year: 2000,
  });
  if (!discount) return null;
  const discountCents = Math.min(
    promoAmountFor(discount, grossCents),
    grossCents
  );
  return { discountCents, netCents: grossCents - discountCents };
}
