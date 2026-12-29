import {
  WhatsAppDocumentMessage,
  WhatsAppMessage,
  WhatsAppProvider,
  WhatsAppSendResult,
} from "../../application/providers/WhatsAppProvider";

export interface MetaWhatsAppProviderConfig {
  /** Id do número de telefone na Meta (Phone Number ID). */
  phoneNumberId: string;
  /** Token de acesso (usuário do sistema). Nunca é logado nem devolvido em erros. */
  accessToken: string;
  /** Versão da Graph API. Padrão: "v21.0". */
  apiVersion?: string;
  /** Base da Graph API. Sobrescritível para testes (servidor falso local). */
  baseUrl?: string;
  /** Timeout da chamada em ms. Padrão: 10000. */
  timeoutMs?: number;
  /** fetch injetável para testes. Padrão: fetch global. */
  fetchFn?: typeof fetch;
}

interface MetaErrorBody {
  error?: {
    message?: string;
    code?: number;
    error_subcode?: number;
  };
}

interface MetaSuccessBody {
  messages?: Array<{ id?: string }>;
}

function maskPhone(phone: string): string {
  return phone.replace(/\d(?=\d{4})/g, "*");
}

/**
 * Provedor real de WhatsApp via Meta Cloud API (Graph API).
 *
 * Envia template messages aprovadas (`POST /{phone-number-id}/messages`).
 * Sem template na mensagem, envia texto livre — válido apenas dentro
 * da janela de atendimento de 24h aberta pelo cliente.
 *
 * Segurança: o token vai só no header Authorization; erros retornados
 * e logs nunca incluem o token nem o telefone completo (destino
 * sempre mascarado, mesmo padrão do provedor de console).
 */
export class MetaWhatsAppProvider implements WhatsAppProvider {
  private readonly phoneNumberId: string;
  private readonly accessToken: string;
  private readonly apiVersion: string;
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly fetchFn: typeof fetch;

  constructor(config: MetaWhatsAppProviderConfig) {
    this.phoneNumberId = config.phoneNumberId;
    this.accessToken = config.accessToken;
    this.apiVersion = config.apiVersion ?? "v21.0";
    this.baseUrl = (config.baseUrl ?? "https://graph.facebook.com").replace(
      /\/$/,
      ""
    );
    this.timeoutMs = config.timeoutMs ?? 10_000;
    this.fetchFn = config.fetchFn ?? fetch;
  }

  async sendMessage(message: WhatsAppMessage): Promise<WhatsAppSendResult> {
    const to = message.to.replace(/\D/g, "");
    const url = `${this.baseUrl}/${this.apiVersion}/${this.phoneNumberId}/messages`;

    const payload = message.template
      ? {
          messaging_product: "whatsapp",
          recipient_type: "individual",
          to,
          type: "template",
          template: {
            name: message.template.name,
            language: { code: message.template.languageCode ?? "pt_BR" },
            components: [
              {
                type: "body",
                parameters: message.template.parameters.map((text) => ({
                  type: "text",
                  text,
                })),
              },
            ],
          },
        }
      : {
          messaging_product: "whatsapp",
          recipient_type: "individual",
          to,
          type: "text",
          text: { body: message.body },
        };

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    let response: Response;
    try {
      response = await this.fetchFn(url, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
    } catch (error) {
      const timedOut =
        error instanceof Error && error.name === "AbortError";
      console.error(
        `[WhatsApp:meta] falha de rede para ${maskPhone(to)}: ${
          timedOut ? "timeout" : "erro de conexão"
        }`
      );
      return {
        success: false,
        error: timedOut
          ? "meta-api: timeout ao enviar mensagem"
          : "meta-api: falha de conexão ao enviar mensagem",
      };
    } finally {
      clearTimeout(timer);
    }

    if (!response.ok) {
      const detail = await this.readErrorDetail(response);
      console.error(
        `[WhatsApp:meta] envio recusado para ${maskPhone(to)} (HTTP ${response.status}): ${detail}`
      );
      return { success: false, error: `meta-api: ${detail}` };
    }

    const body = (await response
      .json()
      .catch(() => null)) as MetaSuccessBody | null;
    const messageId = body?.messages?.[0]?.id;
    console.log(
      `[WhatsApp:meta] lembrete enviado para ${maskPhone(to)}${
        message.template ? ` (template ${message.template.name})` : ""
      }`
    );
    return { success: true, messageId };
  }

  /**
   * Envia PDF como documento: primeiro upload de mídia na Meta,
   * depois mensagem `document` com o media id. Nenhum link público
   * do contrato é criado. Fora da janela de 24h a Meta pode recusar
   * mensagem livre; quem chama registra a falha e oferece o
   * compartilhamento manual, sem fingir envio.
   */
  async sendDocument(
    message: WhatsAppDocumentMessage
  ): Promise<WhatsAppSendResult> {
    const to = message.to.replace(/\D/g, "");
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const form = new FormData();
      form.set("messaging_product", "whatsapp");
      form.set(
        "file",
        new Blob([new Uint8Array(message.pdf)], { type: "application/pdf" }),
        message.filename
      );
      const upload = await this.fetchFn(
        `${this.baseUrl}/${this.apiVersion}/${this.phoneNumberId}/media`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${this.accessToken}` },
          body: form,
          signal: controller.signal,
        }
      );
      if (!upload.ok) {
        const detail = await this.readErrorDetail(upload);
        return { success: false, error: `meta-api: ${detail}` };
      }
      const uploaded = (await upload.json().catch(() => null)) as {
        id?: string;
      } | null;
      if (!uploaded?.id) {
        return { success: false, error: "meta-api: upload sem media id" };
      }
      const response = await this.fetchFn(
        `${this.baseUrl}/${this.apiVersion}/${this.phoneNumberId}/messages`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${this.accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            messaging_product: "whatsapp",
            recipient_type: "individual",
            to,
            type: "document",
            document: {
              id: uploaded.id,
              filename: message.filename,
              caption: message.caption.slice(0, 1024),
            },
          }),
          signal: controller.signal,
        }
      );
      if (!response.ok) {
        const detail = await this.readErrorDetail(response);
        console.error(
          `[WhatsApp:meta] documento recusado para ${maskPhone(to)} (HTTP ${response.status}): ${detail}`
        );
        return { success: false, error: `meta-api: ${detail}` };
      }
      const body = (await response
        .json()
        .catch(() => null)) as MetaSuccessBody | null;
      return { success: true, messageId: body?.messages?.[0]?.id };
    } catch (error) {
      const timedOut =
        error instanceof Error && error.name === "AbortError";
      return {
        success: false,
        error: timedOut
          ? "meta-api: timeout ao enviar documento"
          : "meta-api: falha de conexão ao enviar documento",
      };
    } finally {
      clearTimeout(timer);
    }
  }

  private async readErrorDetail(response: Response): Promise<string> {
    try {
      const body = (await response.json()) as MetaErrorBody;
      const err = body.error;
      if (err?.message) {
        const code = err.code !== undefined ? ` (${err.code})` : "";
        return `${err.message}${code}`;
      }
    } catch {
      // Corpo não-JSON: cai para o status HTTP abaixo.
    }
    return `HTTP ${response.status}`;
  }
}
