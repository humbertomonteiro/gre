export interface WhatsAppMessage {
  to: string;
  body: string;
}

export interface WhatsAppSendResult {
  success: boolean;
  error?: string;
}

export interface WhatsAppProvider {
  sendMessage(message: WhatsAppMessage): Promise<WhatsAppSendResult>;
}
