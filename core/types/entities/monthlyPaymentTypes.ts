import { MonthlyPayment } from "../../domain/entities";

export type PaymentStatus = "pending" | "paid" | "overdue";
export type ReminderType = "upcoming" | "dueToday" | "overdue";

export interface PaymentReminderLog {
  /** Lembrete "2 dias antes do vencimento" — enviado uma única vez */
  upcomingSentAt?: Date;
  /** Lembrete "vence hoje" — enviado uma única vez */
  dueTodaySentAt?: Date;
  /** Data ("YYYY-MM-DD") do último lembrete diário de atraso enviado */
  lastOverdueReminderDate?: string;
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
  /** Registro de lembretes de WhatsApp já enviados, para evitar reenvio no mesmo dia */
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
  delete(id: string): Promise<void>;
}
