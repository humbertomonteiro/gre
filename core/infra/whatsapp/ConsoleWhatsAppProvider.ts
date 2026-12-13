import {
  WhatsAppMessage,
  WhatsAppProvider,
  WhatsAppSendResult,
} from "../../application/providers/WhatsAppProvider";

/**
 * Provedor de desenvolvimento/depuração: apenas loga a mensagem no
 * console, sem envio real. É o padrão enquanto WHATSAPP_PROVIDER não
 * é "meta" (ver makeWhatsAppChannelResolver).
 */
export class ConsoleWhatsAppProvider implements WhatsAppProvider {
  async sendMessage(message: WhatsAppMessage): Promise<WhatsAppSendResult> {
    // Logs de servidor não devem carregar dados pessoais: o destino vai
    // mascarado e o corpo da mensagem (nome do responsável/aluno,
    // valores) só aparece com WHATSAPP_DEBUG_LOG=1 (uso local).
    const maskedTo = message.to.replace(/\d(?=\d{4})/g, "*");
    const templateInfo = message.template
      ? ` (template ${message.template.name})`
      : "";
    if (process.env.WHATSAPP_DEBUG_LOG === "1") {
      console.log(
        `[WhatsApp:console] para ${maskedTo}${templateInfo}:\n${message.body}`
      );
    } else {
      console.log(
        `[WhatsApp:console] lembrete para ${maskedTo} (${message.body.length} caracteres)${templateInfo}`
      );
    }
    return { success: true };
  }
}
