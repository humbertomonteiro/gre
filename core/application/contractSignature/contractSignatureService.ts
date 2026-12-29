import { AppError } from "../../errors";
import { buildDocument } from "../documents/buildDocuments";
import {
  contractDurationLabel,
  contractInfoOf,
  installmentsLabel,
} from "../contract/contract";
import { CANCELLATION_RULE_LABELS } from "../finance/cancellationFee";
import { formatCents } from "../money/money";
import { lateFeeRuleFromConfig } from "../money/lateFee";
import type { ContractGuardians } from "../../types/entities/studentTypes";
import {
  CONTRACT_COPY_LINK_TTL_MS,
  CONTRACT_GUARDIAN_LABELS,
  CONTRACT_SIGNATURE_LINK_TTL_MS,
  ContractGuardianRole,
  ContractSignatureAdminStatus,
  ContractSignatureEnvelope,
  ContractSummary,
  contractLinkMessage,
  contractSnapshotHash,
  formatDateTimeBR,
  generateContractToken,
  hashContractToken,
  parseSignaturePng,
  sha256Hex,
  signedCopyMessage,
  summaryAmountLabel,
  validateGuardianRecipient,
  validateSignerName,
  whatsAppShareUrl,
} from "./contractSignature";
import type {
  ContractSignatureContextData,
  ContractSignatureRepository,
} from "./contractSignatureRepository";
import { buildSignedContractPdf } from "./contractPdf";

export interface ContractWhatsAppDelivery {
  mode: "meta" | "manual_whatsapp";
  state: "preparado" | "enviado" | "falhou";
  error: string | null;
  shareUrl: string | null;
}

export interface ContractWhatsAppSender {
  sendLink(input: {
    userId: string;
    student: ContractSignatureContextData["student"];
    guardianName: string;
    guardianPhone: string;
    studentName: string;
    schoolName: string;
    link: string;
    message: string;
  }): Promise<ContractWhatsAppDelivery>;
  sendCopy(input: {
    userId: string;
    student: ContractSignatureContextData["student"];
    guardianName: string;
    guardianPhone: string;
    studentName: string;
    schoolName: string;
    summary: ContractSummary;
    copyLink: string;
    message: string;
    pdf: Buffer;
    filename: string;
  }): Promise<ContractWhatsAppDelivery>;
}

function todayFortaleza(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Fortaleza",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function cancellationLabel(ctx: ContractSignatureContextData): string {
  const config = ctx.finance.cancellation;
  const base = CANCELLATION_RULE_LABELS[config.mode];
  const detail =
    config.mode === "fixa" && config.fixedCents > 0
      ? ` de ${formatCents(config.fixedCents)}`
      : config.mode === "percentual-restante" && config.percentBps > 0
        ? ` de ${(config.percentBps / 100).toLocaleString("pt-BR")}%`
        : "";
  return `${base}${detail}, com aviso prévio mínimo de 15 dias; parcelas até o mês da rescisão continuam devidas.`;
}

function displayPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, "");
  if (digits.length === 11) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
  }
  if (digits.length === 10) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  }
  return phone;
}

function buildCurrent(
  ctx: ContractSignatureContextData,
  role: ContractGuardianRole,
  recipient: { name: string; phone: string }
) {
  const student = {
    ...ctx.student,
    guardianName: recipient.name,
    phone: displayPhone(recipient.phone),
  };
  const today = todayFortaleza();
  const snapshot = buildDocument("contrato", {
    student,
    className: ctx.className,
    school: ctx.school,
    payments: [],
    lateFeeRule: lateFeeRuleFromConfig(ctx.finance.lateFee),
    pricing: ctx.pricing,
    today,
  });
  const info = contractInfoOf(student, student.supportStartDate, today, ctx.pricing);
  const durationLabel =
    info.billingMode === "parcelas-semestre"
      ? `${installmentsLabel(info.installments ?? 0)}${info.endDate ? `, até ${info.endDate.split("-").reverse().join("/")}` : ""}`
      : `${contractDurationLabel(info.durationMonths)}${info.endDate ? `, até ${info.endDate.split("-").reverse().join("/")}` : ""}`;
  const summary: ContractSummary = {
    amountCents: student.monthlyPaymentCents,
    amountLabel: summaryAmountLabel(student.monthlyPaymentCents),
    paymentDay: student.paymentDay,
    durationLabel,
    startDate: info.startDate,
    endDate: info.endDate,
    cancellationRule: cancellationLabel(ctx),
  };
  return {
    snapshot,
    summary,
    hash: contractSnapshotHash({
      studentId: student.id,
      role,
      snapshot,
      summary,
    }),
  };
}

function recipientFor(
  ctx: ContractSignatureContextData,
  role: ContractGuardianRole
): { name: string; phone: string } {
  const saved = ctx.student.contractGuardians?.[role];
  if (saved?.name || saved?.phone) {
    return { name: saved.name ?? "", phone: saved.phone ?? "" };
  }
  // Aluno antigo: o responsável principal entra como sugestão da mãe,
  // editável antes do envio. Pai começa vazio.
  return role === "mother"
    ? { name: ctx.student.guardianName, phone: ctx.student.phone }
    : { name: "", phone: "" };
}

function effectiveStatus(
  envelope: ContractSignatureEnvelope,
  now = Date.now()
): ContractSignatureEnvelope["status"] {
  if (
    envelope.status !== "assinado" &&
    envelope.status !== "revogado" &&
    envelope.status !== "substituido" &&
    envelope.tokenExpiresAt <= now
  ) {
    return "expirado";
  }
  return envelope.status;
}

export class ContractSignatureService {
  constructor(
    private readonly repo: ContractSignatureRepository,
    private readonly whatsapp: ContractWhatsAppSender
  ) {}

  private async contextForOwner(ownerId: string, studentId: string) {
    const ctx = await this.repo.loadContext(studentId);
    if (!ctx || ctx.student.userId !== ownerId) {
      throw new AppError("Aluno não encontrado.", 404);
    }
    return ctx;
  }

  async getAdminStatus(
    ownerId: string,
    studentId: string
  ): Promise<ContractSignatureAdminStatus> {
    const ctx = await this.contextForOwner(ownerId, studentId);
    const envelopes = await this.repo.listEnvelopes(studentId);
    const roles = (["mother", "father"] as const).map((role) => {
      const recipient = recipientFor(ctx, role);
      let currentHash = "";
      try {
        const valid = validateGuardianRecipient(recipient);
        currentHash = buildCurrent(ctx, role, valid).hash;
      } catch {
        currentHash = "";
      }
      const roleEnvelopes = envelopes
        .filter((e) => e.role === role)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      const latest = roleEnvelopes[0] ?? null;
      const latestSigned = roleEnvelopes.find((e) => e.status === "assinado");
      return {
        role,
        label: CONTRACT_GUARDIAN_LABELS[role],
        guardianName: recipient.name,
        guardianPhone: recipient.phone,
        status: latest ? effectiveStatus(latest) : ("nao_enviado" as const),
        version: latest?.version ?? null,
        contractHash: latest?.contractHash ?? null,
        currentContractHash: currentHash,
        contractChangedSinceSignature: Boolean(
          latestSigned && currentHash && latestSigned.contractHash !== currentHash
        ),
        sentAt: latest?.sentAt ?? null,
        viewedAt: latest?.viewedAt ?? null,
        signedAt: latest?.signedAt ?? null,
        signerName: latest?.signerName ?? null,
        envelopeId: latest?.id ?? null,
        hasPdf: Boolean(latest?.pdfFile),
        deliveryMode: latest?.deliveryMode ?? null,
        deliveryState: latest?.deliveryState ?? null,
        copyDeliveryState: latest?.copyDeliveryState ?? null,
        copySentAt: latest?.copySentAt ?? null,
      };
    });
    return { studentId, studentName: ctx.student.name, roles };
  }

  async prepareSend(input: {
    ownerId: string;
    studentId: string;
    role: ContractGuardianRole;
    guardianName: unknown;
    guardianPhone: unknown;
    origin: string;
  }) {
    const ctx = await this.contextForOwner(input.ownerId, input.studentId);
    const recipient = validateGuardianRecipient({
      name: input.guardianName,
      phone: input.guardianPhone,
    });
    const guardians: ContractGuardians = {
      ...(ctx.student.contractGuardians ?? {}),
      [input.role]: recipient,
    };
    await this.repo.updateContractGuardians(input.studentId, guardians);
    ctx.student.contractGuardians = guardians;

    const current = buildCurrent(ctx, input.role, recipient);
    const envelopes = await this.repo.listEnvelopes(input.studentId);
    const roleEnvelopes = envelopes.filter((e) => e.role === input.role);
    const signedSame = roleEnvelopes.find(
      (e) => e.status === "assinado" && e.contractHash === current.hash
    );
    if (signedSame) {
      throw new AppError(
        "Este contrato já foi assinado por este responsável. Use “Reenviar cópia”.",
        409
      );
    }

    const sameHash = roleEnvelopes
      .filter((e) => e.contractHash === current.hash)
      .sort((a, b) => b.version - a.version)[0];
    const version =
      sameHash?.version ??
      Math.max(0, ...roleEnvelopes.map((e) => e.version)) + 1;

    // Link novo revoga qualquer link anterior ainda não assinado.
    for (const old of roleEnvelopes) {
      if (old.status !== "assinado" && old.status !== "revogado") {
        await this.repo.updateEnvelope(old.id, {
          status: old.contractHash === current.hash ? "revogado" : "substituido",
          updatedAt: new Date().toISOString(),
        });
      }
    }

    const token = generateContractToken();
    const now = new Date();
    const envelope: ContractSignatureEnvelope = {
      id: crypto.randomUUID(),
      userId: input.ownerId,
      studentId: input.studentId,
      studentName: ctx.student.name,
      role: input.role,
      guardianName: recipient.name,
      guardianPhone: recipient.phone,
      version,
      contractHash: current.hash,
      snapshot: current.snapshot,
      summary: current.summary,
      schoolName: ctx.school?.schoolName ?? "",
      schoolPhone: ctx.school?.phone ?? "",
      status: "link_gerado",
      tokenHash: hashContractToken(token),
      tokenExpiresAt: now.getTime() + CONTRACT_SIGNATURE_LINK_TTL_MS,
      sentAt: null,
      viewedAt: null,
      lastViewedAt: null,
      signedAt: null,
      signerName: null,
      signatureFile: null,
      pdfFile: null,
      copyTokenHash: null,
      copyTokenExpiresAt: null,
      deliveryMode: null,
      deliveryState: null,
      deliveryError: null,
      copyDeliveryMode: null,
      copyDeliveryState: null,
      copyDeliveryError: null,
      copySentAt: null,
      auditIpHash: null,
      auditUserAgent: null,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };
    await this.repo.createEnvelope(envelope);

    const link = `${input.origin.replace(/\/$/, "")}/contrato/assinar/${token}`;
    const message = contractLinkMessage({
      guardianName: recipient.name,
      studentName: ctx.student.name,
      schoolName: envelope.schoolName,
      link,
    });
    const delivery = await this.whatsapp.sendLink({
      userId: input.ownerId,
      student: ctx.student,
      guardianName: recipient.name,
      guardianPhone: recipient.phone,
      studentName: ctx.student.name,
      schoolName: envelope.schoolName,
      link,
      message,
    });
    const sent = delivery.state === "enviado";
    await this.repo.updateEnvelope(envelope.id, {
      status: sent ? "enviado" : "link_gerado",
      sentAt: sent ? new Date().toISOString() : null,
      deliveryMode: delivery.mode,
      deliveryState: delivery.state,
      deliveryError: delivery.error,
      updatedAt: new Date().toISOString(),
    });
    return {
      envelopeId: envelope.id,
      version,
      link,
      shareUrl: delivery.shareUrl,
      deliveryMode: delivery.mode,
      deliveryState: delivery.state,
      deliveryError: delivery.error,
      status: sent ? "enviado" : "link_gerado",
    };
  }

  async markSent(ownerId: string, envelopeId: string, copy = false) {
    const envelope = await this.repo.getEnvelope(envelopeId);
    if (!envelope || envelope.userId !== ownerId) {
      throw new AppError("Contrato não encontrado.", 404);
    }
    const now = new Date().toISOString();
    if (copy) {
      if (envelope.status !== "assinado") {
        throw new AppError("A cópia só pode ser reenviada após a assinatura.", 409);
      }
      await this.repo.updateEnvelope(envelopeId, {
        copyDeliveryMode: "manual_whatsapp",
        copyDeliveryState: "enviado",
        copySentAt: now,
        updatedAt: now,
      });
    } else {
      if (envelope.status === "assinado") {
        throw new AppError("Este contrato já foi assinado.", 409);
      }
      await this.repo.updateEnvelope(envelopeId, {
        status: envelope.viewedAt ? "visualizado" : "enviado",
        sentAt: envelope.sentAt ?? now,
        deliveryMode: "manual_whatsapp",
        deliveryState: "enviado",
        updatedAt: now,
      });
    }
    return { ok: true };
  }

  async revoke(ownerId: string, envelopeId: string) {
    const envelope = await this.repo.getEnvelope(envelopeId);
    if (!envelope || envelope.userId !== ownerId) {
      throw new AppError("Contrato não encontrado.", 404);
    }
    if (envelope.status === "assinado") {
      throw new AppError("Contrato assinado não pode ser revogado.", 409);
    }
    await this.repo.updateEnvelope(envelopeId, {
      status: "revogado",
      updatedAt: new Date().toISOString(),
    });
    return { ok: true };
  }

  private async publicEnvelope(token: string, ip: string, action: string) {
    if (!token || token.length < 32 || token.length > 128) {
      throw new AppError("Link inválido ou expirado.", 404);
    }
    const allowed = await this.repo.checkRateLimit({
      key: `contract:${action}:${ip}:${hashContractToken(token)}`,
      limit: action === "sign" ? 10 : 60,
      windowMs: 15 * 60 * 1000,
      now: Date.now(),
    });
    if (!allowed) {
      throw new AppError("Muitas tentativas. Aguarde alguns minutos.", 429);
    }
    const envelope = await this.repo.findByTokenHash(hashContractToken(token));
    if (!envelope) throw new AppError("Link inválido ou expirado.", 404);
    return envelope;
  }

  async getPublic(token: string, ip: string) {
    const envelope = await this.publicEnvelope(token, ip, "view");
    const status = effectiveStatus(envelope);
    if (status === "revogado" || status === "substituido" || status === "expirado") {
      throw new AppError(
        "Este link não está mais válido. Peça um novo link à escola.",
        410
      );
    }
    const now = new Date().toISOString();
    if (status !== "assinado") {
      await this.repo.updateEnvelope(envelope.id, {
        status: "visualizado",
        viewedAt: envelope.viewedAt ?? now,
        lastViewedAt: now,
        updatedAt: now,
      });
    }
    const disagreeMessage = `Olá! Recebi o contrato de ${envelope.studentName}, mas não concordo com alguma parte e quero conversar antes de assinar.`;
    return {
      studentName: envelope.studentName,
      guardianName: envelope.guardianName,
      roleLabel: CONTRACT_GUARDIAN_LABELS[envelope.role],
      schoolName: envelope.schoolName,
      version: envelope.version,
      contractHash: envelope.contractHash,
      snapshot: envelope.snapshot,
      summary: envelope.summary,
      status: status === "assinado" ? "assinado" : "visualizado",
      signedAt: envelope.signedAt,
      signerName: envelope.signerName,
      disagreeWhatsAppUrl: envelope.schoolPhone
        ? whatsAppShareUrl(envelope.schoolPhone, disagreeMessage)
        : null,
    };
  }

  async sign(input: {
    token: string;
    ip: string;
    userAgent: string;
    origin: string;
    payload: {
      accepted?: unknown;
      readToEnd?: unknown;
      signerName?: unknown;
      signaturePng?: unknown;
    };
  }) {
    const envelope = await this.publicEnvelope(input.token, input.ip, "sign");
    const status = effectiveStatus(envelope);
    if (status === "assinado") {
      throw new AppError("Este contrato já foi assinado.", 409);
    }
    if (status === "revogado" || status === "substituido" || status === "expirado") {
      throw new AppError("Este link não está mais válido. Peça um novo link à escola.", 410);
    }
    if (input.payload.accepted !== true || input.payload.readToEnd !== true) {
      throw new AppError("Role o contrato até o final e marque “Li e concordo”.", 400);
    }
    const signerName = validateSignerName(input.payload.signerName);
    const signature = parseSignaturePng(input.payload.signaturePng);
    const signatureFile = await this.repo.storeFile({
      userId: envelope.userId,
      studentId: envelope.studentId,
      envelopeId: envelope.id,
      kind: "signature",
      buffer: signature.buffer,
      contentType: "image/png",
    });
    const signedAt = new Date().toISOString();
    const signed = await this.repo.signEnvelope(
      envelope.id,
      {
        status: "assinado",
        signedAt,
        signerName,
        signatureFile,
        auditIpHash: sha256Hex(input.ip),
        auditUserAgent: input.userAgent.slice(0, 300),
        updatedAt: signedAt,
      },
      Date.now()
    );
    if (!signed) throw new AppError("Este contrato já foi assinado.", 409);

    const pdf = buildSignedContractPdf({
      document: signed.snapshot,
      summary: signed.summary,
      signerName,
      signedAt,
      version: signed.version,
      contractHash: signed.contractHash,
      signaturePng: signature.buffer,
    });
    const pdfFile = await this.repo.storeFile({
      userId: signed.userId,
      studentId: signed.studentId,
      envelopeId: signed.id,
      kind: "pdf",
      buffer: pdf,
      contentType: "application/pdf",
    });
    const copyToken = generateContractToken();
    const copyLink = `${input.origin.replace(/\/$/, "")}/api/contract-signatures/copy/${copyToken}`;
    await this.repo.updateEnvelope(signed.id, {
      pdfFile,
      copyTokenHash: hashContractToken(copyToken),
      copyTokenExpiresAt: Date.now() + CONTRACT_COPY_LINK_TTL_MS,
      updatedAt: new Date().toISOString(),
    });

    const ctx = await this.repo.loadContext(signed.studentId);
    const message = signedCopyMessage({
      guardianName: signed.guardianName,
      studentName: signed.studentName,
      schoolName: signed.schoolName,
      summary: signed.summary,
      copyLink,
    });
    let delivery: ContractWhatsAppDelivery = {
      mode: "manual_whatsapp",
      state: "preparado",
      error: null,
      shareUrl: whatsAppShareUrl(signed.guardianPhone, message),
    };
    if (ctx) {
      delivery = await this.whatsapp.sendCopy({
        userId: signed.userId,
        student: ctx.student,
        guardianName: signed.guardianName,
        guardianPhone: signed.guardianPhone,
        studentName: signed.studentName,
        schoolName: signed.schoolName,
        summary: signed.summary,
        copyLink,
        message,
        pdf,
        filename: `contrato-${signed.studentName.toLowerCase().replace(/[^a-z0-9]+/gi, "-")}.pdf`,
      });
    }
    await this.repo.updateEnvelope(signed.id, {
      copyDeliveryMode: delivery.mode,
      copyDeliveryState: delivery.state,
      copyDeliveryError: delivery.error,
      copySentAt: delivery.state === "enviado" ? new Date().toISOString() : null,
      updatedAt: new Date().toISOString(),
    });

    return {
      ok: true,
      signedAt,
      signedAtLabel: formatDateTimeBR(signedAt),
      signerName,
      summary: signed.summary,
      copyLink,
      copyDeliveryMode: delivery.mode,
      copyDeliveryState: delivery.state,
      copyShareUrl: delivery.shareUrl,
    };
  }

  private async pdfForEnvelope(envelope: ContractSignatureEnvelope): Promise<Buffer> {
    if (envelope.pdfFile) {
      try {
        return await this.repo.readFile(envelope.pdfFile);
      } catch {
        // Regenera abaixo a partir do snapshot imutável + assinatura.
      }
    }
    if (!envelope.signatureFile || !envelope.signedAt || !envelope.signerName) {
      throw new AppError("PDF ainda não disponível.", 404);
    }
    const signature = await this.repo.readFile(envelope.signatureFile);
    const pdf = buildSignedContractPdf({
      document: envelope.snapshot,
      summary: envelope.summary,
      signerName: envelope.signerName,
      signedAt: envelope.signedAt,
      version: envelope.version,
      contractHash: envelope.contractHash,
      signaturePng: signature,
    });
    const pdfFile = await this.repo.storeFile({
      userId: envelope.userId,
      studentId: envelope.studentId,
      envelopeId: envelope.id,
      kind: "pdf",
      buffer: pdf,
      contentType: "application/pdf",
    });
    await this.repo.updateEnvelope(envelope.id, {
      pdfFile,
      updatedAt: new Date().toISOString(),
    });
    return pdf;
  }

  async downloadPdf(ownerId: string, envelopeId: string) {
    const envelope = await this.repo.getEnvelope(envelopeId);
    if (!envelope || envelope.userId !== ownerId || envelope.status !== "assinado") {
      throw new AppError("PDF não encontrado.", 404);
    }
    return {
      pdf: await this.pdfForEnvelope(envelope),
      filename: `contrato-assinado-${envelope.studentName.toLowerCase().replace(/[^a-z0-9]+/gi, "-")}-v${envelope.version}.pdf`,
    };
  }

  async downloadCopy(token: string, ip: string) {
    if (!token || token.length < 32 || token.length > 128) {
      throw new AppError("Link inválido ou expirado.", 404);
    }
    const allowed = await this.repo.checkRateLimit({
      key: `contract:copy:${ip}:${hashContractToken(token)}`,
      limit: 30,
      windowMs: 15 * 60 * 1000,
      now: Date.now(),
    });
    if (!allowed) throw new AppError("Muitas tentativas. Aguarde alguns minutos.", 429);
    const envelope = await this.repo.findByCopyTokenHash(hashContractToken(token));
    if (
      !envelope ||
      envelope.status !== "assinado" ||
      !envelope.copyTokenExpiresAt ||
      envelope.copyTokenExpiresAt <= Date.now()
    ) {
      throw new AppError("Link inválido ou expirado.", 404);
    }
    return {
      pdf: await this.pdfForEnvelope(envelope),
      filename: `contrato-assinado-${envelope.studentName.toLowerCase().replace(/[^a-z0-9]+/gi, "-")}-v${envelope.version}.pdf`,
    };
  }

  async resendCopy(ownerId: string, envelopeId: string, origin: string) {
    const envelope = await this.repo.getEnvelope(envelopeId);
    if (!envelope || envelope.userId !== ownerId) {
      throw new AppError("Contrato não encontrado.", 404);
    }
    if (envelope.status !== "assinado") {
      throw new AppError("A cópia só pode ser reenviada após a assinatura.", 409);
    }
    const ctx = await this.contextForOwner(ownerId, envelope.studentId);
    const pdf = await this.pdfForEnvelope(envelope);
    const copyToken = generateContractToken();
    const copyLink = `${origin.replace(/\/$/, "")}/api/contract-signatures/copy/${copyToken}`;
    await this.repo.updateEnvelope(envelope.id, {
      copyTokenHash: hashContractToken(copyToken),
      copyTokenExpiresAt: Date.now() + CONTRACT_COPY_LINK_TTL_MS,
      updatedAt: new Date().toISOString(),
    });
    const message = signedCopyMessage({
      guardianName: envelope.guardianName,
      studentName: envelope.studentName,
      schoolName: envelope.schoolName,
      summary: envelope.summary,
      copyLink,
    });
    const delivery = await this.whatsapp.sendCopy({
      userId: ownerId,
      student: ctx.student,
      guardianName: envelope.guardianName,
      guardianPhone: envelope.guardianPhone,
      studentName: envelope.studentName,
      schoolName: envelope.schoolName,
      summary: envelope.summary,
      copyLink,
      message,
      pdf,
      filename: `contrato-${envelope.studentName.toLowerCase().replace(/[^a-z0-9]+/gi, "-")}.pdf`,
    });
    await this.repo.updateEnvelope(envelope.id, {
      copyDeliveryMode: delivery.mode,
      copyDeliveryState: delivery.state,
      copyDeliveryError: delivery.error,
      copySentAt:
        delivery.state === "enviado" ? new Date().toISOString() : envelope.copySentAt,
      updatedAt: new Date().toISOString(),
    });
    return {
      envelopeId: envelope.id,
      copyLink,
      shareUrl: delivery.shareUrl,
      deliveryMode: delivery.mode,
      deliveryState: delivery.state,
      deliveryError: delivery.error,
    };
  }
}
