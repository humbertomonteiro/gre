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
  isCivilDate,
  monthKey,
  monthKeyOf,
  parseCivilDate,
  todayCivil,
} from "../dates/civilDate";
import {
  TerminationFeeSnapshot,
  normalizeTerminationFee,
} from "../finance/cancellationFee";

export type ContractDurationMonths = number | null;

export const MIN_CONTRACT_MONTHS = 1;
export const MAX_CONTRACT_MONTHS = 24;

export type ContractStatus = "vigente" | "vencido" | "rescindido";

export interface ContractRenewal {
  /** Data civil em que a renovação foi registrada. */
  renewedAt: CivilDate;
  /** Período acrescentado (1–24 meses ou null = tornou-se indefinido). */
  durationMonths: ContractDurationMonths;
  /** Término anterior à renovação (null = era indefinido). */
  previousEndDate: CivilDate | null;
  /** Novo término após a renovação (null = indefinido). */
  newEndDate: CivilDate | null;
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
 * atendimento), recalcula o término e o status gravado.
 */
export function normalizeContractFields(
  fields: ContractFields,
  supportStartDate: CivilDate,
  today: CivilDate = todayCivil()
): Required<ContractFields> {
  const startDate = isCivilDate(fields.contractStartDate)
    ? fields.contractStartDate
    : supportStartDate;
  const durationMonths: ContractDurationMonths = isContractDuration(
    fields.contractDurationMonths
  )
    ? fields.contractDurationMonths
    : null;
  const renewals = (fields.contractRenewals ?? []).filter(
    (r) => isCivilDate(r.renewedAt) && isContractDuration(r.durationMonths)
  );
  const terminatedAt = isCivilDate(fields.contractTerminatedAt)
    ? fields.contractTerminatedAt
    : null;
  const endDate = recomputeContractEnd(startDate, durationMonths, renewals);

  return {
    contractDurationMonths: durationMonths,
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
  };
}

/** Visão completa do contrato para exibição e regras do financeiro. */
export function contractInfoOf(
  fields: ContractFields,
  supportStartDate: CivilDate,
  today: CivilDate = todayCivil()
): ContractInfo {
  const normalized = normalizeContractFields(fields, supportStartDate, today);
  const status = normalized.contractStatus;
  const notStarted =
    status !== "rescindido" &&
    compareCivilDates(today, normalized.contractStartDate) < 0;
  const daysToEnd =
    normalized.contractEndDate && status !== "rescindido"
      ? diffDaysCivil(normalized.contractEndDate, today)
      : null;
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
  year: number
): boolean {
  const normalized = normalizeContractFields(fields, supportStartDate);
  const key = monthKey(year, month);
  if (key < monthKeyOf(normalized.contractStartDate)) return false;

  const lastDate = normalized.contractTerminatedAt ?? normalized.contractEndDate;
  if (lastDate && key > monthKeyOf(lastDate)) return false;
  return true;
}

/**
 * Aplica uma renovação: estende o término pelo período escolhido a
 * partir do término atual (ou de hoje, se já vencido) e registra a
 * renovação. Renovar um contrato rescindido o reativa a partir de
 * hoje. Renovar para "indefinido" remove o término.
 */
export function renewContractFields(
  fields: ContractFields,
  supportStartDate: CivilDate,
  durationMonths: ContractDurationMonths,
  today: CivilDate = todayCivil()
): Required<ContractFields> {
  const normalized = normalizeContractFields(fields, supportStartDate, today);
  const wasTerminated = normalized.contractTerminatedAt !== null;

  const previousEndDate = normalized.contractEndDate;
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
  terminationFee?: TerminationFeeSnapshot | null
): Required<ContractFields> {
  const normalized = normalizeContractFields(fields, supportStartDate, today);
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
