import type {
  ClassProps,
  MonthlyPaymentProps,
  NoteProps,
  SchoolSettings,
  StudentProps,
  TransactionProps,
  UserProps,
} from "../../types/entities";
import { PRIVACY_POLICY_VERSION } from "./privacyPolicy";
import type { PricingSettings } from "../pricing/pricing";
import type { FinanceSettings } from "../finance/financeSettings";

/**
 * Exportação de dados (LGPD, art. 18 — acesso e portabilidade).
 * Funções puras que montam o JSON entregue ao titular/responsável.
 * A geração acontece no cliente, a partir de dados que as regras
 * owner-only já restringem ao próprio dono.
 */

export interface StudentExport {
  exportadoEm: string;
  versaoPoliticaPrivacidade: string;
  aluno: StudentProps;
  anotacoes: NoteProps[];
  mensalidades: MonthlyPaymentProps[];
}

export interface AccountExport {
  exportadoEm: string;
  versaoPoliticaPrivacidade: string;
  perfil: UserProps;
  escola: SchoolSettings | null;
  tabelasDePrecos: PricingSettings | null;
  configuracaoFinanceira: FinanceSettings | null;
  alunos: StudentProps[];
  turmas: ClassProps[];
  transacoes: TransactionProps[];
  anotacoes: NoteProps[];
  mensalidades: MonthlyPaymentProps[];
}

/** Normaliza Dates/Timestamps para strings ISO no JSON final. */
function toPlainJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function buildStudentExport(input: {
  student: StudentProps;
  notes: NoteProps[];
  payments: MonthlyPaymentProps[];
  exportedAt?: Date;
}): StudentExport {
  return toPlainJson({
    exportadoEm: (input.exportedAt ?? new Date()).toISOString(),
    versaoPoliticaPrivacidade: PRIVACY_POLICY_VERSION,
    aluno: input.student,
    anotacoes: input.notes,
    mensalidades: input.payments,
  });
}

export function buildAccountExport(input: {
  profile: UserProps;
  schoolSettings?: SchoolSettings | null;
  pricingSettings?: PricingSettings | null;
  financeSettings?: FinanceSettings | null;
  students: StudentProps[];
  classes: ClassProps[];
  transactions: TransactionProps[];
  notes: NoteProps[];
  payments: MonthlyPaymentProps[];
  exportedAt?: Date;
}): AccountExport {
  return toPlainJson({
    exportadoEm: (input.exportedAt ?? new Date()).toISOString(),
    versaoPoliticaPrivacidade: PRIVACY_POLICY_VERSION,
    perfil: input.profile,
    escola: input.schoolSettings ?? null,
    tabelasDePrecos: input.pricingSettings ?? null,
    configuracaoFinanceira: input.financeSettings ?? null,
    alunos: input.students,
    turmas: input.classes,
    transacoes: input.transactions,
    anotacoes: input.notes,
    mensalidades: input.payments,
  });
}

/** Nome de arquivo de exportação com a data (AAAA-MM-DD). */
export function exportFileName(prefix: string, date: Date = new Date()): string {
  const day = date.toISOString().slice(0, 10);
  const slug = prefix
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `${slug}-${day}.json`;
}
