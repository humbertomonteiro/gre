import {
  resolveWhatsAppConfig,
  WhatsAppChannelResolution,
  WhatsAppChannelResolver,
  WhatsAppSettingsRepository,
} from "../../../application/whatsapp/whatsappSettings";
import { ConsoleWhatsAppProvider } from "../../../infra/whatsapp/ConsoleWhatsAppProvider";
import { MetaWhatsAppProvider } from "../../../infra/whatsapp/MetaWhatsAppProvider";
import { AdminWhatsAppSettingsRepository } from "../../../infra/firebase-admin/repositories/AdminWhatsAppSettingsRepository";

/**
 * Resolve o canal de WhatsApp por dono: lê `whatsappSettings/{userId}`
 * (com cache por execução do cron) e combina com as variáveis de
 * ambiente do servidor. Sem documento, vale o ambiente — modo
 * single-tenant atual. Se a leitura das configurações falhar, o dono
 * é pulado (fail-closed): melhor não enviar do que enviar com a
 * configuração errada.
 */
export function makeWhatsAppChannelResolver(
  settingsRepo: WhatsAppSettingsRepository = new AdminWhatsAppSettingsRepository()
): WhatsAppChannelResolver {
  const cache = new Map<string, Promise<WhatsAppChannelResolution>>();

  return {
    resolveForOwner(userId: string) {
      let cached = cache.get(userId);
      if (!cached) {
        cached = resolve(settingsRepo, userId);
        cache.set(userId, cached);
      }
      return cached;
    },
  };
}

async function resolve(
  settingsRepo: WhatsAppSettingsRepository,
  userId: string
): Promise<WhatsAppChannelResolution> {
  let settings;
  try {
    settings = await settingsRepo.findByUserId(userId);
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    console.error(
      `[WhatsApp] falha ao ler whatsappSettings de userId=${userId}: ${msg}`
    );
    return { ok: false, reason: "falha-ao-ler-configuracoes" };
  }

  const config = resolveWhatsAppConfig(settings, {
    WHATSAPP_PROVIDER: process.env.WHATSAPP_PROVIDER,
    WHATSAPP_ACCESS_TOKEN: process.env.WHATSAPP_ACCESS_TOKEN,
    WHATSAPP_PHONE_NUMBER_ID: process.env.WHATSAPP_PHONE_NUMBER_ID,
    WHATSAPP_WABA_ID: process.env.WHATSAPP_WABA_ID,
    WHATSAPP_API_VERSION: process.env.WHATSAPP_API_VERSION,
    WHATSAPP_API_BASE_URL: process.env.WHATSAPP_API_BASE_URL,
  });

  switch (config.status) {
    case "disabled":
      return { ok: false, reason: "whatsapp-desativado" };
    case "misconfigured":
      console.error(
        `[WhatsApp] configuração incompleta para userId=${userId}: ${config.reason}`
      );
      return { ok: false, reason: "whatsapp-nao-configurado" };
    case "console":
      return {
        ok: true,
        channel: {
          provider: new ConsoleWhatsAppProvider(),
          templateNames: config.templateNames,
        },
      };
    case "meta":
      return {
        ok: true,
        channel: {
          provider: new MetaWhatsAppProvider({
            phoneNumberId: config.phoneNumberId,
            accessToken: config.accessToken,
            apiVersion: config.apiVersion,
            baseUrl: config.baseUrl,
          }),
          templateNames: config.templateNames,
        },
      };
  }
}
