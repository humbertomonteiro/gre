import {
  EmailMessage,
  EmailProvider,
  EmailSendResult,
} from "../../application/providers/EmailProvider";

/** Mascara o destinatário mantendo só a primeira letra e o domínio. */
export function maskEmail(email: string): string {
  const [local, domain] = email.split("@");
  if (!local || !domain) return "***";
  return `${local.charAt(0)}***@${domain}`;
}

/**
 * Implementação padrão enquanto nenhum provedor real de e-mail é
 * configurado: apenas loga a mensagem no console. Trocar por um
 * provedor real é um novo arquivo aqui + um `case` novo em
 * `makeEmailProvider`, sem tocar nos use-cases.
 */
export class ConsoleEmailProvider implements EmailProvider {
  async sendEmail(message: EmailMessage): Promise<EmailSendResult> {
    // Logs de servidor não devem carregar dados pessoais: o destino vai
    // mascarado e o conteúdo (assunto/corpo) só aparece com
    // EMAIL_DEBUG_LOG=1 (uso local).
    const maskedTo = maskEmail(message.to);
    if (process.env.EMAIL_DEBUG_LOG === "1") {
      console.log(
        `[Email:console] para ${maskedTo}\nAssunto: ${message.subject}\n${message.text}`
      );
    } else {
      console.log(
        `[Email:console] e-mail para ${maskedTo} (${message.text.length} caracteres)`
      );
    }
    return { success: true };
  }
}
