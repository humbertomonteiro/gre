import { WhatsAppProvider } from "../providers/WhatsAppProvider";
import {
  DEFAULT_REMINDER_TEMPLATE_NAMES,
  ReminderTemplateNames,
} from "./paymentReminderTemplates";

/**
 * Configuração de WhatsApp de um dono (coleção `whatsappSettings`,
 * um documento por userId, id do documento = userId).
 *
 * O token de acesso NÃO fica neste documento: nesta etapa
 * single-tenant ele vem da variável de ambiente do servidor
 * (`WHATSAPP_ACCESS_TOKEN`). Quando o GRE virar serviço
 * multiusuário, o token será obtido por dono via Embedded Signup da
 * Meta e guardado em armazenamento protegido acessível só ao
 * servidor — nunca em documento legível pelo cliente (as regras do
 * Firestore rejeitam campos de token nesta coleção).
 */
export interface WhatsAppSettings {
  userId: string;
  /** Id da conta WhatsApp Business (WABA) do dono, quando houver. */
  wabaId?: string;
  /** Id do número de telefone na Meta (Phone Number ID). */
  phoneNumberId?: string;
  /** Nomes dos templates aprovados na conta do dono (sobrescreve os padrões). */
  templateNames?: Partial<ReminderTemplateNames>;
  /** false desliga os lembretes de WhatsApp deste dono. */
  enabled: boolean;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface WhatsAppSettingsRepository {
  findByUserId(userId: string): Promise<WhatsAppSettings | null>;
}

/** Variáveis de ambiente relevantes (subconjunto de process.env). */
export interface WhatsAppEnv {
  WHATSAPP_PROVIDER?: string;
  WHATSAPP_ACCESS_TOKEN?: string;
  WHATSAPP_PHONE_NUMBER_ID?: string;
  WHATSAPP_WABA_ID?: string;
  WHATSAPP_API_VERSION?: string;
  WHATSAPP_API_BASE_URL?: string;
}

export type ResolvedWhatsAppConfig =
  | { status: "disabled" }
  | { status: "console"; templateNames: ReminderTemplateNames }
  | {
      status: "meta";
      phoneNumberId: string;
      accessToken: string;
      wabaId?: string;
      apiVersion: string;
      baseUrl?: string;
      templateNames: ReminderTemplateNames;
    }
  | { status: "misconfigured"; reason: string };

function mergeTemplateNames(
  overrides?: Partial<ReminderTemplateNames>
): ReminderTemplateNames {
  const merged = { ...DEFAULT_REMINDER_TEMPLATE_NAMES };
  if (!overrides) return merged;
  for (const key of ["upcoming", "dueToday", "overdue"] as const) {
    const value = overrides[key]?.trim();
    if (value) merged[key] = value;
  }
  return merged;
}

/**
 * Resolve a configuração efetiva de um dono: o documento
 * `whatsappSettings` dele tem prioridade; sem documento (ou sem um
 * campo), valem as variáveis de ambiente do servidor — é o modo
 * single-tenant atual. Função pura para ser testável sem Firestore.
 */
export function resolveWhatsAppConfig(
  settings: WhatsAppSettings | null,
  env: WhatsAppEnv
): ResolvedWhatsAppConfig {
  if (settings && settings.enabled === false) {
    return { status: "disabled" };
  }

  const templateNames = mergeTemplateNames(settings?.templateNames);
  const provider = env.WHATSAPP_PROVIDER?.trim().toLowerCase();

  if (provider !== "meta") {
    return { status: "console", templateNames };
  }

  const phoneNumberId =
    settings?.phoneNumberId?.trim() || env.WHATSAPP_PHONE_NUMBER_ID?.trim();
  const accessToken = env.WHATSAPP_ACCESS_TOKEN?.trim();

  if (!phoneNumberId) {
    return {
      status: "misconfigured",
      reason:
        "WHATSAPP_PROVIDER=meta sem phoneNumberId (whatsappSettings ou WHATSAPP_PHONE_NUMBER_ID)",
    };
  }
  if (!accessToken) {
    return {
      status: "misconfigured",
      reason: "WHATSAPP_PROVIDER=meta sem WHATSAPP_ACCESS_TOKEN",
    };
  }

  return {
    status: "meta",
    phoneNumberId,
    accessToken,
    wabaId: settings?.wabaId?.trim() || env.WHATSAPP_WABA_ID?.trim() || undefined,
    apiVersion: env.WHATSAPP_API_VERSION?.trim() || "v21.0",
    baseUrl: env.WHATSAPP_API_BASE_URL?.trim() || undefined,
    templateNames,
  };
}

/** Canal pronto para enviar lembretes em nome de um dono. */
export interface OwnerWhatsAppChannel {
  provider: WhatsAppProvider;
  templateNames: ReminderTemplateNames;
}

export type WhatsAppChannelResolution =
  | { ok: true; channel: OwnerWhatsAppChannel }
  | { ok: false; reason: string };

/**
 * Resolve o canal de WhatsApp de um dono (provedor + templates).
 * `ok: false` significa "não enviar para este dono agora" — o caso de
 * uso registra o motivo e não marca o lembrete como enviado.
 */
export interface WhatsAppChannelResolver {
  resolveForOwner(userId: string): Promise<WhatsAppChannelResolution>;
}
