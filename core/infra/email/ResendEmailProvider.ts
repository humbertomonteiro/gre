import {
  EmailMessage,
  EmailProvider,
  EmailSendResult,
} from "../../application/providers/EmailProvider";

const RESEND_API_URL = "https://api.resend.com/emails";
const DEFAULT_TIMEOUT_MS = 10_000;

export interface ResendEmailProviderConfig {
  apiKey: string;
  /** Remetente no formato "Nome <email@dominio>". */
  from: string;
  timeoutMs?: number;
  /** Injetável para testes; por padrão usa o fetch global. */
  fetchFn?: typeof fetch;
}

/**
 * Provedor real de e-mail via Resend (https://resend.com), usando a
 * API HTTP com fetch nativo — sem dependências novas. Só deve ser
 * instanciado no servidor (a chave nunca vai ao cliente).
 */
export class ResendEmailProvider implements EmailProvider {
  private readonly apiKey: string;
  private readonly from: string;
  private readonly timeoutMs: number;
  private readonly fetchFn: typeof fetch;

  constructor(config: ResendEmailProviderConfig) {
    if (!config.apiKey?.trim()) {
      throw new Error("ResendEmailProvider: apiKey é obrigatória");
    }
    if (!config.from?.trim()) {
      throw new Error("ResendEmailProvider: from é obrigatório");
    }
    this.apiKey = config.apiKey;
    this.from = config.from;
    this.timeoutMs = config.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.fetchFn = config.fetchFn ?? fetch;
  }

  async sendEmail(message: EmailMessage): Promise<EmailSendResult> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await this.fetchFn(RESEND_API_URL, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: this.from,
          to: [message.to],
          subject: message.subject,
          html: message.html,
          text: message.text,
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        // Não inclui a chave nem o corpo completo da resposta no erro.
        const detail = await response
          .text()
          .then((t) => t.slice(0, 200))
          .catch(() => "");
        return {
          success: false,
          error: `Resend respondeu ${response.status}${detail ? `: ${detail}` : ""}`,
        };
      }

      const data = (await response.json().catch(() => null)) as {
        id?: string;
      } | null;
      return { success: true, id: data?.id };
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") {
        return {
          success: false,
          error: `Tempo esgotado ao enviar e-mail (${this.timeoutMs}ms)`,
        };
      }
      return {
        success: false,
        error:
          error instanceof Error
            ? error.message
            : "Erro desconhecido ao enviar e-mail",
      };
    } finally {
      clearTimeout(timeout);
    }
  }
}
