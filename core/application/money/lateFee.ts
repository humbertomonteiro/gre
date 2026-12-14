/**
 * Regra de multa por atraso, na forma consumida pelos documentos
 * (contrato e notificação de inadimplência).
 *
 * A multa é configurável no financeiro (percentual sobre a
 * mensalidade ou valor fixo, ambos por mês corrido de atraso —
 * ver `financeSettings` no PR financeiro). Este módulo define o
 * formato da regra para os textos e o adaptador
 * `lateFeeRuleFromConfig`, que traduz a configuração financeira
 * (percentual em pontos-base) para a regra dos documentos.
 *
 * Sem regra configurada, os documentos exibem uma lacuna
 * sublinhada para preenchimento manual — nunca um valor inventado.
 * A regra histórica do app é a multa fixa de R$ 20,00 por mês
 * corrido (`LATE_FEE_PER_MONTH_CENTS` em MonthlyPayment).
 */

import { formatCents } from "./money";

export type LateFeeRule =
  | { kind: "percent"; percent: number }
  | { kind: "fixed"; amountCents: number }
  | { kind: "fixedPerMonth"; amountCents: number };

export const LATE_FEE_GAP = "____________________";

/**
 * Traduz a configuração financeira (`financeSettings.lateFee`:
 * modo percentual em pontos-base ou fixo em centavos, ambos por
 * mês corrido) para a regra consumida pelos documentos.
 */
export function lateFeeRuleFromConfig(config: {
  mode: "percent" | "fixed";
  percentBps: number;
  fixedCents: number;
}): LateFeeRule {
  if (config.mode === "percent") {
    return { kind: "percent", percent: config.percentBps / 100 };
  }
  return { kind: "fixedPerMonth", amountCents: config.fixedCents };
}

/** Descrição curta da multa ("multa de 2% sobre a mensalidade"). */
export function describeLateFee(
  rule: LateFeeRule | null | undefined,
  chargeNoun: "mensalidade" | "parcela" = "mensalidade"
): string {
  if (!rule) return `multa de ${LATE_FEE_GAP}`;
  switch (rule.kind) {
    case "percent":
      return `multa de ${formatPercent(rule.percent)} sobre a ${chargeNoun} por mês corrido de atraso`;
    case "fixed":
      return `multa de ${formatCents(rule.amountCents)}`;
    case "fixedPerMonth":
      return `multa de ${formatCents(rule.amountCents)} por mês corrido de atraso`;
  }
}

/**
 * Cláusula completa de atraso para o contrato, refletindo a regra
 * configurada. Sem regra, a multa vira lacuna sublinhada. No modo
 * parcelas, `chargeNoun` troca "mensalidade" por "parcela".
 */
export function lateFeeClause(
  rule: LateFeeRule | null | undefined,
  chargeNoun: "mensalidade" | "parcela" = "mensalidade"
): string {
  return (
    `Em caso de atraso no pagamento da ${chargeNoun}, incidirá ${describeLateFee(rule, chargeNoun)}, ` +
    `sem prejuízo da cobrança dos valores devidos. Eventuais descontos somente serão ` +
    `válidos quando expressamente combinados entre as partes e registrados no ` +
    `controle financeiro.`
  );
}

/**
 * Valor da multa em centavos. Percentual e fixo por mês acumulam
 * por mês corrido em atraso (mês do vencimento = 1º mês), como no
 * financeiro; o fixo único não acumula.
 */
export function lateFeeAmountCents(
  rule: LateFeeRule | null | undefined,
  monthlyPaymentCents: number,
  monthsLate = 1
): number | null {
  if (!rule) return null;
  const months = Math.max(1, monthsLate);
  switch (rule.kind) {
    case "percent":
      return Math.round((monthlyPaymentCents * rule.percent) / 100) * months;
    case "fixed":
      return rule.amountCents;
    case "fixedPerMonth":
      return rule.amountCents * months;
  }
}

function formatPercent(percent: number): string {
  const formatted = new Intl.NumberFormat("pt-BR", {
    minimumFractionDigits: Number.isInteger(percent) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(percent);
  return `${formatted}%`;
}
