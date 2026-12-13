/**
 * Datas civis ("YYYY-MM-DD").
 *
 * Vencimentos, competências, nascimento, início do atendimento,
 * data de pagamento e data da transação são datas civis: um dia do
 * calendário, sem hora nem fuso. Guardá-las como timestamp fazia o
 * dia "andar" conforme o fuso do servidor/navegador (ex.: meia-noite
 * UTC vira o dia anterior em America/Fortaleza).
 *
 * Convenções:
 * - O formato é sempre "YYYY-MM-DD" com zeros à esquerda, o que
 *   permite comparar datas civis lexicograficamente.
 * - "Hoje" é calculado no fuso America/Fortaleza (o fuso do GRE),
 *   independente do fuso do servidor (Vercel roda em UTC).
 * - O dia de vencimento é limitado ao último dia do mês: dia 31 em
 *   fevereiro vence dia 28 (ou 29 em ano bissexto) — nunca "vaza"
 *   para o mês seguinte.
 * - Timestamps de criação/atualização e de envio de lembretes
 *   continuam instantes (Date/Timestamp); só datas de calendário
 *   viram datas civis.
 */

export type CivilDate = string;

export const CIVIL_TIME_ZONE = "America/Fortaleza";

const CIVIL_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export interface CivilDateParts {
  year: number;
  month: number; // 1–12
  day: number; // 1–31
}

/** Último dia do mês (28–31), considerando ano bissexto. */
export function lastDayOfMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function pad(value: number, length = 2): string {
  return String(value).padStart(length, "0");
}

/** Monta uma data civil a partir das partes, limitando o dia ao mês. */
export function civilDateFromParts(
  year: number,
  month: number,
  day: number
): CivilDate {
  const clampedDay = Math.min(Math.max(day, 1), lastDayOfMonth(year, month));
  return `${pad(year, 4)}-${pad(month)}-${pad(clampedDay)}`;
}

/** Quebra uma data civil em partes, ou `null` se for inválida. */
export function parseCivilDate(value: unknown): CivilDateParts | null {
  if (typeof value !== "string" || !CIVIL_DATE_PATTERN.test(value)) {
    return null;
  }
  const [year, month, day] = value.split("-").map(Number);
  if (month < 1 || month > 12) return null;
  if (day < 1 || day > lastDayOfMonth(year, month)) return null;
  return { year, month, day };
}

/** A string é uma data civil válida (formato e calendário)? */
export function isCivilDate(value: unknown): value is CivilDate {
  return parseCivilDate(value) !== null;
}

/** Data civil de vencimento de uma competência (ano/mês/dia do aluno). */
export function dueDateFor(year: number, month: number, dueDay: number): CivilDate {
  return civilDateFromParts(year, month, dueDay);
}

/** Índice linear de uma competência (ano/mês), para comparar meses. */
export function monthIndex(year: number, month: number): number {
  return year * 12 + (month - 1);
}

/** A competência (mês/ano) é anterior ao mês de início do aluno? */
export function isMonthBeforeStart(
  supportStartDate: CivilDate,
  month: number,
  year: number
): boolean {
  const start = parseCivilDate(supportStartDate);
  if (!start) return false;
  return monthIndex(year, month) < monthIndex(start.year, start.month);
}

/**
 * Data civil de vencimento da mensalidade de um aluno numa
 * competência, ou `null` quando a competência é anterior ao mês
 * de início do aluno (nesses meses não existe mensalidade).
 *
 * No mês de início, o vencimento é o dia de vencimento do aluno
 * ou o próprio dia de início — o que for depois: quem começa
 * depois do dia de vencimento não nasce atrasado. Nos meses
 * seguintes vale o dia de vencimento (com clamp de fim de mês).
 */
export function dueDateForStudentMonth(
  supportStartDate: CivilDate,
  dueDay: number,
  month: number,
  year: number
): CivilDate | null {
  const start = parseCivilDate(supportStartDate);
  if (!start) return dueDateFor(year, month, dueDay);
  if (isMonthBeforeStart(supportStartDate, month, year)) return null;
  const regular = dueDateFor(year, month, dueDay);
  const isStartMonth = start.year === year && start.month === month;
  if (isStartMonth && compareCivilDates(supportStartDate, regular) > 0) {
    return supportStartDate;
  }
  return regular;
}

/** Competência anterior (mês/ano), atravessando a virada de ano. */
export function previousMonth(
  year: number,
  month: number
): { year: number; month: number } {
  return month === 1 ? { year: year - 1, month: 12 } : { year, month: month - 1 };
}

/**
 * Data civil correspondente a um instante, no fuso informado
 * (America/Fortaleza por padrão). É assim que "hoje" é definido
 * para vencimentos e atrasos, mesmo com o servidor em UTC.
 */
export function civilDateFromInstant(
  instant: Date,
  timeZone: string = CIVIL_TIME_ZONE
): CivilDate {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(instant);

  const get = (type: string) =>
    Number(parts.find((p) => p.type === type)?.value ?? "0");
  return civilDateFromParts(get("year"), get("month"), get("day"));
}

/** "Hoje" como data civil no fuso do GRE. */
export function todayCivil(now: Date = new Date()): CivilDate {
  return civilDateFromInstant(now, CIVIL_TIME_ZONE);
}

/**
 * O instante é exatamente meia-noite UTC (00:00:00.000Z)? É a
 * assinatura de uma data digitada num campo de data
 * (`<input type="date">` → `new Date("YYYY-MM-DD")` grava
 * meia-noite UTC): a data que a pessoa digitou é a data UTC.
 */
function isUtcMidnight(instant: Date): boolean {
  return (
    instant.getUTCHours() === 0 &&
    instant.getUTCMinutes() === 0 &&
    instant.getUTCSeconds() === 0 &&
    instant.getUTCMilliseconds() === 0
  );
}

/**
 * Normaliza uma entrada de data (Date, string ISO ou data civil)
 * para data civil. Datas civis válidas passam direto; o restante
 * retorna `null` quando não é uma data reconhecível.
 *
 * Instantes exatamente em meia-noite UTC convertem para a data
 * UTC: eles nasceram de um campo de data, e converter no fuso do
 * GRE exibiria o dia anterior ao digitado (o bug de fuso que esta
 * migração corrige). Demais instantes convertem no fuso do GRE,
 * como `civilDateFromInstant`.
 */
export function toCivilDate(value: unknown): CivilDate | null {
  if (isCivilDate(value)) return value;
  const instant =
    value instanceof Date
      ? value
      : typeof value === "string"
        ? new Date(value)
        : null;
  if (!instant || Number.isNaN(instant.getTime())) return null;
  if (isUtcMidnight(instant)) {
    return civilDateFromParts(
      instant.getUTCFullYear(),
      instant.getUTCMonth() + 1,
      instant.getUTCDate()
    );
  }
  return civilDateFromInstant(instant);
}

/** Compara duas datas civis: -1, 0 ou 1. */
export function compareCivilDates(a: CivilDate, b: CivilDate): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

function toUtcMillis(parts: CivilDateParts): number {
  return Date.UTC(parts.year, parts.month - 1, parts.day);
}

/** Soma (ou subtrai) dias corridos a uma data civil. */
export function addDaysCivil(date: CivilDate, days: number): CivilDate {
  const parts = parseCivilDate(date);
  if (!parts) throw new Error(`Data civil inválida: ${date}`);
  const shifted = new Date(toUtcMillis(parts) + days * 86_400_000);
  return civilDateFromParts(
    shifted.getUTCFullYear(),
    shifted.getUTCMonth() + 1,
    shifted.getUTCDate()
  );
}

/** Dias corridos de `from` até `to` (positivo quando `to` é depois). */
export function diffDaysCivil(to: CivilDate, from: CivilDate): number {
  const a = parseCivilDate(to);
  const b = parseCivilDate(from);
  if (!a || !b) throw new Error("Data civil inválida no cálculo de dias.");
  return Math.round((toUtcMillis(a) - toUtcMillis(b)) / 86_400_000);
}

/**
 * Meses de calendário entre duas datas civis (só ano/mês contam),
 * mesma semântica do `differenceInCalendarMonths` usada antes:
 * de 10/01 para 05/02 = 1 mês de calendário.
 */
export function diffCalendarMonthsCivil(to: CivilDate, from: CivilDate): number {
  const a = parseCivilDate(to);
  const b = parseCivilDate(from);
  if (!a || !b) throw new Error("Data civil inválida no cálculo de meses.");
  return (a.year - b.year) * 12 + (a.month - b.month);
}

/**
 * Soma (ou subtrai) meses de calendário a uma data civil, limitando
 * o dia ao último dia do mês de destino (31/01 + 1 mês = 28/02).
 * Usado no cálculo do término de contratos.
 */
export function addMonthsCivil(date: CivilDate, months: number): CivilDate {
  const parts = parseCivilDate(date);
  if (!parts) throw new Error(`Data civil inválida: ${date}`);
  const total = parts.year * 12 + (parts.month - 1) + months;
  const year = Math.floor(total / 12);
  const month = (total % 12) + 1;
  return civilDateFromParts(year, month, parts.day);
}

/** Chave comparável de competência: ano*12 + (mês-1). */
export function monthKey(year: number, month: number): number {
  return year * 12 + (month - 1);
}

/** Chave de competência da data civil informada. */
export function monthKeyOf(date: CivilDate): number {
  const parts = parseCivilDate(date);
  if (!parts) throw new Error(`Data civil inválida: ${date}`);
  return monthKey(parts.year, parts.month);
}

/** Competência (ano/mês) correspondente a uma chave de `monthKey`. */
export function competenceFromKey(key: number): { year: number; month: number } {
  return { year: Math.floor(key / 12), month: (key % 12) + 1 };
}

const MONTH_SHORT_LABELS = [
  "jan",
  "fev",
  "mar",
  "abr",
  "mai",
  "jun",
  "jul",
  "ago",
  "set",
  "out",
  "nov",
  "dez",
] as const;

/** Rótulo curto de competência para selos (ex.: "jan/2027"). */
export function monthShortLabel(year: number, month: number): string {
  return `${MONTH_SHORT_LABELS[month - 1] ?? month}/${year}`;
}

/** Rótulo curto do mês de uma data civil (ex.: "jan/2027"). */
export function startMonthShortLabel(date: CivilDate): string {
  const parts = parseCivilDate(date);
  if (!parts) return date;
  return monthShortLabel(parts.year, parts.month);
}

/**
 * Formata uma data civil em pt-BR sem deslocamento de fuso
 * (ex.: "13 de dezembro de 2026" ou "13/12/2026").
 */
export function formatCivilDateBR(
  date: CivilDate,
  options: Intl.DateTimeFormatOptions = {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }
): string {
  const parts = parseCivilDate(date);
  if (!parts) return date;
  return new Intl.DateTimeFormat("pt-BR", {
    ...options,
    timeZone: "UTC",
  }).format(new Date(toUtcMillis(parts)));
}

/**
 * Converte uma data civil para um instante estável (meio-dia UTC),
 * usado apenas para preencher os campos legados de timestamp
 * durante a transição — o meio-dia evita virada de dia em qualquer
 * fuso das Américas.
 */
export function civilDateToLegacyInstant(date: CivilDate): Date {
  const parts = parseCivilDate(date);
  if (!parts) throw new Error(`Data civil inválida: ${date}`);
  return new Date(Date.UTC(parts.year, parts.month - 1, parts.day, 12));
}
