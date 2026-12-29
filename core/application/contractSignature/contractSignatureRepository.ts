import type { StudentProps, ContractGuardians } from "../../types/entities/studentTypes";
import type { SchoolSettings } from "../../types/entities/schoolSettingsTypes";
import type { PricingSettings } from "../pricing/pricing";
import type { FinanceSettings } from "../finance/financeSettings";
import type {
  ContractSignatureEnvelope,
  StoredContractFile,
} from "./contractSignature";

export interface ContractSignatureContextData {
  student: StudentProps;
  className: string | null;
  school: SchoolSettings | null;
  pricing: PricingSettings;
  finance: FinanceSettings;
}

export interface ContractSignatureRepository {
  loadContext(studentId: string): Promise<ContractSignatureContextData | null>;
  updateContractGuardians(
    studentId: string,
    guardians: ContractGuardians
  ): Promise<void>;
  listEnvelopes(studentId: string): Promise<ContractSignatureEnvelope[]>;
  getEnvelope(id: string): Promise<ContractSignatureEnvelope | null>;
  findByTokenHash(hash: string): Promise<ContractSignatureEnvelope | null>;
  findByCopyTokenHash(hash: string): Promise<ContractSignatureEnvelope | null>;
  createEnvelope(envelope: ContractSignatureEnvelope): Promise<void>;
  updateEnvelope(
    id: string,
    patch: Partial<ContractSignatureEnvelope>
  ): Promise<void>;
  /** Assina atomicamente; null se já assinado/expirado/revogado. */
  signEnvelope(
    id: string,
    patch: Partial<ContractSignatureEnvelope>,
    now: number
  ): Promise<ContractSignatureEnvelope | null>;
  storeFile(input: {
    userId: string;
    studentId: string;
    envelopeId: string;
    kind: "signature" | "pdf";
    buffer: Buffer;
    contentType: string;
  }): Promise<StoredContractFile>;
  readFile(file: StoredContractFile): Promise<Buffer>;
  checkRateLimit(input: {
    key: string;
    limit: number;
    windowMs: number;
    now: number;
  }): Promise<boolean>;
}
