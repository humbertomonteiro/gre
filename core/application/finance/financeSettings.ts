import { isValidCents } from "../money/money";

/**
 * Configuração financeira do dono (coleção `financeSettings`, um
 * documento por userId, id do documento = userId).
 *
 * Hoje guarda a regra da multa por atraso das mensalidades:
 * - `fixed`: valor fixo em centavos por mês corrido em atraso;
 * - `percent`: percentual da mensalidade por mês corrido em
 *   atraso, guardado em pontos-base inteiros (200 = 2%) para o
 *   cálculo ficar todo em inteiros.
 *
 * A multa acumula por mês corrido em aberto (mês do vencimento =
 * 1º mês), como na regra original. No modo percentual, a multa de
 * cada mês é `round(mensalidade × percentual)` — arredondamento
 * para o centavo mais próximo (meio para cima), aplicado uma vez
 * por mês e multiplicado pelos meses em atraso.
 *
 * Sem documento de configuração vale o padrão histórico:
 * R$ 20,00 fixos por mês — quem nunca configurou nada não vê
 * mudança alguma. Trocar a configuração afeta só valores em
 * aberto; pagamentos já registrados guardam o valor efetivamente
 * pago e nunca são recalculados.
 */

export type LateFeeMode = "percent" | "fixed";

export interface LateFeeConfig {
  mode: LateFeeMode;
  /** Percentual em pontos-base (200 = 2%). Usado no modo "percent". */
  percentBps: number;
  /** Valor fixo em centavos por mês de atraso. Usado no modo "fixed". */
  fixedCents: number;
}

export const DEFAULT_LATE_FEE_CONFIG: LateFeeConfig = {
  mode: "fixed",
  percentBps: 200,
  fixedCents: 2000,
};

export const MAX_LATE_FEE_PERCENT_BPS = 10000; // 100%

export interface FinanceSettings {
  userId: string;
  lateFee: LateFeeConfig;
  createdAt?: Date;
  updatedAt?: Date;
}

/** Leitura da configuração (cliente e servidor). */
export interface LateFeeConfigReader {
  findLateFeeConfig(userId: string): Promise<LateFeeConfig>;
}

function isValidPercentBps(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= 0 &&
    value <= MAX_LATE_FEE_PERCENT_BPS
  );
}

/**
 * Normaliza qualquer entrada (documento do Firestore, parcial ou
 * inválida) para uma configuração válida, caindo para os padrões
 * campo a campo.
 */
export function normalizeLateFeeConfig(data: unknown): LateFeeConfig {
  if (!data || typeof data !== "object") return { ...DEFAULT_LATE_FEE_CONFIG };
  const raw = data as Record<string, unknown>;

  const mode: LateFeeMode =
    raw.lateFeeMode === "percent" || raw.lateFeeMode === "fixed"
      ? raw.lateFeeMode
      : raw.mode === "percent" || raw.mode === "fixed"
        ? raw.mode
        : DEFAULT_LATE_FEE_CONFIG.mode;

  const percentRaw = raw.lateFeePercentBps ?? raw.percentBps;
  const fixedRaw = raw.lateFeeFixedCents ?? raw.fixedCents;

  return {
    mode,
    percentBps: isValidPercentBps(percentRaw)
      ? percentRaw
      : DEFAULT_LATE_FEE_CONFIG.percentBps,
    fixedCents: isValidCents(fixedRaw)
      ? fixedRaw
      : DEFAULT_LATE_FEE_CONFIG.fixedCents,
  };
}

/** Multa de um mês de atraso, em centavos inteiros. */
export function lateFeePerMonthCents(
  expectedValueCents: number,
  config: LateFeeConfig = DEFAULT_LATE_FEE_CONFIG
): number {
  if (config.mode === "percent") {
    // Arredondamento para o centavo mais próximo (valores são
    // sempre não-negativos, então Math.round é "meio para cima").
    return Math.round((expectedValueCents * config.percentBps) / 10000);
  }
  return config.fixedCents;
}

/** Percentual digitado (ex.: 2.5) → pontos-base inteiros (250). */
export function percentToBps(percent: number): number {
  if (!Number.isFinite(percent) || percent < 0) return 0;
  return Math.min(Math.round(percent * 100), MAX_LATE_FEE_PERCENT_BPS);
}

/** Pontos-base → percentual (250 → 2.5). */
export function bpsToPercent(bps: number): number {
  return bps / 100;
}

/** Documento Firestore a partir da configuração (campos planos). */
export function lateFeeConfigToDoc(
  userId: string,
  config: LateFeeConfig
): Record<string, unknown> {
  return {
    userId,
    lateFeeMode: config.mode,
    lateFeePercentBps: config.percentBps,
    lateFeeFixedCents: config.fixedCents,
  };
}
