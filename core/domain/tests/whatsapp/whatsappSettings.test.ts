import {
  resolveWhatsAppConfig,
  WhatsAppSettings,
} from "../../../application/whatsapp/whatsappSettings";
import { DEFAULT_REMINDER_TEMPLATE_NAMES } from "../../../application/whatsapp/paymentReminderTemplates";

const metaEnv = {
  WHATSAPP_PROVIDER: "meta",
  WHATSAPP_ACCESS_TOKEN: "token-env",
  WHATSAPP_PHONE_NUMBER_ID: "111-env",
  WHATSAPP_WABA_ID: "waba-env",
};

describe("resolveWhatsAppConfig", () => {
  it("sem documento e sem provedor meta, usa console com templates padrão", () => {
    const config = resolveWhatsAppConfig(null, {});

    expect(config).toEqual({
      status: "console",
      templateNames: DEFAULT_REMINDER_TEMPLATE_NAMES,
    });
  });

  it("sem documento, usa as variáveis de ambiente (single-tenant)", () => {
    const config = resolveWhatsAppConfig(null, metaEnv);

    expect(config).toMatchObject({
      status: "meta",
      phoneNumberId: "111-env",
      accessToken: "token-env",
      wabaId: "waba-env",
      apiVersion: "v21.0",
    });
  });

  it("documento do dono tem prioridade sobre o ambiente", () => {
    const settings: WhatsAppSettings = {
      userId: "user-1",
      phoneNumberId: "222-dono",
      wabaId: "waba-dono",
      enabled: true,
    };

    const config = resolveWhatsAppConfig(settings, metaEnv);

    expect(config).toMatchObject({
      status: "meta",
      phoneNumberId: "222-dono",
      wabaId: "waba-dono",
      accessToken: "token-env", // token sempre do servidor nesta etapa
    });
  });

  it("nomes de template do dono sobrescrevem os padrões", () => {
    const settings: WhatsAppSettings = {
      userId: "user-1",
      enabled: true,
      templateNames: { overdue: "cobranca_atraso_v2" },
    };

    const config = resolveWhatsAppConfig(settings, {});

    expect(config).toMatchObject({
      status: "console",
      templateNames: {
        upcoming: "lembrete_vencimento_2dias",
        dueToday: "lembrete_vencimento_hoje",
        overdue: "cobranca_atraso_v2",
      },
    });
  });

  it("enabled: false desliga o canal do dono", () => {
    const settings: WhatsAppSettings = { userId: "user-1", enabled: false };

    expect(resolveWhatsAppConfig(settings, metaEnv)).toEqual({
      status: "disabled",
    });
  });

  it("meta sem phoneNumberId é configuração incompleta", () => {
    const config = resolveWhatsAppConfig(null, {
      WHATSAPP_PROVIDER: "meta",
      WHATSAPP_ACCESS_TOKEN: "token-env",
    });

    expect(config.status).toBe("misconfigured");
  });

  it("meta sem token é configuração incompleta", () => {
    const config = resolveWhatsAppConfig(null, {
      WHATSAPP_PROVIDER: "meta",
      WHATSAPP_PHONE_NUMBER_ID: "111-env",
    });

    expect(config.status).toBe("misconfigured");
  });

  it("respeita WHATSAPP_API_VERSION e WHATSAPP_API_BASE_URL", () => {
    const config = resolveWhatsAppConfig(null, {
      ...metaEnv,
      WHATSAPP_API_VERSION: "v22.0",
      WHATSAPP_API_BASE_URL: "http://127.0.0.1:9999",
    });

    expect(config).toMatchObject({
      status: "meta",
      apiVersion: "v22.0",
      baseUrl: "http://127.0.0.1:9999",
    });
  });
});
