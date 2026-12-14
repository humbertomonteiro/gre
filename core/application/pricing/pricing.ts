/**
 * Tabelas de preços do reforço escolar (configuração editável do
 * dono, coleção `pricingSettings/{uid}`).
 *
 * A escola trabalha com planos por semestre e nível de ensino:
 * quanto maior o período contratado, menor a mensalidade. O
 * pagamento até o vencimento tem desconto de pontualidade; o
 * cancelamento antecipado recalcula o período efetivamente
 * utilizado pela tabela (a diferença vira cobrança de acerto no
 * financeiro).
 *
 * Sem documento de configuração valem os padrões abaixo (as
 * tabelas atuais da escola) — nada é gravado automaticamente; a
 * tela de configurações mostra os padrões para edição.
 */

import { isValidCents } from "../money/money";
import {
  CivilDate,
  civilDateFromParts,
  compareCivilDates,
  isCivilDate,
  lastDayOfMonth,
  monthIndex,
  monthKeyOf,
  parseCivilDate,
  todayCivil,
} from "../dates/civilDate";

/**
 * Modo de cobrança da escola:
 * - `mensalidades`: comportamento histórico — contrato por meses
 *   corridos a partir do início.
 * - `parcelas-semestre`: o contrato segue o calendário letivo do
 *   semestre (início/fim das aulas) e é cobrado em parcelas
 *   mensais dentro desse período; as faixas da tabela contam
 *   parcelas, não meses corridos.
 */
export type BillingMode = "mensalidades" | "parcelas-semestre";

export const BILLING_MODE_LABELS: Record<BillingMode, string> = {
  mensalidades: "Mensalidades por mês civil",
  "parcelas-semestre": "Parcelas por semestre letivo",
};

export function isBillingMode(value: unknown): value is BillingMode {
  return value === "mensalidades" || value === "parcelas-semestre";
}

export interface PricingTier {
  /** Duração do contrato em meses — ou nº de parcelas, no modo parcelas (1–24). */
  months: number;
  /** Mensalidade (ou valor da parcela) da faixa, em centavos inteiros. */
  monthlyCents: number;
}

export interface PricingLevel {
  /** Nome do nível (ex.: "Educação Infantil"). */
  name: string;
  tiers: PricingTier[];
}

export interface PricingSemester {
  /** Nome do semestre (ex.: "1º semestre"). */
  name: string;
  /** Primeiro mês do semestre (1–12). */
  startMonth: number;
  /** Último mês do semestre (1–12). */
  endMonth: number;
  /** Início das aulas do semestre (calendário letivo, modo parcelas). */
  startDate: CivilDate;
  /** Fim das aulas do semestre (calendário letivo, modo parcelas). */
  endDate: CivilDate;
  /** Observação do calendário (ex.: colônia de férias após o fim das aulas). */
  note: string;
  levels: PricingLevel[];
}

export interface ContractClause {
  /** Título da cláusula/seção (ex.: "Regras comerciais"). */
  title: string;
  /** Texto livre da cláusula. */
  body: string;
}

/** Leitura da configuração de preços de um dono (cliente ou servidor). */
export interface PricingSettingsReader {
  findPricingSettings(userId: string): Promise<PricingSettings>;
}

export interface PricingSettings {
  userId: string;
  /** Modo de cobrança da escola (padrão: mensalidades). */
  billingMode: BillingMode;
  semesters: PricingSemester[];
  /** Desconto de pontualidade em centavos (pagamento até o vencimento). */
  onTimeDiscountCents: number;
  /** Cláusulas editáveis incluídas no documento do contrato. */
  contractClauses: ContractClause[];
  updatedAt?: Date;
}

/** Referência do plano contratado, gravada no aluno na matrícula/edição. */
export interface PricingPlanSnapshot {
  semesterName: string;
  level: string;
  /** Duração contratada em meses. */
  months: number;
  /** Mensalidade da tabela para a duração contratada. */
  tableMonthlyCents: number;
  /** Mensalidade efetivamente cobrada (pode ser ajuste manual). */
  chargedMonthlyCents: number;
  /** O valor cobrado veio da tabela (true) ou de ajuste manual (false). */
  fromTable: boolean;
  /** Faixas do nível no momento da contratação (base do recálculo). */
  tiers: PricingTier[];
}

export const MAX_PRICING_SEMESTERS = 12;
export const MAX_PRICING_LEVELS = 12;
export const MAX_PRICING_TIERS = 24;
export const MAX_CONTRACT_CLAUSES = 20;
export const MAX_CLAUSE_BODY_LENGTH = 5000;
export const DEFAULT_ON_TIME_DISCOUNT_CENTS = 2000;

function tier(months: number, reais: number): PricingTier {
  return { months, monthlyCents: reais * 100 };
}

export const DEFAULT_CONTRACT_CLAUSES: ContractClause[] = [
  {
    title: "Regras comerciais",
    body: [
      "1. Os valores são definidos conforme o período de contratação. Quanto maior o período contratado, menor o valor mensal.",
      "2. O desconto de pontualidade é concedido aos pagamentos realizados até a data de vencimento.",
      "3. O cancelamento antecipado deverá observar as condições de rescisão previstas neste contrato, incluindo o recálculo do período efetivamente utilizado, conforme a modalidade contratada: apurada a diferença entre o valor do período utilizado e o valor contratado, ela será cobrada como acerto de rescisão.",
      "4. Os valores e as condições do plano foram apresentados e aceitos antes da matrícula.",
    ].join("\n"),
  },
];

export const MAX_SEMESTER_NOTE_LENGTH = 200;

export function defaultPricingSettings(
  userId: string,
  year: number = parseCivilDate(todayCivil())?.year ?? 2026
): PricingSettings {
  return {
    userId,
    billingMode: "mensalidades",
    onTimeDiscountCents: DEFAULT_ON_TIME_DISCOUNT_CENTS,
    contractClauses: structuredClone(DEFAULT_CONTRACT_CLAUSES),
    semesters: [
      {
        name: "1º semestre",
        startMonth: 1,
        endMonth: 7,
        startDate: civilDateFromParts(year, 1, 18),
        endDate: civilDateFromParts(year, 7, 15),
        note: "Julho: aulas até 15/07; após essa data, colônia de férias.",

        levels: [
          {
            name: "Educação Infantil",
            tiers: [
              tier(1, 200), tier(2, 190), tier(3, 180), tier(4, 170),
              tier(5, 160), tier(6, 150), tier(7, 140),
            ],
          },
          {
            name: "Ensino Fundamental",
            tiers: [
              tier(1, 210), tier(2, 200), tier(3, 190), tier(4, 180),
              tier(5, 170), tier(6, 160), tier(7, 150),
            ],
          },
        ],
      },
      {
        name: "2º semestre",
        startMonth: 8,
        endMonth: 12,
        startDate: civilDateFromParts(year, 8, 1),
        endDate: civilDateFromParts(year, 12, 15),
        note: "",
        levels: [
          {
            name: "Educação Infantil",
            tiers: [
              tier(1, 180), tier(2, 170), tier(3, 160), tier(4, 150),
              tier(5, 140),
            ],
          },
          {
            name: "Ensino Fundamental",
            tiers: [
              tier(1, 190), tier(2, 180), tier(3, 170), tier(4, 160),
              tier(5, 150),
            ],
          },
        ],
      },
    ],
  };
}

// ── Normalização ────────────────────────────────────────────────────────────

function isMonth(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= 1 &&
    value <= 12
  );
}

function normalizeTier(raw: unknown): PricingTier | null {
  if (!raw || typeof raw !== "object") return null;
  const data = raw as Record<string, unknown>;
  const months = data.months;
  if (
    typeof months !== "number" ||
    !Number.isSafeInteger(months) ||
    months < 1 ||
    months > 24 ||
    !isValidCents(data.monthlyCents) ||
    (data.monthlyCents as number) <= 0
  ) {
    return null;
  }
  return { months, monthlyCents: data.monthlyCents as number };
}

function normalizeTiers(raw: unknown): PricingTier[] {
  if (!Array.isArray(raw)) return [];
  const byMonths = new Map<number, PricingTier>();
  for (const item of raw.slice(0, MAX_PRICING_TIERS)) {
    const parsed = normalizeTier(item);
    if (parsed) byMonths.set(parsed.months, parsed);
  }
  return [...byMonths.values()].sort((a, b) => a.months - b.months);
}

function normalizeLevels(raw: unknown): PricingLevel[] {
  if (!Array.isArray(raw)) return [];
  const levels: PricingLevel[] = [];
  for (const item of raw.slice(0, MAX_PRICING_LEVELS)) {
    if (!item || typeof item !== "object") continue;
    const data = item as Record<string, unknown>;
    const name = typeof data.name === "string" ? data.name.trim() : "";
    if (!name || name.length > 80) continue;
    levels.push({ name, tiers: normalizeTiers(data.tiers) });
  }
  return levels;
}

function normalizeSemesters(raw: unknown): PricingSemester[] {
  if (!Array.isArray(raw)) return [];
  const semesters: PricingSemester[] = [];
  const currentYear = parseCivilDate(todayCivil())?.year ?? 2026;
  for (const item of raw.slice(0, MAX_PRICING_SEMESTERS)) {
    if (!item || typeof item !== "object") continue;
    const data = item as Record<string, unknown>;
    const name = typeof data.name === "string" ? data.name.trim() : "";
    if (!name || name.length > 80) continue;

    // Calendário letivo: datas civis válidas com fim ≥ início. Sem
    // datas (documentos antigos), derivam dos meses no ano
    // corrente — a tela de configurações mostra e permite ajustar.
    const hasDates =
      isCivilDate(data.startDate) &&
      isCivilDate(data.endDate) &&
      compareCivilDates(data.endDate, data.startDate) >= 0;
    let startDate: CivilDate;
    let endDate: CivilDate;
    if (hasDates) {
      startDate = data.startDate as CivilDate;
      endDate = data.endDate as CivilDate;
    } else {
      if (!isMonth(data.startMonth) || !isMonth(data.endMonth)) continue;
      startDate = civilDateFromParts(currentYear, data.startMonth, 1);
      endDate = civilDateFromParts(
        currentYear,
        data.endMonth,
        lastDayOfMonth(currentYear, data.endMonth)
      );
      if (compareCivilDates(endDate, startDate) < 0) continue;
    }
    const startParts = parseCivilDate(startDate)!;
    const endParts = parseCivilDate(endDate)!;
    const note =
      typeof data.note === "string"
        ? data.note.trim().slice(0, MAX_SEMESTER_NOTE_LENGTH)
        : "";
    semesters.push({
      name,
      startMonth: startParts.month,
      endMonth: endParts.month,
      startDate,
      endDate,
      note,
      levels: normalizeLevels(data.levels),
    });
  }
  return semesters;
}

function normalizeClauses(raw: unknown): ContractClause[] {
  if (!Array.isArray(raw)) return structuredClone(DEFAULT_CONTRACT_CLAUSES);
  const clauses: ContractClause[] = [];
  for (const item of raw.slice(0, MAX_CONTRACT_CLAUSES)) {
    if (!item || typeof item !== "object") continue;
    const data = item as Record<string, unknown>;
    const title = typeof data.title === "string" ? data.title.trim() : "";
    const body = typeof data.body === "string" ? data.body.trim() : "";
    if (!title || title.length > 120 || body.length > MAX_CLAUSE_BODY_LENGTH) {
      continue;
    }
    clauses.push({ title, body });
  }
  return clauses;
}

/**
 * Normaliza qualquer entrada (documento do Firestore, parcial ou
 * inválida) para uma configuração válida. Sem documento (ou sem
 * semestres válidos), valem as tabelas padrão da escola.
 */
export function normalizePricingSettings(
  input: unknown,
  userId: string
): PricingSettings {
  const defaults = defaultPricingSettings(userId);
  if (!input || typeof input !== "object") return defaults;
  const data = input as Record<string, unknown>;

  const semesters = normalizeSemesters(data.semesters);
  return {
    userId,
    billingMode: isBillingMode(data.billingMode)
      ? data.billingMode
      : defaults.billingMode,
    semesters: semesters.length > 0 ? semesters : defaults.semesters,
    onTimeDiscountCents: isValidCents(data.onTimeDiscountCents)
      ? (data.onTimeDiscountCents as number)
      : defaults.onTimeDiscountCents,
    contractClauses: normalizeClauses(data.contractClauses),
    updatedAt:
      data.updatedAt instanceof Date ? data.updatedAt : undefined,
  };
}

/** Normaliza o snapshot do plano gravado no aluno (null se inválido). */
export function normalizePricingPlan(
  raw: unknown
): PricingPlanSnapshot | null {
  if (!raw || typeof raw !== "object") return null;
  const data = raw as Record<string, unknown>;
  const months = data.months;
  if (
    typeof data.semesterName !== "string" ||
    !data.semesterName.trim() ||
    typeof data.level !== "string" ||
    !data.level.trim() ||
    typeof months !== "number" ||
    !Number.isSafeInteger(months) ||
    months < 1 ||
    months > 24 ||
    !isValidCents(data.tableMonthlyCents) ||
    !isValidCents(data.chargedMonthlyCents)
  ) {
    return null;
  }
  return {
    semesterName: data.semesterName.trim().slice(0, 80),
    level: data.level.trim().slice(0, 80),
    months,
    tableMonthlyCents: data.tableMonthlyCents as number,
    chargedMonthlyCents: data.chargedMonthlyCents as number,
    fromTable: data.fromTable === true,
    tiers: normalizeTiers(data.tiers),
  };
}

// ── Consulta à tabela ───────────────────────────────────────────────────────

/** Semestre cuja faixa de meses contém o mês informado (null se nenhum). */
export function semesterForMonth(
  settings: PricingSettings,
  month: number
): PricingSemester | null {
  return (
    settings.semesters.find(
      (semester) => month >= semester.startMonth && month <= semester.endMonth
    ) ?? null
  );
}

export interface PriceSuggestion {
  semesterName: string;
  level: string;
  months: number;
  monthlyCents: number;
  tiers: PricingTier[];
  /** Calendário letivo do semestre sugerido (modo parcelas). */
  semesterStartDate: CivilDate;
  semesterEndDate: CivilDate;
  semesterNote: string;
}

/**
 * Mensalidade sugerida pela tabela para (mês de início, nível,
 * duração). Retorna null quando o mês não cai em nenhum semestre,
 * o nível não existe ou não há faixa para a duração.
 */
export function suggestMonthlyCents(
  settings: PricingSettings,
  startMonth: number,
  levelName: string,
  months: number
): PriceSuggestion | null {
  const semester = semesterForMonth(settings, startMonth);
  if (!semester) return null;
  const level = semester.levels.find(
    (candidate) =>
      candidate.name.toLowerCase() === levelName.trim().toLowerCase()
  );
  if (!level) return null;
  const found = level.tiers.find((candidate) => candidate.months === months);
  if (!found) return null;
  return {
    semesterName: semester.name,
    level: level.name,
    months,
    monthlyCents: found.monthlyCents,
    tiers: level.tiers,
    semesterStartDate: semester.startDate,
    semesterEndDate: semester.endDate,
    semesterNote: semester.note,
  };
}

// ── Calendário letivo e parcelas (modo parcelas-semestre) ───────────────────

/**
 * Semestre letivo de uma entrada: o que contém a data; se a
 * entrada é anterior a todos (pré-matrícula para o próximo
 * semestre), o próximo a começar; null se a entrada é posterior
 * ao fim de todos os semestres configurados.
 */
export function semesterForEntry(
  settings: PricingSettings,
  entryDate: CivilDate
): PricingSemester | null {
  const containing = settings.semesters.find(
    (semester) =>
      compareCivilDates(entryDate, semester.startDate) >= 0 &&
      compareCivilDates(entryDate, semester.endDate) <= 0
  );
  if (containing) return containing;
  const upcoming = settings.semesters
    .filter((semester) => compareCivilDates(semester.startDate, entryDate) > 0)
    .sort((a, b) => compareCivilDates(a.startDate, b.startDate));
  return upcoming[0] ?? null;
}

/**
 * Parcelas restantes de um semestre a partir da entrada: meses do
 * mês de entrada (ou do início das aulas, se a entrada é
 * anterior) até o mês do fim das aulas, inclusive. Entrada após
 * o fim = 0. O mês final parcial conta como parcela cheia.
 */
export function installmentsRemaining(
  semester: PricingSemester,
  entryDate: CivilDate
): number {
  const entry = parseCivilDate(entryDate);
  const start = parseCivilDate(semester.startDate);
  const end = parseCivilDate(semester.endDate);
  if (!entry || !start || !end) return 0;
  const firstKey = Math.max(
    monthIndex(entry.year, entry.month),
    monthIndex(start.year, start.month)
  );
  const lastKey = monthIndex(end.year, end.month);
  return Math.max(0, lastKey - firstKey + 1);
}

/** Total de parcelas de um semestre inteiro (início → fim das aulas). */
export function semesterInstallmentsTotal(semester: PricingSemester): number {
  return installmentsRemaining(semester, semester.startDate);
}

/**
 * Valor da parcela sugerido pela tabela para (entrada, nível, nº
 * de parcelas) no modo parcelas: o semestre é o do calendário
 * letivo da entrada e a faixa é o nº de parcelas contratadas.
 */
export function suggestInstallmentCents(
  settings: PricingSettings,
  entryDate: CivilDate,
  levelName: string,
  installments: number
): PriceSuggestion | null {
  const semester = semesterForEntry(settings, entryDate);
  if (!semester) return null;
  const level = semester.levels.find(
    (candidate) =>
      candidate.name.toLowerCase() === levelName.trim().toLowerCase()
  );
  if (!level) return null;
  const found = level.tiers.find(
    (candidate) => candidate.months === installments
  );
  if (!found) return null;
  return {
    semesterName: semester.name,
    level: level.name,
    months: installments,
    monthlyCents: found.monthlyCents,
    tiers: level.tiers,
    semesterStartDate: semester.startDate,
    semesterEndDate: semester.endDate,
    semesterNote: semester.note,
  };
}

/** Nomes de níveis disponíveis (união dos semestres, sem repetir). */
export function pricingLevelNames(settings: PricingSettings): string[] {
  const names = new Map<string, string>();
  for (const semester of settings.semesters) {
    for (const level of semester.levels) {
      names.set(level.name.toLowerCase(), level.name);
    }
  }
  return [...names.values()];
}

/** Monta o snapshot do plano a partir da sugestão e do valor cobrado. */
export function buildPricingPlan(
  suggestion: PriceSuggestion,
  chargedMonthlyCents: number
): PricingPlanSnapshot {
  return {
    semesterName: suggestion.semesterName,
    level: suggestion.level,
    months: suggestion.months,
    tableMonthlyCents: suggestion.monthlyCents,
    chargedMonthlyCents,
    fromTable: chargedMonthlyCents === suggestion.monthlyCents,
    tiers: suggestion.tiers,
  };
}

// ── Desconto de pontualidade ────────────────────────────────────────────────

/**
 * Desconto de pontualidade aplicável: pagamento até o vencimento
 * (inclusive) concede o desconto configurado, limitado ao valor
 * da mensalidade. Depois do vencimento, zero.
 */
export function onTimeDiscountFor(
  expectedValueCents: number,
  dueDate: CivilDate,
  paidAtDate: CivilDate,
  discountCents: number
): number {
  if (paidAtDate > dueDate) return 0;
  if (!isValidCents(discountCents) || discountCents <= 0) return 0;
  return Math.min(discountCents, Math.max(0, expectedValueCents));
}

/**
 * Desconto efetivamente concedido num pagamento registrado: o
 * menor entre o desconto configurado e a diferença entre a
 * mensalidade e o valor pago, somente quando o pagamento foi até
 * o vencimento. Pagamento parcial em dia registra o desconto
 * parcial correspondente; pagamento acima da mensalidade não
 * registra desconto.
 */
export function grantedOnTimeDiscount(
  expectedValueCents: number,
  paidValueCents: number,
  dueDate: CivilDate,
  paidAtDate: CivilDate,
  discountCents: number
): number {
  if (paidAtDate > dueDate) return 0;
  const difference = expectedValueCents - paidValueCents;
  if (difference <= 0) return 0;
  return Math.min(onTimeDiscountFor(expectedValueCents, dueDate, paidAtDate, discountCents), difference);
}

// ── Recálculo de cancelamento (acerto de rescisão) ──────────────────────────

export interface TerminationSettlement {
  /** Meses efetivamente utilizados até a rescisão. */
  usedMonths: number;
  /** Duração contratada em meses. */
  contractedMonths: number;
  /** Mensalidade da tabela para a duração utilizada. */
  usedMonthlyCents: number;
  /** Mensalidade efetivamente cobrada no contrato. */
  chargedMonthlyCents: number;
  /** Diferença mensal (usada − cobrada), nunca negativa. */
  monthlyDifferenceCents: number;
  /** Acerto total: diferença mensal × meses utilizados. */
  amountCents: number;
}

/**
 * Mensalidade da tabela para uma duração utilizada: faixa exata;
 * sem faixa exata, a maior duração menor ou igual à utilizada;
 * abaixo da menor faixa, a menor faixa.
 */
export function tierPriceForUsedMonths(
  tiers: PricingTier[],
  usedMonths: number
): number | null {
  if (tiers.length === 0 || usedMonths < 1) return null;
  const sorted = [...tiers].sort((a, b) => a.months - b.months);
  const exact = sorted.find((candidate) => candidate.months === usedMonths);
  if (exact) return exact.monthlyCents;
  const below = [...sorted].reverse().find((c) => c.months < usedMonths);
  return (below ?? sorted[0]).monthlyCents;
}

/**
 * Meses efetivamente utilizados: competências do mês de início do
 * contrato até o mês da rescisão, inclusive, limitadas à duração
 * contratada. Rescisão antes do início = 0.
 */
export function usedContractMonths(
  contractStartDate: CivilDate,
  terminatedAt: CivilDate,
  contractedMonths: number
): number {
  const start = parseCivilDate(contractStartDate);
  const end = parseCivilDate(terminatedAt);
  if (!start || !end) return 0;
  const elapsed =
    monthIndex(end.year, end.month) - monthIndex(start.year, start.month) + 1;
  return Math.min(Math.max(0, elapsed), contractedMonths);
}

/**
 * Recálculo do cancelamento antecipado: compara a mensalidade da
 * duração efetivamente utilizada com a mensalidade cobrada no
 * contrato (valores de tabela — descontos de pontualidade já
 * concedidos não são desfeitos). Retorna null quando não há
 * acerto: sem plano de tabela, rescisão no término/após, ou
 * diferença não positiva.
 */
export function calculateTerminationSettlement(input: {
  plan: PricingPlanSnapshot | null | undefined;
  contractStartDate: CivilDate;
  contractEndDate: CivilDate | null;
  terminatedAt: CivilDate;
  chargedMonthlyCents: number;
}): TerminationSettlement | null {
  const plan = input.plan;
  if (!plan) return null;
  if (
    input.contractEndDate &&
    monthKeyOf(input.terminatedAt) >= monthKeyOf(input.contractEndDate)
  ) {
    return null;
  }
  const usedMonths = usedContractMonths(
    input.contractStartDate,
    input.terminatedAt,
    plan.months
  );
  if (usedMonths < 1 || usedMonths >= plan.months) return null;

  const usedMonthlyCents = tierPriceForUsedMonths(plan.tiers, usedMonths);
  if (usedMonthlyCents === null) return null;

  const monthlyDifferenceCents = Math.max(
    0,
    usedMonthlyCents - input.chargedMonthlyCents
  );
  const amountCents = monthlyDifferenceCents * usedMonths;
  if (amountCents <= 0) return null;

  return {
    usedMonths,
    contractedMonths: plan.months,
    usedMonthlyCents,
    chargedMonthlyCents: input.chargedMonthlyCents,
    monthlyDifferenceCents,
    amountCents,
  };
}
