import { Student } from "../../../core/domain/entities";
import { TransactionStatus } from "./TransactionTypes";
import { CivilDate } from "../../application/dates/civilDate";
import type {
  ContractDurationMonths,
  ContractEntryKind,
  ContractRenewal,
  ContractStatus,
  SemesterSnapshot,
} from "../../application/contract/contract";
import type {
  BillingMode,
  PricingPlanSnapshot,
} from "../../application/pricing/pricing";
import type { PromotionalDiscount } from "../../application/pricing/promotionalDiscounts";
import type { TerminationFeeSnapshot } from "../../application/finance/cancellationFee";

export type {
  ContractDurationMonths,
  ContractEntryKind,
  ContractRenewal,
  ContractStatus,
  SemesterSnapshot,
};
export type { BillingMode, PricingPlanSnapshot, PromotionalDiscount };

export const GRADES = [
  "Infantil 4",
  "Infantil 5",
  "Primeiro Ano",
  "Segundo Ano",
  "Terceiro Ano",
  "Quarto Ano",
  "Quinto Ano",
  "Sexto Ano",
  "Sétimo Ano",
] as const;

export type Grade = (typeof GRADES)[number];

export interface HealthProfile {
  allergies: string[];
  medications: string[];
}

export interface PaymentHistory {
  /** Data civil do pagamento ("YYYY-MM-DD"). */
  date: CivilDate;
  status: TransactionStatus;
  /** Valor em centavos inteiros. */
  valueCents: number;
  /** @deprecated Valor legado em reais decimais (transição). */
  value?: number;
}

/**
 * Consentimento do responsável para receber avisos e cobranças por
 * e-mail (LGPD). `at` é o momento em que o consentimento foi dado (ou
 * revogado) e `source` registra onde foi coletado ("cadastro",
 * "edicao", ...). Sem consentimento registrado, nenhum e-mail é
 * enviado ao responsável.
 */
export interface GuardianEmailConsent {
  granted: boolean;
  at?: Date;
  source?: string;
}

/**
 * Consentimento do responsável para receber lembretes por WhatsApp
 * (LGPD). Sem `granted: true` registrado, o sistema não envia
 * lembretes para o aluno. `at` é a data/hora ISO da autorização e
 * `source` indica onde ela foi registrada (ex.: "cadastro", "edicao").
 */
export interface GuardianWhatsappConsent {
  granted: boolean;
  at?: string;
  source?: string;
}

/**
 * Consentimento do responsável para o tratamento dos dados do aluno
 * (LGPD, art. 7º, I e art. 11, I para dados sensíveis de saúde).
 * `policyVersion` é a versão da Política de Privacidade aceita;
 * versão anterior à vigente = reconsentimento pendente. Sem
 * consentimento, o aluno não pode ser cadastrado e dados de saúde
 * não podem ser gravados; a revogação apaga os dados de saúde.
 */
export interface GuardianDataConsent {
  granted: boolean;
  at?: string;
  source?: string;
  policyVersion?: string;
}

/** Responsável que pode assinar o contrato (mãe/pai, separados). */
export interface ContractGuardian {
  name: string;
  phone: string;
}

export interface ContractGuardians {
  mother?: ContractGuardian | null;
  father?: ContractGuardian | null;
}

export interface StudentProps {
  id: string;
  userId: string;
  classId: string;

  name: string;
  /** Data de nascimento como data civil ("YYYY-MM-DD"). */
  birthDate: CivilDate;
  grade: Grade;
  schoolName: string;
  guardianName: string;
  phone: string;
  /** Mãe/pai para assinatura do contrato. Ausente em alunos antigos. */
  contractGuardians?: ContractGuardians | null;
  /** E-mail do responsável para avisos/cobranças. Opcional. */
  guardianEmail?: string | null;
  /** Consentimento do responsável para receber e-mails. Ausente = não enviar. */
  guardianEmailConsent?: GuardianEmailConsent | null;
  /** Consentimento do responsável para receber lembretes por WhatsApp. Ausente = não enviar. */
  guardianWhatsappConsent?: GuardianWhatsappConsent | null;
  /** Consentimento do responsável para o tratamento dos dados do aluno (LGPD). */
  guardianDataConsent?: GuardianDataConsent | null;

  address?: string | null;
  cognitiveDifficulty?: string | null;
  schoolDifficulty?: string[] | null;
  healthProfile?: HealthProfile | null;
  reportHistory?: string[];
  /** Início do atendimento como data civil ("YYYY-MM-DD"). */
  supportStartDate: CivilDate;

  /** Mensalidade em centavos inteiros (fonte da verdade). */
  monthlyPaymentCents: number;
  /** @deprecated Mensalidade legada em reais decimais (transição). */
  monthlyPayment?: number;
  paymentDay: number;
  paymentHistory?: PaymentHistory[];

  /**
   * Contrato: a cobrança mensal só existe dentro do período do
   * contrato. Ausentes em alunos antigos = indefinido desde o
   * `supportStartDate` (ver core/application/contract/contract.ts).
   */
  contractDurationMonths?: ContractDurationMonths;
  contractStartDate?: CivilDate;
  contractEndDate?: CivilDate | null;
  contractStatus?: ContractStatus;
  contractTerminatedAt?: CivilDate | null;
  contractTerminationReason?: string | null;
  contractRenewals?: ContractRenewal[];
  /** Demonstrativo da taxa de cancelamento aplicada na rescisão. */
  contractTerminationFee?: TerminationFeeSnapshot | null;
  /** Modo de cobrança do contrato (ausente = mensalidades). */
  contractBillingMode?: BillingMode;
  /** Semestre letivo contratado (modo parcelas). */
  contractSemester?: SemesterSnapshot | null;
  /** Nº de parcelas do período inicial (modo parcelas). */
  contractInstallments?: number | null;
  /** Entrada no período inicial (modo parcelas). */
  contractEntryKind?: ContractEntryKind;
  /**
   * Descontos promocionais com descrição (uma parcela ou todas).
   * Valem para cobranças em aberto/futuras; parcelas pagas
   * mantêm o demonstrativo gravado no pagamento.
   */
  promotionalDiscounts?: PromotionalDiscount[];

  /** Nível de ensino do plano de preços (ex.: "Educação Infantil"). */
  educationLevel?: string | null;
  /**
   * Plano de preços contratado (semestre, nível, duração e faixas
   * da tabela no momento da contratação) — base do recálculo de
   * cancelamento e do documento do contrato. Ausente em alunos
   * antigos ou sem plano de tabela.
   */
  pricingPlan?: PricingPlanSnapshot | null;

  createdAt?: Date;
  updatedAt?: Date;
}

export interface CreateStudentDTO {
  userId: string;
  classId: string;
  name: string;
  birthDate: CivilDate;
  grade: Grade;
  schoolName: string;
  guardianName: string;
  phone: string;
  contractGuardians?: ContractGuardians | null;
  /** Mensalidade em centavos inteiros. */
  monthlyPaymentCents: number;
  /** @deprecated Mensalidade legada em reais decimais (transição). */
  monthlyPayment?: number;
  paymentDay: number;
  supportStartDate: CivilDate;

  guardianEmail?: string | null;
  guardianEmailConsent?: GuardianEmailConsent | null;
  guardianWhatsappConsent?: GuardianWhatsappConsent | null;
  guardianDataConsent?: GuardianDataConsent | null;
  address?: string | null;
  cognitiveDifficulty?: string | null;
  schoolDifficulty?: string[] | null;
  reportHistory?: string[];
  healthProfile?: HealthProfile | null;

  /** Duração do contrato: 1–24 meses ou null (indefinido). Padrão: indefinido. */
  contractDurationMonths?: ContractDurationMonths;
  /** Início do contrato. Padrão: a data de início do atendimento. */
  contractStartDate?: CivilDate;
  /** Modo de cobrança do contrato (ausente = mensalidades). */
  contractBillingMode?: BillingMode;
  /** Semestre letivo contratado (modo parcelas). */
  contractSemester?: SemesterSnapshot | null;
  /** Nº de parcelas do período inicial (modo parcelas). */
  contractInstallments?: number | null;
  /** Entrada no período inicial (modo parcelas). */
  contractEntryKind?: ContractEntryKind;
  /** Descontos promocionais com descrição. */
  promotionalDiscounts?: PromotionalDiscount[];
  /** Nível de ensino do plano de preços. */
  educationLevel?: string | null;
  /** Plano de preços contratado (snapshot da tabela). */
  pricingPlan?: PricingPlanSnapshot | null;
}

export type UpdateStudentDTO = Partial<
  Omit<StudentProps, "id" | "userId" | "createdAt" | "updatedAt" | "age">
>;

export interface StudentRepository {
  save(student: Student): Promise<void>;
  findById(id: string): Promise<Student | null>;
  findByUserId(userId: string): Promise<Student[] | null>;
  delete(id: string): Promise<void>;
  update(id: string, updates: UpdateStudentDTO): Promise<void>;
}
