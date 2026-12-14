import type { PortalRateLimitRecord } from "./portalSecurity";
import type { PricingPlanSnapshot } from "../pricing/pricing";
import type {
  ContractRenewal,
  SemesterSnapshot,
} from "../contract/contract";
import type {
  AppliedPromoDiscount,
  PromotionalDiscount,
} from "../pricing/promotionalDiscounts";

/**
 * Contrato de persistência do portal (implementado pelo repositório
 * Admin SDK). Todas as coleções do portal são acessíveis somente
 * pelo servidor — as regras do Firestore negam qualquer acesso do
 * cliente.
 */

export interface PortalStudentRecord {
  id: string;
  userId: string;
  classId: string;
  name: string;
  grade: string;
  schoolName: string;
  guardianName: string;
  guardianEmail: string | null;
  supportStartDate: string;
  monthlyPaymentCents: number;
  paymentDay: number;
  /** Campos de contrato do aluno (duração, período, rescisão). */
  contractDurationMonths?: number | null;
  contractStartDate?: string | null;
  contractEndDate?: string | null;
  contractStatus?: string | null;
  contractTerminatedAt?: string | null;
  /** Modo de cobrança do contrato (parcelas por semestre). */
  contractBillingMode?: string | null;
  contractSemester?: SemesterSnapshot | null;
  contractInstallments?: number | null;
  contractEntryKind?: string | null;
  contractRenewals?: ContractRenewal[];
  /** Descontos promocionais do aluno (descrição e escopo). */
  promotionalDiscounts?: PromotionalDiscount[];
  /** Plano de preços contratado (tabela), quando houver. */
  pricingPlan?: PricingPlanSnapshot | null;
}

export interface PortalClassRecord {
  id: string;
  name: string;
  time: string;
}

export interface PortalPaymentRecord {
  id: string;
  studentId: string;
  userId: string;
  month: number;
  year: number;
  dueDay: number;
  dueDate: string;
  expectedValueCents: number;
  paidValueCents?: number;
  status: "pending" | "paid" | "overdue";
  paidAtDate?: string;
  overdueSinceDate?: string;
  discountCents?: number;
  promoDiscountCents?: number;
  promoDiscountsApplied?: AppliedPromoDiscount[];
  installmentIndex?: number;
  installmentTotal?: number;
  kind?: string;
  label?: string;
}

export interface PortalSettingsRecord {
  studentId: string;
  userId: string;
  enabled: boolean;
  sessionVersion: number;
  lastAccessAt: string | null;
}

export interface PortalTokenRecord {
  id: string;
  tokenHash: string;
  guardianEmail: string;
  studentIds: string[];
  expiresAt: number;
  usedAt: number | null;
  revokedAt: number | null;
  createdAt: number;
}

export interface PortalPublicationRecord {
  id: string;
  userId: string;
  studentId: string | null;
  classId: string | null;
  kind: "comunicado" | "relatorio";
  title: string;
  body: string;
  publishedAt: string;
}

export interface PortalAccessLogRecord {
  studentIds: string[];
  guardianEmail: string;
  action: string;
  at: string;
}

export interface PortalRepository {
  findStudentsByGuardianEmail(email: string): Promise<PortalStudentRecord[]>;
  findStudentById(studentId: string): Promise<PortalStudentRecord | null>;
  findClassById(classId: string): Promise<PortalClassRecord | null>;
  findPaymentsByStudentId(studentId: string): Promise<PortalPaymentRecord[]>;

  getSettings(studentId: string): Promise<PortalSettingsRecord | null>;
  upsertSettings(settings: PortalSettingsRecord): Promise<void>;

  createToken(token: PortalTokenRecord): Promise<void>;
  findTokenByHash(tokenHash: string): Promise<PortalTokenRecord | null>;
  /** Marca o token como usado de forma atômica; false se já usado/expirado/revogado. */
  consumeToken(tokenId: string, now: number): Promise<boolean>;
  revokeTokensForStudents(studentIds: string[], now: number): Promise<void>;

  checkRateLimit(
    key: string,
    now: number
  ): Promise<{ allowed: boolean }>;

  logAccess(entry: PortalAccessLogRecord): Promise<void>;
  listAccessLog(
    studentId: string,
    limit: number
  ): Promise<PortalAccessLogRecord[]>;

  createPublication(pub: PortalPublicationRecord): Promise<void>;
  listPublicationsByOwner(userId: string): Promise<PortalPublicationRecord[]>;
  listPublicationsForStudent(
    studentId: string,
    classId: string
  ): Promise<PortalPublicationRecord[]>;
  deletePublication(id: string): Promise<void>;
  findPublicationById(id: string): Promise<PortalPublicationRecord | null>;
}

export type { PortalRateLimitRecord };
