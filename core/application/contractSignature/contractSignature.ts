import { createHash, randomBytes } from "crypto";
import type { DocumentModel } from "../documents/documentTypes";
import { formatCents } from "../money/money";
import { normalizeBrazilianPhone } from "../whatsapp/normalizePhone";
import { buildWhatsAppLink } from "../whatsapp/whatsappLink";

/**
 * Assinatura eletrônica simples do contrato pelo responsável.
 * Somente servidor importa este módulo quando usa crypto; os tipos
 * e rótulos também são usados pela interface da escola.
 */

export type ContractGuardianRole = "mother" | "father";

export const CONTRACT_GUARDIAN_LABELS: Record<ContractGuardianRole, string> = {
  mother: "Mãe",
  father: "Pai",
};

export type ContractSignatureStatus =
  | "nao_enviado"
  | "link_gerado"
  | "enviado"
  | "visualizado"
  | "assinado"
  | "expirado"
  | "revogado"
  | "substituido";

export const CONTRACT_SIGNATURE_STATUS_LABELS: Record<
  ContractSignatureStatus,
  string
> = {
  nao_enviado: "Não enviado",
  link_gerado: "Link gerado",
  enviado: "Enviado",
  visualizado: "Visualizado",
  assinado: "Assinado",
  expirado: "Expirado",
  revogado: "Revogado",
  substituido: "Substituído",
};

export interface ContractSummary {
  amountCents: number;
  amountLabel: string;
  paymentDay: number;
  durationLabel: string;
  startDate: string;
  endDate: string | null;
  cancellationRule: string;
}

export interface StoredContractFile {
  provider: "storage" | "firestore";
  /** Caminho no Firebase Storage (provider=storage). */
  path?: string;
  /** Documento em contractSignatureFiles (provider=firestore). */
  docId?: string;
  contentType: string;
  size: number;
  sha256: string;
}

export interface ContractSignatureEnvelope {
  id: string;
  userId: string;
  studentId: string;
  studentName: string;
  role: ContractGuardianRole;
  guardianName: string;
  /** Telefone normalizado E.164 sem '+', só no servidor. */
  guardianPhone: string;
  version: number;
  contractHash: string;
  snapshot: DocumentModel;
  summary: ContractSummary;
  schoolName: string;
  schoolPhone: string;
  status: ContractSignatureStatus;
  tokenHash: string;
  tokenExpiresAt: number;
  sentAt: string | null;
  viewedAt: string | null;
  lastViewedAt: string | null;
  signedAt: string | null;
  signerName: string | null;
  signatureFile: StoredContractFile | null;
  pdfFile: StoredContractFile | null;
  copyTokenHash: string | null;
  copyTokenExpiresAt: number | null;
  deliveryMode: "meta" | "manual_whatsapp" | null;
  deliveryState: "preparado" | "enviado" | "falhou" | null;
  deliveryError: string | null;
  copyDeliveryMode: "meta" | "manual_whatsapp" | null;
  copyDeliveryState: "preparado" | "enviado" | "falhou" | null;
  copyDeliveryError: string | null;
  copySentAt: string | null;
  auditIpHash: string | null;
  auditUserAgent: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ContractSignatureAdminRoleStatus {
  role: ContractGuardianRole;
  label: string;
  guardianName: string;
  guardianPhone: string;
  status: ContractSignatureStatus;
  version: number | null;
  contractHash: string | null;
  currentContractHash: string;
  contractChangedSinceSignature: boolean;
  sentAt: string | null;
  viewedAt: string | null;
  signedAt: string | null;
  signerName: string | null;
  envelopeId: string | null;
  hasPdf: boolean;
  deliveryMode: ContractSignatureEnvelope["deliveryMode"];
  deliveryState: ContractSignatureEnvelope["deliveryState"];
  copyDeliveryState: ContractSignatureEnvelope["copyDeliveryState"];
  copySentAt: string | null;
}

export interface ContractSignatureAdminStatus {
  studentId: string;
  studentName: string;
  roles: ContractSignatureAdminRoleStatus[];
}

export const CONTRACT_SIGNATURE_LINK_TTL_MS = 14 * 24 * 60 * 60 * 1000;
export const CONTRACT_COPY_LINK_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const MAX_SIGNATURE_PNG_BYTES = 250_000;

export function generateContractToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashContractToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export function sha256Hex(data: string | Buffer): string {
  return createHash("sha256").update(data).digest("hex");
}

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([, v]) => v !== undefined)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, v]) => [k, canonical(v)])
    );
  }
  return value;
}

/**
 * Hash do conteúdo contratual. A data de emissão (`placeAndDate`)
 * fica fora: gerar o mesmo contrato amanhã não cria versão nova;
 * mudar valor, período, cláusula, partes ou resumo cria.
 */
export function contractSnapshotHash(input: {
  studentId: string;
  role: ContractGuardianRole;
  snapshot: DocumentModel;
  summary: ContractSummary;
}): string {
  const snapshot = { ...input.snapshot, placeAndDate: "" };
  return sha256Hex(
    JSON.stringify(
      canonical({
        studentId: input.studentId,
        role: input.role,
        snapshot,
        summary: input.summary,
      })
    )
  );
}

export function isContractGuardianRole(
  value: unknown
): value is ContractGuardianRole {
  return value === "mother" || value === "father";
}

export function validateGuardianRecipient(input: {
  name: unknown;
  phone: unknown;
}): { name: string; phone: string } {
  const name = typeof input.name === "string" ? input.name.trim() : "";
  if (name.length < 2 || name.length > 160) {
    throw new Error("Informe o nome completo do responsável.");
  }
  const phone = normalizeBrazilianPhone(
    typeof input.phone === "string" ? input.phone : ""
  );
  if (!phone) throw new Error("Informe um WhatsApp válido com DDD.");
  return { name, phone };
}

export interface ParsedSignaturePng {
  buffer: Buffer;
  width: number;
  height: number;
  sha256: string;
}

/** Valida data URL PNG do canvas: tipo, assinatura, tamanho e dimensões. */
export function parseSignaturePng(value: unknown): ParsedSignaturePng {
  if (typeof value !== "string") throw new Error("Assinatura não recebida.");
  const match = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(value.trim());
  if (!match) throw new Error("A assinatura precisa ser uma imagem PNG.");
  const buffer = Buffer.from(match[1], "base64");
  if (buffer.length < 100 || buffer.length > MAX_SIGNATURE_PNG_BYTES) {
    throw new Error("A imagem da assinatura está vazia ou grande demais.");
  }
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  if (!buffer.subarray(0, 8).equals(signature)) {
    throw new Error("A assinatura precisa ser uma imagem PNG válida.");
  }
  if (buffer.toString("ascii", 12, 16) !== "IHDR") {
    throw new Error("A imagem da assinatura está inválida.");
  }
  const width = buffer.readUInt32BE(16);
  const height = buffer.readUInt32BE(20);
  if (width < 200 || width > 2000 || height < 60 || height > 1000) {
    throw new Error("Desenhe a assinatura no espaço indicado.");
  }
  return { buffer, width, height, sha256: sha256Hex(buffer) };
}

export function validateSignerName(value: unknown): string {
  const name = typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
  if (name.length < 5 || name.length > 160 || !name.includes(" ")) {
    throw new Error("Digite o nome completo de quem está assinando.");
  }
  return name;
}

export function contractSummaryLines(summary: ContractSummary): string[] {
  return [
    `Valor: ${summary.amountLabel}`,
    `Vencimento: dia ${summary.paymentDay} de cada mês`,
    `Duração: ${summary.durationLabel}`,
    `Cancelamento: ${summary.cancellationRule}`,
  ];
}

export function contractLinkMessage(input: {
  guardianName: string;
  studentName: string;
  schoolName: string;
  link: string;
}): string {
  const first = input.guardianName.trim().split(/\s+/)[0] ?? "";
  return [
    `Olá, ${first}! Aqui é do ${input.schoolName || "reforço escolar"}.`,
    `Segue o contrato de ${input.studentName} para leitura e assinatura pelo celular, sem precisar fazer login:`,
    input.link,
    "Leia até o final para liberar a assinatura. Qualquer dúvida, responda por aqui.",
  ].join("\n\n");
}

export function signedCopyMessage(input: {
  guardianName: string;
  studentName: string;
  schoolName: string;
  summary: ContractSummary;
  copyLink: string;
}): string {
  const first = input.guardianName.trim().split(/\s+/)[0] ?? "";
  return [
    `Olá, ${first}! O contrato de ${input.studentName} foi assinado.`,
    "Resumo para você guardar:",
    ...contractSummaryLines(input.summary),
    `Cópia do contrato assinado em PDF: ${input.copyLink}`,
    "Guarde esta conversa para encontrar a cópia quando precisar.",
  ].join("\n");
}

export function whatsAppShareUrl(phone: string, message: string): string | null {
  return buildWhatsAppLink(phone, message)?.href ?? null;
}

export function summaryAmountLabel(amountCents: number): string {
  return formatCents(amountCents);
}

export function formatDateTimeBR(iso: string): string {
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Fortaleza",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}
