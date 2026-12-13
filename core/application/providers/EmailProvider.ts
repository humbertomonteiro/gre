export interface EmailMessage {
  to: string;
  subject: string;
  /** Corpo em HTML (versão principal exibida pelos clientes de e-mail). */
  html: string;
  /** Corpo em texto puro (alternativa para clientes sem HTML). */
  text: string;
}

export interface EmailSendResult {
  success: boolean;
  error?: string;
  /** Id da mensagem no provedor, quando disponível. */
  id?: string;
}

export interface EmailProvider {
  sendEmail(message: EmailMessage): Promise<EmailSendResult>;
}
