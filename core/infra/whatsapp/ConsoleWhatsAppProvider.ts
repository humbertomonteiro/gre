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
    console.log(`[WhatsApp:console] para ${message.to}:\n${message.body}`);
    return { success: true };
  }
}
