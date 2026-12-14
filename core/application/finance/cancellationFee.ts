/**
 * Taxa de cancelamento (rescisão antecipada) do contrato.
 *
 * A escola define uma regra padrão nas configurações financeiras
 * (`CancellationFeeConfig`); na hora da rescisão a regra pode ser
 * trocada — inclusive por um valor manual decidido ali. Toda
 * rescisão gera um demonstrativo (`CancellationFeeResult`) que é
 * mostrado antes de confirmar, gravado no aluno
 * (`contractTerminationFee`) e, quando há valor, vira cobrança no
 * financeiro (o "acerto de rescisão" de hoje, agora com a regra
 * aplicada registrada).
 *
 * Regras:
 * - `tabela`: recálculo pela tabela do contrato — compara a
 *   mensalidade da duração efetivamente utilizada com a cobrada
 *   e cobra a diferença pelos meses usados (comportamento
 *   histórico). Exige plano de tabela no aluno.
 * - `fixa`: valor fixo em centavos.
 * - `percentual-restante`: percentual sobre o valor restante do
 *   contrato (meses restantes × mensalidade cobrada, com
 *   arredondamento para o centavo mais próximo). Exige contrato
 *   com duração definida.
 * - `sem-taxa`: nenhuma taxa.
 * - `manual`: valor decidido na hora da rescisão.
 *
 * Fora `manual`, a taxa só existe em rescisão antecipada
 * (antes de completar a duração contratada). Contrato por tempo
 * indeterminado não tem "restante": `percentual-restante` fica
 * indisponível e `tabela` exige o plano (que tem duração).
 */

import { isValidCents } from "../money/money";
import {
  CivilDate,
  monthIndex,
  monthKeyOf,
  parseCivilDate,
} from "../dates/civilDate";
import {
  PricingPlanSnapshot,
  tierPriceForUsedMonths,
} from "../pricing/pricing";
import {
  CancellationFeeConfig,
  CancellationFeeMode,
  MAX_CANCELLATION_PERCENT_BPS,
} from "./financeSettings";

export type CancellationRule = CancellationFeeMode | "manual";

export const CANCELLATION_RULE_LABELS: Record<CancellationRule, string> = {
  tabela: "Recálculo pela tabela do contrato",
  fixa: "Taxa fixa",
  "percentual-restante": "Percentual sobre o valor restante do contrato",
  "sem-taxa": "Sem taxa de cancelamento",
  manual: "Valor definido na rescisão",
};

export interface CancellationFeeInput {
  rule: CancellationRule;
  /** Valor fixo (regra "fixa"). */
  fixedCents?: number;
  /** Percentual em pontos-base (regra "percentual-restante"). */
  percentBps?: number;
  /** Valor manual (regra "manual"). */
  manualCents?: number;
  /** Plano de tabela do aluno (regra "tabela"). */
  plan?: PricingPlanSnapshot | null;
  contractStartDate: CivilDate;
  contractEndDate: CivilDate | null;
  /** Duração contratada em meses (null = indeterminada). */
  contractedMonths: number | null;
  terminatedAt: CivilDate;
  /** Mensalidade efetivamente cobrada no contrato. */
  chargedMonthlyCents: number;
}

export interface CancellationFeeResult {
  rule: CancellationRule;
  /** Taxa calculada em centavos (0 = sem cobrança). */
  amountCents: number;
  /** A rescisão é antecipada (antes de completar o contrato)? */
  earlyTermination: boolean;
  /** A regra escolhida pode ser aplicada a este contrato? */
  available: boolean;
  /** Por que a regra não se aplica (quando available = false). */
  unavailableReason?: string;
  /** Meses efetivamente utilizados até a rescisão. */
  usedMonths: number;
  contractedMonths: number | null;
  /** Meses restantes do contrato (null = indeterminado). */
  remainingMonths: number | null;
  /** Valor restante do contrato (restantes × mensalidade cobrada). */
  remainingValueCents: number | null;
  chargedMonthlyCents: number;
  /** Mensalidade da tabela para a duração utilizada (regra "tabela"). */
  usedMonthlyCents: number | null;
  /** Diferença mensal do recálculo (regra "tabela"). */
  monthlyDifferenceCents: number | null;
  fixedCents: number | null;
  percentBps: number | null;
  manualCents: number | null;
}

/**
 * Demonstrativo gravado no aluno na rescisão (e espelhado na
 * cobrança): o termo de rescisão registra a regra aplicada a
 * partir daqui, mesmo quando a taxa é zero.
 */
export interface TerminationFeeSnapshot {
  rule: CancellationRule;
  amountCents: number;
  earlyTermination: boolean;
  usedMonths: number;
  contractedMonths: number | null;
  remainingMonths: number | null;
  remainingValueCents: number | null;
  chargedMonthlyCents: number;
  usedMonthlyCents: number | null;
  monthlyDifferenceCents: number | null;
  fixedCents: number | null;
  percentBps: number | null;
  manualCents: number | null;
}

const RULES: CancellationRule[] = [
  "tabela",
  "fixa",
  "percentual-restante",
  "sem-taxa",
  "manual",
];

export function isCancellationRule(value: unknown): value is CancellationRule {
  return typeof value === "string" && (RULES as string[]).includes(value);
}

function validCentsOrNull(value: unknown): number | null {
  return isValidCents(value) ? (value as number) : null;
}

function validMonthsOrNull(value: unknown, max = 24): number | null {
  return typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= 0 &&
    value <= max
    ? value
    : null;
}

/** Normaliza um demonstrativo gravado (null se inválido). */
export function normalizeTerminationFee(
  raw: unknown
): TerminationFeeSnapshot | null {
  if (!raw || typeof raw !== "object") return null;
  const data = raw as Record<string, unknown>;
  if (!isCancellationRule(data.rule)) return null;
  const amountCents = validCentsOrNull(data.amountCents);
  if (amountCents === null) return null;
  const usedMonths = validMonthsOrNull(data.usedMonths);
  if (usedMonths === null) return null;
  const chargedMonthlyCents = validCentsOrNull(data.chargedMonthlyCents);
  if (chargedMonthlyCents === null) return null;
  const percentBps =
    typeof data.percentBps === "number" &&
    Number.isSafeInteger(data.percentBps) &&
    data.percentBps >= 0 &&
    data.percentBps <= MAX_CANCELLATION_PERCENT_BPS
      ? data.percentBps
      : null;
  return {
    rule: data.rule,
    amountCents,
    earlyTermination: data.earlyTermination === true,
    usedMonths,
    contractedMonths: validMonthsOrNull(data.contractedMonths),
    remainingMonths: validMonthsOrNull(data.remainingMonths),
    remainingValueCents: validCentsOrNull(data.remainingValueCents),
    chargedMonthlyCents,
    usedMonthlyCents: validCentsOrNull(data.usedMonthlyCents),
    monthlyDifferenceCents: validCentsOrNull(data.monthlyDifferenceCents),
    fixedCents: validCentsOrNull(data.fixedCents),
    percentBps,
    manualCents: validCentsOrNull(data.manualCents),
  };
}

/**
 * Meses utilizados: competências do mês de início do contrato até
 * o mês da rescisão, inclusive (rescisão antes do início = 0),
 * limitadas à duração contratada quando ela existe.
 */
export function usedMonthsForTermination(
  contractStartDate: CivilDate,
  terminatedAt: CivilDate,
  contractedMonths: number | null
): number {
  const start = parseCivilDate(contractStartDate);
  const end = parseCivilDate(terminatedAt);
  if (!start || !end) return 0;
  const elapsed =
    monthIndex(end.year, end.month) - monthIndex(start.year, start.month) + 1;
  const used = Math.max(0, elapsed);
  return contractedMonths === null ? used : Math.min(used, contractedMonths);
}

function sanitizeCents(value: number | undefined): number {
  return value !== undefined && isValidCents(value) ? value : 0;
}

function sanitizeBps(value: number | undefined): number {
  return value !== undefined &&
    Number.isSafeInteger(value) &&
    value >= 0 &&
    value <= MAX_CANCELLATION_PERCENT_BPS
    ? value
    : 0;
}

/**
 * Calcula a taxa de cancelamento e o demonstrativo completo.
 * Nunca lança: regra inaplicável retorna `available: false` com
 * o motivo e valor zero.
 */
export function calculateCancellationFee(
  input: CancellationFeeInput
): CancellationFeeResult {
  const contractedMonths =
    input.contractedMonths !== null &&
    Number.isSafeInteger(input.contractedMonths) &&
    input.contractedMonths >= 1
      ? input.contractedMonths
      : null;
  const usedMonths = usedMonthsForTermination(
    input.contractStartDate,
    input.terminatedAt,
    contractedMonths
  );
  const remainingMonths =
    contractedMonths === null ? null : contractedMonths - usedMonths;
  const remainingValueCents =
    remainingMonths === null
      ? null
      : remainingMonths * input.chargedMonthlyCents;
  const endedByDate =
    input.contractEndDate !== null &&
    monthKeyOf(input.terminatedAt) >= monthKeyOf(input.contractEndDate);
  const earlyTermination =
    !endedByDate && (remainingMonths === null || remainingMonths > 0);

  const base: CancellationFeeResult = {
    rule: input.rule,
    amountCents: 0,
    earlyTermination,
    available: true,
    usedMonths,
    contractedMonths,
    remainingMonths,
    remainingValueCents,
    chargedMonthlyCents: input.chargedMonthlyCents,
    usedMonthlyCents: null,
    monthlyDifferenceCents: null,
    fixedCents: null,
    percentBps: null,
    manualCents: null,
  };

  switch (input.rule) {
    case "sem-taxa":
      return base;

    case "manual": {
      const manualCents = sanitizeCents(input.manualCents);
      // Valor manual é decisão de quem rescinde: vale mesmo sem
      // rescisão antecipada (ex.: acordo entre as partes).
      return { ...base, manualCents, amountCents: manualCents };
    }

    case "fixa": {
      const fixedCents = sanitizeCents(input.fixedCents);
      return {
        ...base,
        fixedCents,
        amountCents: earlyTermination ? fixedCents : 0,
      };
    }

    case "percentual-restante": {
      const percentBps = sanitizeBps(input.percentBps);
      if (remainingValueCents === null) {
        return {
          ...base,
          percentBps,
          available: false,
          unavailableReason:
            "Contrato por tempo indeterminado não tem valor restante para aplicar o percentual.",
        };
      }
      return {
        ...base,
        percentBps,
        amountCents: earlyTermination
          ? Math.round((remainingValueCents * percentBps) / 10000)
          : 0,
      };
    }

    case "tabela": {
      const plan = input.plan ?? null;
      if (!plan) {
        return {
          ...base,
          available: false,
          unavailableReason:
            "Este aluno não tem plano de tabela contratado, então o recálculo pela tabela não se aplica. Escolha outra regra.",
        };
      }
      if (!earlyTermination || usedMonths < 1) return base;
      const usedMonthlyCents = tierPriceForUsedMonths(plan.tiers, usedMonths);
      if (usedMonthlyCents === null) {
        return {
          ...base,
          available: false,
          unavailableReason:
            "O plano contratado não tem faixas de preço para recalcular o período utilizado.",
        };
      }
      const monthlyDifferenceCents = Math.max(
        0,
        usedMonthlyCents - input.chargedMonthlyCents
      );
      return {
        ...base,
        usedMonthlyCents,
        monthlyDifferenceCents,
        amountCents: monthlyDifferenceCents * usedMonths,
      };
    }
  }
}

/** Demonstrativo para gravar no aluno a partir do cálculo. */
export function toTerminationFeeSnapshot(
  result: CancellationFeeResult
): TerminationFeeSnapshot {
  return {
    rule: result.rule,
    amountCents: result.amountCents,
    earlyTermination: result.earlyTermination,
    usedMonths: result.usedMonths,
    contractedMonths: result.contractedMonths,
    remainingMonths: result.remainingMonths,
    remainingValueCents: result.remainingValueCents,
    chargedMonthlyCents: result.chargedMonthlyCents,
    usedMonthlyCents: result.usedMonthlyCents,
    monthlyDifferenceCents: result.monthlyDifferenceCents,
    fixedCents: result.fixedCents,
    percentBps: result.percentBps,
    manualCents: result.manualCents,
  };
}

/** Regra inicial da rescisão a partir da configuração da escola. */
export function defaultRuleForTermination(
  config: CancellationFeeConfig,
  hasPlan: boolean
): CancellationRule {
  if (config.mode === "tabela" && !hasPlan) return "sem-taxa";
  return config.mode;
}
