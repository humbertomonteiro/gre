/**
 * Contrato do aluno: duração, período de vigência e o limite que ele
 * impõe ao financeiro.
 *
 * Decisão do Humberto: as transações são baseadas no contrato — a
 * cobrança mensal só existe dentro do período do contrato. Um
 * contrato de 6 meses iniciado em 13/12/2026 cobre as competências
 * de dezembro/2026 a maio/2027 (término em 12/06/2027 − 1 dia =
 * 11/06/2027; o mês do término entra inteiro na cobrança, pois a
 * mensalidade é por competência mensal).
 *
 * Convenções:
 * - `contractDurationMonths`: inteiro de 1 a 24 meses ou `null` (indefinido).
 * - `contractEndDate` = início + duração − 1 dia (null se
 *   indefinido). É o campo autoritativo do término: renovações o
 *   estendem.
 * - Status efetivo é derivado das datas: rescindido (há
 *   `contractTerminatedAt`), vencido (hoje > término) ou vigente.
 *   O campo gravado `contractStatus` acompanha essa derivação a
 *   cada escrita.
 * - Alunos antigos, sem campos de contrato, são tratados como
 *   contrato indefinido a partir do `supportStartDate` (leitura
 *   compatível, sem migração destrutiva).
 * - Rescisão: a cobrança vai até o mês da rescisão, inclusive.
 */

import {
  CivilDate,
  addDaysCivil,
  addMonthsCivil,
  compareCivilDates,
  diffDaysCivil,
  dueDateFor,
  isCivilDate,
  monthIndex,
  monthKey,
  monthKeyOf,
  parseCivilDate,
  todayCivil,
} from "../dates/civilDate";
import {
  TerminationFeeSnapshot,
  normalizeTerminationFee,
} from "../finance/cancellationFee";
import { BillingMode, PricingSettings } from "../pricing/pricing";

export type ContractDurationMonths = number | null;

export const MIN_CONTRACT_MONTHS = 1;
export const MAX_CONTRACT_MONTHS = 24;

export type ContractStatus = "vigente" | "vencido" | "rescindido";

/** Calendário letivo do semestre contratado (modo parcelas). */
export interface SemesterSnapshot {
  name: string;
  /** Início das aulas do semestre. */
  startDate: CivilDate;
  /** Fim das aulas do semestre — término do contrato de parcelas. */
  endDate: CivilDate;
  /** Observação do calendário (ex.: colônia de férias). */
  note?: string;
}

/**
 * Como o aluno entrou no período (modo parcelas):
 * - `entrante`: a primeira parcela vence no primeiro dia de aula
 *   (início do período); as seguintes, no dia de vencimento.
 * - `antigo`: todas vencem no dia de vencimento; se no primeiro
 *   mês o dia de vencimento cai antes do início das aulas, a
 *   primeira parcela vence no dia de início.
 */
export type ContractEntryKind = "entrante" | "antigo";

export function isContractEntryKind(
  value: unknown
): value is ContractEntryKind {
  return value === "entrante" || value === "antigo";
}

export const CONTRACT_ENTRY_KIND_LABELS: Record<ContractEntryKind, string> = {
  entrante: "Entrante (1ª parcela no primeiro dia de aula)",
  antigo: "Aluno antigo (parcelas no dia de vencimento)",
};

/** Normaliza o snapshot do semestre (null se inválido). */
export function normalizeSemesterSnapshot(
  raw: unknown
): SemesterSnapshot | null {
  if (!raw || typeof raw !== "object") return null;
  const data = raw as Record<string, unknown>;
  const name = typeof data.name === "string" ? data.name.trim() : "";
  if (!name || name.length > 80) return null;
  if (!isCivilDate(data.startDate) || !isCivilDate(data.endDate)) return null;
  if (compareCivilDates(data.endDate, data.startDate) < 0) return null;
  const note =
    typeof data.note === "string" ? data.note.trim().slice(0, 200) : "";
  return {
    name,
    startDate: data.startDate,
    endDate: data.endDate,
    ...(note ? { note } : {}),
  };
}

/**
 * De onde veio o calendário letivo exibido para um contrato de
 * parcelas:
 * - `config`: o semestre foi encontrado na configuração atual da
 *   escola — o término segue o calendário configurado (editar o
 *   fim das aulas reflete em todos os contratos do semestre).
 * - `missing`: a configuração foi informada, mas o semestre do
 *   contrato não está mais nela — vale o snapshot gravado no
 *   contrato (fallback de segurança, com aviso na tela).
 * - `snapshot`: nenhuma configuração foi informada na leitura —
 *   vale o snapshot gravado, sem aviso.
 */
export type SemesterSource = "config" | "missing" | "snapshot";

export interface SemesterResolution {
  semester: SemesterSnapshot;
  source: SemesterSource;
}

/**
 * Resolve o calendário letivo de um contrato contra a
 * configuração atual da escola. O casamento é por nome do
 * semestre + ano de início das aulas (com sobreposição de
 * período como desempate). Sem casamento, o snapshot gravado no
 * contrato continua valendo — nenhum contrato perde o término
 * porque a escola editou a configuração.
 *
 * `periodStartDate` protege contra um calendário configurado que
 * termine antes de o período começar (ex.: semestre encurtado
 * para antes da entrada do aluno): nesse caso o snapshot vale.
 */
export function resolveSemesterSnapshot(
  snapshot: SemesterSnapshot,
  pricing?: PricingSettings | null,
  periodStartDate?: CivilDate
): SemesterResolution {
  if (!pricing) return { semester: snapshot, source: "snapshot" };
  const snapshotStart = parseCivilDate(snapshot.startDate);
  const byName = pricing.semesters.filter(
    (candidate) =>
      candidate.name.trim().toLowerCase() ===
      snapshot.name.trim().toLowerCase()
  );
  const match =
    byName.find(
      (candidate) =>
        snapshotStart !== null &&
        parseCivilDate(candidate.startDate)?.year === snapshotStart.year
    ) ??
    byName.find(
      (candidate) =>
        compareCivilDates(snapshot.startDate, candidate.startDate) >= 0 &&
        compareCivilDates(snapshot.startDate, candidate.endDate) <= 0
    ) ??
    byName.find(
      (candidate) =>
        compareCivilDates(candidate.startDate, snapshot.startDate) >= 0 &&
        compareCivilDates(candidate.startDate, snapshot.endDate) <= 0
    );
  if (!match) return { semester: snapshot, source: "missing" };
  if (
    periodStartDate &&
    compareCivilDates(match.endDate, periodStartDate) < 0
  ) {
    return { semester: snapshot, source: "missing" };
  }
  const note = match.note?.trim().slice(0, 200) ?? "";
  return {
    semester: {
      name: match.name,
      startDate: match.startDate,
      endDate: match.endDate,
      ...(note ? { note } : {}),
    },
    source: "config",
  };
}

/**
 * Nº de parcelas de um período resolvido: o gravado no contrato,
 * ajustado pela diferença de meses entre o calendário resolvido
 * e o snapshot (editar o fim das aulas de 15/07 para 16/07 não
 * muda a contagem; estender o semestre por um mês acrescenta a
 * parcela desse mês).
 */
function resolvedInstallments(
  stored: number | null,
  periodStartDate: CivilDate,
  snapshot: SemesterSnapshot,
  resolved: SemesterSnapshot
): number {
  const resolvedMonths = periodInstallments(periodStartDate, resolved.endDate);
  if (stored === null) return resolvedMonths;
  const snapshotMonths = periodInstallments(periodStartDate, snapshot.endDate);
  return Math.max(1, stored + (resolvedMonths - snapshotMonths));
}

export interface ContractRenewal {
  /** Data civil em que a renovação foi registrada. */
  renewedAt: CivilDate;
  /** Período acrescentado (1–24 meses ou null = tornou-se indefinido). */
  durationMonths: ContractDurationMonths;
  /** Término anterior à renovação (null = era indefinido). */
  previousEndDate: CivilDate | null;
  /** Novo término após a renovação (null = indefinido). */
  newEndDate: CivilDate | null;
  /** Semestre do novo período (modo parcelas). */
  semester?: SemesterSnapshot | null;
  /** Início do novo período (modo parcelas). */
  periodStartDate?: CivilDate | null;
  /** Nº de parcelas do novo período (modo parcelas). */
  installments?: number | null;
  /** Entrada no novo período (modo parcelas). */
  entryKind?: ContractEntryKind;
}

export interface ContractFields {
  contractDurationMonths?: ContractDurationMonths;
  contractStartDate?: CivilDate;
  contractEndDate?: CivilDate | null;
  contractStatus?: ContractStatus;
  contractTerminatedAt?: CivilDate | null;
  contractTerminationReason?: string | null;
  contractRenewals?: ContractRenewal[];
  /**
   * Demonstrativo da taxa de cancelamento aplicada na rescisão
   * (regra + cálculo). Só existe em contrato rescindido; a
   * renovação o limpa.
   */
  contractTerminationFee?: TerminationFeeSnapshot | null;
  /** Modo de cobrança do contrato (ausente = mensalidades). */
  contractBillingMode?: BillingMode;
  /** Semestre letivo contratado (modo parcelas). */
  contractSemester?: SemesterSnapshot | null;
  /** Nº de parcelas do período inicial (modo parcelas). */
  contractInstallments?: number | null;
  /** Entrada no período inicial (modo parcelas). */
  contractEntryKind?: ContractEntryKind;
}

/** Um período de cobrança do contrato de parcelas. */
export interface ContractPeriod {
  /** Início do período (primeiro dia de aula/entrada). */
  startDate: CivilDate;
  /** Fim do período (fim das aulas do semestre). */
  endDate: CivilDate;
  /** Nº de parcelas do período. */
  installments: number;
  entryKind: ContractEntryKind;
  semester: SemesterSnapshot;
  /** O calendário veio da configuração atual ou do snapshot gravado? */
  semesterSource: SemesterSource;
}

export interface ContractInfo {
  durationMonths: ContractDurationMonths;
  startDate: CivilDate;
  endDate: CivilDate | null;
  status: ContractStatus;
  terminatedAt: CivilDate | null;
  terminationReason: string | null;
  renewals: ContractRenewal[];
  /** Dias até o término (negativo se já venceu; null se indefinido/rescindido). */
  daysToEnd: number | null;
  /** Vence em até 30 dias (ou já venceu sem renovação). */
  needsAttention: boolean;
  /** O contrato ainda não começou (pré-matrícula: início futuro). */
  notStarted: boolean;
  /** Modo de cobrança do contrato. */
  billingMode: BillingMode;
  /** Semestre do período vigente (modo parcelas; null em mensalidades). */
  semester: SemesterSnapshot | null;
  /**
   * Origem do calendário do período vigente: `config` (segue a
   * configuração atual da escola), `missing` (semestre fora da
   * configuração — vale o snapshot, com aviso) ou `snapshot`
   * (leitura sem configuração). Null em mensalidades.
   */
  semesterSource: SemesterSource | null;
  /** Parcelas do período vigente (modo parcelas). */
  installments: number | null;
  /** Entrada do período vigente (modo parcelas). */
  entryKind: ContractEntryKind;
  /** Períodos de cobrança (modo parcelas; vazio em mensalidades). */
  periods: ContractPeriod[];
}

export function isContractDuration(value: unknown): value is ContractDurationMonths {
  return (
    value === null ||
    (typeof value === "number" &&
      Number.isSafeInteger(value) &&
      value >= MIN_CONTRACT_MONTHS &&
      value <= MAX_CONTRACT_MONTHS)
  );
}

export function contractDurationLabel(duration: ContractDurationMonths): string {
  if (duration === null) return "Indefinido";
  if (duration === 1) return "1 mês";
  if (duration === 12) return "1 ano";
  return `${duration} meses`;
}

/** Rótulo de parcelas ("7 parcelas"). */
export function installmentsLabel(installments: number): string {
  return installments === 1 ? "1 parcela" : `${installments} parcelas`;
}

/** Nº de parcelas válido (1–24) ou null. */
export function normalizeInstallments(value: unknown): number | null {
  return typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= MIN_CONTRACT_MONTHS &&
    value <= MAX_CONTRACT_MONTHS
    ? value
    : null;
}

/** Parcelas de um período: meses do mês inicial ao mês final, inclusive. */
export function periodInstallments(
  startDate: CivilDate,
  endDate: CivilDate
): number {
  const start = parseCivilDate(startDate);
  const end = parseCivilDate(endDate);
  if (!start || !end) return 0;
  return Math.max(
    0,
    monthIndex(end.year, end.month) - monthIndex(start.year, start.month) + 1
  );
}

/** Término de um contrato: início + duração − 1 dia (null se indefinido). */
export function contractEndFor(
  startDate: CivilDate,
  durationMonths: ContractDurationMonths
): CivilDate | null {
  if (durationMonths === null) return null;
  return addDaysCivil(addMonthsCivil(startDate, durationMonths), -1);
}

/**
 * Recalcula o término a partir do início, da duração e do histórico
 * de renovações. Cada renovação estende a partir do término vigente
 * na época (ou da data da renovação, se já estava vencido) — a
 * mesma regra de `renewContractFields`.
 */
export function recomputeContractEnd(
  startDate: CivilDate,
  durationMonths: ContractDurationMonths,
  renewals: ContractRenewal[]
): CivilDate | null {
  let end = contractEndFor(startDate, durationMonths);
  for (const renewal of renewals) {
    end = extendEnd(end, renewal.durationMonths, renewal.renewedAt);
  }
  return end;
}

/**
 * Origem de um calendário já resolvido: sem configuração na
 * leitura é `snapshot`; com configuração, é `config` quando o
 * calendário coincide com um semestre configurado e `missing`
 * quando o snapshot gravado não encontra o semestre.
 */
function semesterSourceFor(
  semester: SemesterSnapshot,
  pricing?: PricingSettings | null
): SemesterSource {
  if (!pricing) return "snapshot";
  const found = pricing.semesters.some(
    (candidate) =>
      candidate.name.trim().toLowerCase() ===
        semester.name.trim().toLowerCase() &&
      candidate.startDate === semester.startDate &&
      candidate.endDate === semester.endDate
  );
  return found ? "config" : "missing";
}

/**
 * Períodos de cobrança de um contrato de parcelas: o período
 * inicial (início do contrato → fim do semestre) e um por
 * renovação com semestre. Renovações sem semestre (legado) não
 * criam período. Retorna [] fora do modo parcelas.
 *
 * Com `pricing`, o calendário de cada período é resolvido contra
 * a configuração atual da escola: editar o fim das aulas do
 * semestre reflete no término e nas parcelas de todos os
 * contratos daquele semestre.
 */
export function contractPeriods(
  fields: ContractFields,
  supportStartDate: CivilDate,
  pricing?: PricingSettings | null
): ContractPeriod[] {
  const normalized = normalizeContractFields(
    fields,
    supportStartDate,
    undefined,
    pricing
  );
  if (normalized.contractBillingMode !== "parcelas-semestre") return [];
  const semester = normalized.contractSemester;
  if (!semester) return [];

  const periods: ContractPeriod[] = [
    {
      startDate: normalized.contractStartDate,
      endDate: semester.endDate,
      installments:
        normalized.contractInstallments ??
        periodInstallments(normalized.contractStartDate, semester.endDate),
      entryKind: normalized.contractEntryKind,
      semester,
      semesterSource: semesterSourceFor(semester, pricing),
    },
  ];
  for (const renewal of normalized.contractRenewals) {
    const renewalSemester = normalizeSemesterSnapshot(renewal.semester);
    if (!renewalSemester) continue;
    const startDate =
      renewal.periodStartDate && isCivilDate(renewal.periodStartDate)
        ? renewal.periodStartDate
        : renewalSemester.startDate;
    periods.push({
      startDate,
      endDate: renewalSemester.endDate,
      installments:
        normalizeInstallments(renewal.installments) ??
        periodInstallments(startDate, renewalSemester.endDate),
      entryKind: isContractEntryKind(renewal.entryKind)
        ? renewal.entryKind
        : "antigo",
      semester: renewalSemester,
      semesterSource: semesterSourceFor(renewalSemester, pricing),
    });
  }
  return periods;
}

/** Período que contém a competência (modo parcelas), ou null. */
export function periodForCompetence(
  periods: ContractPeriod[],
  month: number,
  year: number
): ContractPeriod | null {
  const key = monthKey(year, month);
  return (
    periods.find(
      (period) =>
        key >= monthKeyOf(period.startDate) &&
        key <= monthKeyOf(period.endDate)
    ) ?? null
  );
}

export interface InstallmentInfo {
  /** Nº da parcela na competência (1-based). */
  index: number;
  /** Total de parcelas do período. */
  total: number;
  period: ContractPeriod;
}

/** Parcela da competência ("parcela X de N"), ou null fora de período. */
export function installmentInfoFor(
  fields: ContractFields,
  supportStartDate: CivilDate,
  month: number,
  year: number,
  pricing?: PricingSettings | null
): InstallmentInfo | null {
  const periods = contractPeriods(fields, supportStartDate, pricing);
  const period = periodForCompetence(periods, month, year);
  if (!period) return null;
  const index =
    monthKey(year, month) - monthKeyOf(period.startDate) + 1;
  if (index < 1 || index > period.installments) return null;
  return { index, total: period.installments, period };
}

/** Rótulo da parcela ("Parcela 3 de 7"). */
export function installmentLabel(info: InstallmentInfo): string {
  return `Parcela ${info.index} de ${info.total}`;
}

/**
 * Vencimento de uma parcela: no primeiro mês do período, o
 * entrante vence no dia de início e o antigo vence no dia de
 * vencimento ou no dia de início (o que for depois — nunca nasce
 * atrasado); nos demais meses vale o dia de vencimento.
 */
export function dueDateForInstallment(
  period: ContractPeriod,
  paymentDay: number,
  month: number,
  year: number
): CivilDate | null {
  const key = monthKey(year, month);
  if (
    key < monthKeyOf(period.startDate) ||
    key > monthKeyOf(period.endDate)
  ) {
    return null;
  }
  const isFirstMonth = key === monthKeyOf(period.startDate);
  if (isFirstMonth) {
    if (period.entryKind === "entrante") return period.startDate;
    const regular = dueDateFor(year, month, paymentDay);
    return compareCivilDates(period.startDate, regular) > 0
      ? period.startDate
      : regular;
  }
  return dueDateFor(year, month, paymentDay);
}

/** Estende um término pelo período, a partir do término atual ou de hoje. */
function extendEnd(
  currentEnd: CivilDate | null,
  durationMonths: ContractDurationMonths,
  today: CivilDate
): CivilDate | null {
  if (durationMonths === null) return null;
  if (currentEnd === null) return null; // já indefinido: nada a estender
  const base =
    compareCivilDates(currentEnd, today) >= 0
      ? addDaysCivil(currentEnd, 1)
      : today;
  return contractEndFor(base, durationMonths);
}

/** Status derivado das datas do contrato em um dia de referência. */
export function deriveContractStatus(
  fields: Pick<ContractFields, "contractEndDate" | "contractTerminatedAt">,
  today: CivilDate = todayCivil()
): ContractStatus {
  if (fields.contractTerminatedAt) return "rescindido";
  if (
    fields.contractEndDate &&
    compareCivilDates(today, fields.contractEndDate) > 0
  ) {
    return "vencido";
  }
  return "vigente";
}

/**
 * Normaliza os campos de contrato de um documento/DTO: preenche os
 * padrões de alunos antigos (indefinido desde o início do
 * atendimento), recalcula o término e o status gravado. Com
 * `pricing`, o calendário letivo dos contratos de parcelas é
 * resolvido contra a configuração atual da escola.
 */
export function normalizeContractFields(
  fields: ContractFields,
  supportStartDate: CivilDate,
  today: CivilDate = todayCivil(),
  pricing?: PricingSettings | null
): Required<ContractFields> {
  const startDate = isCivilDate(fields.contractStartDate)
    ? fields.contractStartDate
    : supportStartDate;
  const durationMonths: ContractDurationMonths = isContractDuration(
    fields.contractDurationMonths
  )
    ? fields.contractDurationMonths
    : null;
  const renewals = (fields.contractRenewals ?? [])
    .filter(
      (r) => isCivilDate(r.renewedAt) && isContractDuration(r.durationMonths)
    )
    .map((r) => {
      const renewal: ContractRenewal = {
        renewedAt: r.renewedAt,
        durationMonths: r.durationMonths,
        previousEndDate: r.previousEndDate ?? null,
        newEndDate: r.newEndDate ?? null,
        semester: normalizeSemesterSnapshot(r.semester),
        periodStartDate:
          r.periodStartDate && isCivilDate(r.periodStartDate)
            ? r.periodStartDate
            : null,
        installments: normalizeInstallments(r.installments),
      };
      if (isContractEntryKind(r.entryKind)) {
        renewal.entryKind = r.entryKind;
      }
      return renewal;
    });
  const terminatedAt = isCivilDate(fields.contractTerminatedAt)
    ? fields.contractTerminatedAt
    : null;

  // Modo parcelas exige semestre válido; sem ele, o contrato é
  // lido como mensalidades (defensivo contra documentos parciais).
  const semesterSnapshot = normalizeSemesterSnapshot(fields.contractSemester);
  const billingMode: BillingMode =
    fields.contractBillingMode === "parcelas-semestre" && semesterSnapshot
      ? "parcelas-semestre"
      : "mensalidades";
  const entryKind: ContractEntryKind = isContractEntryKind(
    fields.contractEntryKind
  )
    ? fields.contractEntryKind
    : "entrante";

  // O calendário letivo segue a configuração atual da escola:
  // com `pricing`, o semestre gravado no contrato é resolvido
  // contra os semestres configurados (editar o fim das aulas
  // reflete em todos os contratos do semestre). Sem casamento,
  // o snapshot gravado continua valendo.
  let semester = semesterSnapshot;
  let installments: number | null = null;
  if (billingMode === "parcelas-semestre" && semesterSnapshot) {
    const resolution = resolveSemesterSnapshot(
      semesterSnapshot,
      pricing,
      startDate
    );
    semester = resolution.semester;
    installments = resolvedInstallments(
      normalizeInstallments(fields.contractInstallments),
      startDate,
      semesterSnapshot,
      semester
    );
    for (const renewal of renewals) {
      const renewalSnapshot = normalizeSemesterSnapshot(renewal.semester);
      if (!renewalSnapshot) continue;
      const renewalStart =
        renewal.periodStartDate && isCivilDate(renewal.periodStartDate)
          ? renewal.periodStartDate
          : renewalSnapshot.startDate;
      const renewalResolution = resolveSemesterSnapshot(
        renewalSnapshot,
        pricing,
        renewalStart
      );
      renewal.semester = renewalResolution.semester;
      renewal.installments = resolvedInstallments(
        normalizeInstallments(renewal.installments),
        renewalStart,
        renewalSnapshot,
        renewalResolution.semester
      );
    }
  }

  // No modo parcelas o término é o fim das aulas do semestre do
  // último período — nunca "início + meses" escorregando para o
  // mês seguinte ao fim do semestre.
  let endDate: CivilDate | null;
  if (billingMode === "parcelas-semestre" && semester) {
    endDate = semester.endDate;
    for (const renewal of renewals) {
      if (renewal.semester) {
        endDate = renewal.semester.endDate;
      } else if (renewal.newEndDate && isCivilDate(renewal.newEndDate)) {
        // Renovação de conversão (mensalidades → parcelas): o
        // término gravado é o fim do semestre convertido.
        endDate = renewal.newEndDate;
      } else {
        endDate = extendEnd(endDate, renewal.durationMonths, renewal.renewedAt);
      }
    }
  } else {
    endDate = recomputeContractEnd(startDate, durationMonths, renewals);
  }

  return {
    contractDurationMonths:
      billingMode === "parcelas-semestre" ? installments : durationMonths,
    contractStartDate: startDate,
    contractEndDate: endDate,
    contractStatus: deriveContractStatus(
      { contractEndDate: endDate, contractTerminatedAt: terminatedAt },
      today
    ),
    contractTerminatedAt: terminatedAt,
    contractTerminationReason: fields.contractTerminationReason ?? null,
    contractRenewals: renewals,
    // O demonstrativo da taxa só existe em contrato rescindido.
    contractTerminationFee:
      terminatedAt !== null
        ? normalizeTerminationFee(fields.contractTerminationFee)
        : null,
    contractBillingMode: billingMode,
    contractSemester: billingMode === "parcelas-semestre" ? semester : null,
    contractInstallments: installments,
    contractEntryKind: entryKind,
  };
}

/** Visão completa do contrato para exibição e regras do financeiro. */
export function contractInfoOf(
  fields: ContractFields,
  supportStartDate: CivilDate,
  today: CivilDate = todayCivil(),
  pricing?: PricingSettings | null
): ContractInfo {
  const normalized = normalizeContractFields(
    fields,
    supportStartDate,
    today,
    pricing
  );
  const status = normalized.contractStatus;
  const notStarted =
    status !== "rescindido" &&
    compareCivilDates(today, normalized.contractStartDate) < 0;
  const daysToEnd =
    normalized.contractEndDate && status !== "rescindido"
      ? diffDaysCivil(normalized.contractEndDate, today)
      : null;
  const periods = contractPeriods(normalized, supportStartDate, pricing);
  const currentPeriod = periods[periods.length - 1] ?? null;
  return {
    durationMonths: normalized.contractDurationMonths,
    startDate: normalized.contractStartDate,
    endDate: normalized.contractEndDate,
    status,
    terminatedAt: normalized.contractTerminatedAt,
    terminationReason: normalized.contractTerminationReason,
    renewals: normalized.contractRenewals,
    daysToEnd,
    // Contrato que ainda não começou nunca pede atenção de
    // vencimento: ele é uma pré-matrícula, não uma cobrança.
    needsAttention:
      !notStarted &&
      (status === "vencido" ||
        (daysToEnd !== null && daysToEnd >= 0 && daysToEnd <= 30)),
    notStarted,
    billingMode: normalized.contractBillingMode,
    semester: currentPeriod?.semester ?? normalized.contractSemester,
    semesterSource:
      normalized.contractBillingMode === "parcelas-semestre"
        ? (currentPeriod?.semesterSource ??
          (normalized.contractSemester
            ? semesterSourceFor(normalized.contractSemester, pricing)
            : null))
        : null,
    installments: currentPeriod?.installments ?? normalized.contractInstallments,
    entryKind: currentPeriod?.entryKind ?? normalized.contractEntryKind,
    periods,
  };
}

/**
 * A competência (mês/ano) está dentro do período do contrato?
 * Do mês de início até o mês do término (ou da rescisão),
 * inclusive. Indefinido não tem limite final.
 */
export function isMonthInContract(
  fields: ContractFields,
  supportStartDate: CivilDate,
  month: number,
  year: number,
  pricing?: PricingSettings | null
): boolean {
  const normalized = normalizeContractFields(
    fields,
    supportStartDate,
    undefined,
    pricing
  );
  const key = monthKey(year, month);
  if (key < monthKeyOf(normalized.contractStartDate)) return false;

  const lastDate = normalized.contractTerminatedAt ?? normalized.contractEndDate;
  if (lastDate && key > monthKeyOf(lastDate)) return false;

  // No modo parcelas a competência precisa estar num período
  // letivo: meses de intervalo entre semestres não têm parcela.
  if (normalized.contractBillingMode === "parcelas-semestre") {
    const periods = contractPeriods(normalized, supportStartDate, pricing);
    if (!periodForCompetence(periods, month, year)) return false;
  }
  return true;
}

/**
 * Aplica uma renovação: estende o término pelo período escolhido a
 * partir do término atual (ou de hoje, se já vencido) e registra a
 * renovação. Renovar um contrato rescindido o reativa a partir de
 * hoje. Renovar para "indefinido" remove o término.
 */
export interface RenewSemesterInput {
  semester: SemesterSnapshot;
  /** Nº de parcelas do novo período (padrão: meses restantes do semestre). */
  installments?: number;
  /** Entrada no novo período (padrão: antigo; reativação: entrante). */
  entryKind?: ContractEntryKind;
}

export function renewContractFields(
  fields: ContractFields,
  supportStartDate: CivilDate,
  durationMonths: ContractDurationMonths,
  today: CivilDate = todayCivil(),
  semesterInput?: RenewSemesterInput,
  pricing?: PricingSettings | null
): Required<ContractFields> {
  const normalized = normalizeContractFields(
    fields,
    supportStartDate,
    today,
    pricing
  );
  const wasTerminated = normalized.contractTerminatedAt !== null;
  const previousEndDate = normalized.contractEndDate;

  // Modo parcelas: renovar é matricular no próximo semestre — o
  // novo período vai do início das aulas (ou de hoje, se o
  // semestre já começou / é reativação) até o fim das aulas.
  // Renovar um contrato de mensalidades com semestre informado
  // converte o contrato para parcelas a partir do novo período.
  if (semesterInput) {
    const semester = normalizeSemesterSnapshot(semesterInput.semester);
    if (semester) {
      const converting =
        normalized.contractBillingMode !== "parcelas-semestre";
      const stillRunning =
        !wasTerminated &&
        previousEndDate !== null &&
        compareCivilDates(previousEndDate, today) >= 0;
      const periodStartDate = stillRunning
        ? semester.startDate
        : compareCivilDates(semester.startDate, today) > 0
          ? semester.startDate
          : today;
      const installments =
        normalizeInstallments(semesterInput.installments) ??
        periodInstallments(periodStartDate, semester.endDate);
      const entryKind =
        semesterInput.entryKind ?? (wasTerminated ? "entrante" : "antigo");
      const renewal: ContractRenewal = {
        renewedAt: today,
        durationMonths: installments,
        previousEndDate,
        newEndDate: semester.endDate,
        // Na conversão o semestre vira o período inicial do
        // contrato; a renovação não o repete (sem período duplicado).
        semester: converting ? null : semester,
        periodStartDate,
        installments,
        entryKind,
      };
      return {
        ...normalized,
        ...(converting
          ? {
              contractBillingMode: "parcelas-semestre" as const,
              contractSemester: semester,
              contractStartDate: periodStartDate,
              contractInstallments: installments,
              contractEntryKind: entryKind,
              contractDurationMonths: installments,
            }
          : {}),
        contractEndDate: semester.endDate,
        contractTerminatedAt: null,
        contractTerminationReason: null,
        contractTerminationFee: null,
        contractRenewals: [...normalized.contractRenewals, renewal],
        contractStatus: deriveContractStatus(
          { contractEndDate: semester.endDate, contractTerminatedAt: null },
          today
        ),
      };
    }
  }

  let newEndDate: CivilDate | null;
  if (durationMonths === null) {
    newEndDate = null;
  } else if (wasTerminated) {
    // Reativação: novo período a partir de hoje.
    newEndDate = contractEndFor(today, durationMonths);
  } else {
    // Contrato indefinido não tem término a estender (newEndDate
    // permanece null); a renovação é registrada mesmo assim.
    newEndDate = extendEnd(previousEndDate, durationMonths, today);
  }

  const renewal: ContractRenewal = {
    renewedAt: today,
    durationMonths,
    previousEndDate,
    newEndDate,
  };

  return {
    ...normalized,
    // A duração gravada é a do período inicial; as renovações
    // estendem o término (recomputeContractEnd as reaplica).
    contractEndDate: newEndDate,
    contractTerminatedAt: null,
    contractTerminationReason: null,
    contractTerminationFee: null,
    contractRenewals: [...normalized.contractRenewals, renewal],
    contractStatus: deriveContractStatus(
      { contractEndDate: newEndDate, contractTerminatedAt: null },
      today
    ),
  };
}

/**
 * Rescinde o contrato na data informada (cobrança até esse mês),
 * gravando o demonstrativo da taxa de cancelamento aplicada
 * (quando informado) para o termo de rescisão.
 */
export function terminateContractFields(
  fields: ContractFields,
  supportStartDate: CivilDate,
  terminatedAt: CivilDate,
  reason?: string | null,
  today: CivilDate = todayCivil(),
  terminationFee?: TerminationFeeSnapshot | null,
  pricing?: PricingSettings | null
): Required<ContractFields> {
  const normalized = normalizeContractFields(
    fields,
    supportStartDate,
    today,
    pricing
  );
  return {
    ...normalized,
    contractTerminatedAt: terminatedAt,
    contractTerminationReason: reason?.trim() ? reason.trim() : null,
    contractTerminationFee: normalizeTerminationFee(terminationFee ?? null),
    contractStatus: "rescindido",
  };
}

/** Rótulo do status para exibição. */
export function contractStatusLabel(status: ContractStatus): string {
  return { vigente: "Vigente", vencido: "Vencido", rescindido: "Rescindido" }[
    status
  ];
}

/** Competência por extenso ("dezembro de 2026") para documentos/mensagens. */
export function competenceLabel(month: number, year: number): string {
  const date = `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-01`;
  const parts = parseCivilDate(date);
  if (!parts) return `${month}/${year}`;
  return new Intl.DateTimeFormat("pt-BR", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(parts.year, parts.month - 1, 1)));
}
