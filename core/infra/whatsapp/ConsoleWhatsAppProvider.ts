import {
  WhatsAppMessage,
  WhatsAppProvider,
  WhatsAppSendResult,
} from "../../application/providers/WhatsAppProvider";

/**
 * Implementação padrão enquanto nenhum provedor real de WhatsApp é
 * configurado: apenas loga a mensagem no console. Trocar por um provedor
 * real (Z-API, Meta Cloud API, Twilio, etc.) é um novo arquivo aqui + um
 * `case` novo em `makeWhatsAppProvider`, sem tocar nos use-cases.
 */
export class ConsoleWhatsAppProvider implements WhatsAppProvider {
  async sendMessage(message: WhatsAppMessage): Promise<WhatsAppSendResult> {
    // Logs de servidor não devem carregar dados pessoais: o destino vai
    // mascarado e o corpo da mensagem (nome do responsável/aluno,
    // valores) só aparece com WHATSAPP_DEBUG_LOG=1 (uso local).
    const maskedTo = message.to.replace(/\d(?=\d{4})/g, "*");
    if (process.env.WHATSAPP_DEBUG_LOG === "1") {
      console.log(`[WhatsApp:console] para ${maskedTo}:\n${message.body}`);
    } else {
      console.log(
        `[WhatsApp:console] lembrete para ${maskedTo} (${message.body.length} caracteres)`
      );
    }
    return { success: true };
  }
}
