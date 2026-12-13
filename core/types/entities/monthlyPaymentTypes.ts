import { MonthlyPayment } from "../../domain/entities";

export type PaymentStatus = "pending" | "paid" | "overdue";
export type ReminderType = "upcoming" | "dueToday" | "overdue";
export type ReminderChannel = "whatsapp" | "email";

/** Registro de envios de um canal de lembrete, para evitar reenvio no mesmo dia. */
export interface ReminderChannelLog {
  /** Lembrete "2 dias antes do vencimento" — enviado uma única vez */
  upcomingSentAt?: Date;
  /** Lembrete "vence hoje" — enviado uma única vez */
  dueTodaySentAt?: Date;
  /** Data ("YYYY-MM-DD") do último lembrete diário de atraso enviado */
  lastOverdueReminderDate?: string;
}

/**
 * Registro de lembretes já enviados, por canal. Os campos no nível raiz
 * são o canal WhatsApp (formato original, mantido por compatibilidade
 * com os documentos já gravados); o canal e-mail vive em `email`. Cada
 * canal é independente: o envio (ou a falha) em um não afeta o outro.
 */
export interface PaymentReminderLog extends ReminderChannelLog {
  email?: ReminderChannelLog;
}

export interface MonthlyPaymentProps {
  id: string;
  studentId: string;
  userId: string;
  /** 1–12 */
  month: number;
  year: number;
  /** Dia de vencimento copiado do aluno */
  dueDay: number;
  /** Valor original da mensalidade (já com desconto de pontualidade) */
  expectedValue: number;
  /** Valor efetivamente pago (pode incluir juros ou desconto) */
  paidValue?: number;
  status: PaymentStatus;
  paidAt?: Date;
  /** Primeiro dia corrido em que o pagamento passou a estar atrasado (fixado uma única vez) */
  overdueSince?: Date;
  /** Registro de lembretes já enviados por canal (WhatsApp/e-mail), para evitar reenvio no mesmo dia */
  reminders?: PaymentReminderLog;
  /** Observação livre: juros, desconto, etc. */
  notes?: string;
  createdAt: Date;
  updatedAt?: Date;
}

export interface RegisterPaymentInput {
  studentId: string;
  month: number;
  year: number;
  paidValue: number;
  paidAt: Date;
  notes?: string;
}

export interface UpdatePaymentInput {
  paidValue?: number;
  paidAt?: Date;
  status?: PaymentStatus;
  overdueSince?: Date;
  reminders?: PaymentReminderLog;
  notes?: string;
}

export interface MonthlyPaymentRepository {
  save(payment: MonthlyPayment): Promise<void>;
  update(id: string, input: UpdatePaymentInput): Promise<void>;
  findByUserAndMonth(
    userId: string,
    month: number,
    year: number
  ): Promise<MonthlyPayment[]>;
  findOverdueByUser(userId: string): Promise<MonthlyPayment[]>;
  findByStudent(studentId: string, userId: string): Promise<MonthlyPayment[]>;
  /** Todas as mensalidades do dono (exportação de dados da conta). */
  findAllByUser(userId: string): Promise<MonthlyPayment[]>;
  delete(id: string): Promise<void>;
}
