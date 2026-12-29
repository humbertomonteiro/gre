import {
  ContractSignatureService,
  ContractWhatsAppDelivery,
  ContractWhatsAppSender,
} from "@/core/application/contractSignature/contractSignatureService";
import { whatsAppShareUrl } from "@/core/application/contractSignature/contractSignature";
import { resolveWhatsAppConfig } from "@/core/application/whatsapp/whatsappSettings";
import { normalizeBrazilianPhone } from "@/core/application/whatsapp/normalizePhone";
import { AdminContractSignatureRepository } from "@/core/infra/firebase-admin/repositories/AdminContractSignatureRepository";
import { AdminWhatsAppSettingsRepository } from "@/core/infra/firebase-admin/repositories/AdminWhatsAppSettingsRepository";
import { MetaWhatsAppProvider } from "@/core/infra/whatsapp/MetaWhatsAppProvider";
import type { StudentProps } from "@/core/types/entities/studentTypes";

/**
 * WhatsApp do contrato:
 * - API oficial ativa + consentimento do responsável principal:
 *   envia pelo servidor (template opcional para o link; documento
 *   PDF para a cópia).
 * - API inativa/console/desativada ou outro responsável: prepara
 *   link wa.me para a escola enviar do próprio WhatsApp. Nunca
 *   registra como enviado antes da escola abrir/compartilhar.
 */
class ContractWhatsAppSenderImpl implements ContractWhatsAppSender {
  private readonly settingsRepo = new AdminWhatsAppSettingsRepository();

  private async metaProvider(userId: string, student: StudentProps, phone: string) {
    const primaryPhone = normalizeBrazilianPhone(student.phone);
    const consented =
      student.guardianWhatsappConsent?.granted === true &&
      primaryPhone !== null &&
      primaryPhone === phone;
    if (!consented) return null;
    let settings = null;
    try {
      settings = await this.settingsRepo.findByUserId(userId);
    } catch {
      return null;
    }
    const config = resolveWhatsAppConfig(settings, {
      WHATSAPP_PROVIDER: process.env.WHATSAPP_PROVIDER,
      WHATSAPP_ACCESS_TOKEN: process.env.WHATSAPP_ACCESS_TOKEN,
      WHATSAPP_PHONE_NUMBER_ID: process.env.WHATSAPP_PHONE_NUMBER_ID,
      WHATSAPP_WABA_ID: process.env.WHATSAPP_WABA_ID,
      WHATSAPP_API_VERSION: process.env.WHATSAPP_API_VERSION,
      WHATSAPP_API_BASE_URL: process.env.WHATSAPP_API_BASE_URL,
    });
    if (config.status !== "meta") return null;
    return new MetaWhatsAppProvider({
      phoneNumberId: config.phoneNumberId,
      accessToken: config.accessToken,
      apiVersion: config.apiVersion,
      baseUrl: config.baseUrl,
    });
  }

  private manual(phone: string, message: string, error: string | null = null): ContractWhatsAppDelivery {
    return {
      mode: "manual_whatsapp",
      state: "preparado",
      error,
      shareUrl: whatsAppShareUrl(phone, message),
    };
  }

  async sendLink(input: Parameters<ContractWhatsAppSender["sendLink"]>[0]) {
    const provider = await this.metaProvider(
      input.userId,
      input.student,
      input.guardianPhone
    );
    if (!provider) return this.manual(input.guardianPhone, input.message);
    const templateName = process.env.CONTRACT_SIGNATURE_WHATSAPP_TEMPLATE?.trim();
    const result = await provider.sendMessage({
      to: input.guardianPhone,
      body: input.message,
      template: templateName
        ? {
            name: templateName,
            parameters: [input.guardianName, input.studentName, input.link],
          }
        : undefined,
    });
    if (result.success) {
      return {
        mode: "meta" as const,
        state: "enviado" as const,
        error: null,
        shareUrl: null,
      };
    }
    return this.manual(input.guardianPhone, input.message, result.error ?? null);
  }

  async sendCopy(input: Parameters<ContractWhatsAppSender["sendCopy"]>[0]) {
    const provider = await this.metaProvider(
      input.userId,
      input.student,
      input.guardianPhone
    );
    if (!provider) return this.manual(input.guardianPhone, input.message);
    const result = await provider.sendDocument({
      to: input.guardianPhone,
      filename: input.filename,
      caption: input.message,
      pdf: input.pdf,
    });
    if (result.success) {
      return {
        mode: "meta" as const,
        state: "enviado" as const,
        error: null,
        shareUrl: null,
      };
    }
    const templateName = process.env.CONTRACT_COPY_WHATSAPP_TEMPLATE?.trim();
    if (templateName) {
      const templateResult = await provider.sendMessage({
        to: input.guardianPhone,
        body: input.message,
        template: {
          name: templateName,
          parameters: [
            input.guardianName,
            input.studentName,
            input.copyLink,
          ],
        },
      });
      if (templateResult.success) {
        return {
          mode: "meta" as const,
          state: "enviado" as const,
          error: null,
          shareUrl: null,
        };
      }
    }
    return this.manual(input.guardianPhone, input.message, result.error ?? null);
  }
}

export function makeContractSignatureService(): ContractSignatureService {
  return new ContractSignatureService(
    new AdminContractSignatureRepository(),
    new ContractWhatsAppSenderImpl()
  );
}
