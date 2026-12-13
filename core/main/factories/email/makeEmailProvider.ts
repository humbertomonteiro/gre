import { EmailProvider } from "../../../application/providers/EmailProvider";
import { ConsoleEmailProvider } from "../../../infra/email/ConsoleEmailProvider";
import { ResendEmailProvider } from "../../../infra/email/ResendEmailProvider";

/**
 * Escolhe o provedor de e-mail por variável de ambiente:
 * - EMAIL_PROVIDER=resend → envio real via Resend (exige
 *   RESEND_API_KEY e EMAIL_FROM);
 * - qualquer outro valor (ou vazio) → provedor de console, sem envio
 *   real. Se "resend" for pedido sem as variáveis, cai para o console
 *   com aviso no log — nunca envia de verdade sem configuração
 *   completa, e o cron não quebra por isso.
 */
export function makeEmailProvider(): EmailProvider {
  if (process.env.EMAIL_PROVIDER === "resend") {
    const apiKey = process.env.RESEND_API_KEY;
    const from = process.env.EMAIL_FROM;
    if (apiKey && from) {
      return new ResendEmailProvider({ apiKey, from });
    }
    console.warn(
      "[Email] EMAIL_PROVIDER=resend sem RESEND_API_KEY/EMAIL_FROM; usando provedor de console (sem envio real)."
    );
  }
  return new ConsoleEmailProvider();
}
