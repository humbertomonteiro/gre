/**
 * Template de mensagem aprovado (Meta WhatsApp Cloud API). Fora da
 * janela de atendimento de 24h, a Meta só entrega mensagens iniciadas
 * pela empresa via template; os parâmetros preenchem as variáveis
 * posicionais {{1}}, {{2}}, ... do corpo do template.
 */
export interface WhatsAppTemplateMessage {
  name: string;
  /** Código de idioma do template na Meta. Padrão: "pt_BR". */
  languageCode?: string;
  parameters: string[];
}

export interface WhatsAppMessage {
  /** Telefone de destino normalizado (código do país + DDD + número, só dígitos). */
  to: string;
  /** Texto legível da mensagem (usado pelo provedor de console e em logs de depuração). */
  body: string;
  /** Quando presente, provedores de template (Meta) enviam o template em vez do texto livre. */
  template?: WhatsAppTemplateMessage;
}

export interface WhatsAppSendResult {
  success: boolean;
  error?: string;
  /** Id da mensagem no provedor, quando ele informa. */
  messageId?: string;
}

export interface WhatsAppDocumentMessage {
  to: string;
  filename: string;
  caption: string;
  /** Bytes do PDF; o provedor oficial faz upload de mídia, sem link público. */
  pdf: Buffer;
}

export interface WhatsAppProvider {
  sendMessage(message: WhatsAppMessage): Promise<WhatsAppSendResult>;
  sendDocument?(message: WhatsAppDocumentMessage): Promise<WhatsAppSendResult>;
}
