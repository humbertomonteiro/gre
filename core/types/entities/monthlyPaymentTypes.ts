import { MonthlyPayment } from "../../domain/entities";
import { CivilDate } from "../../application/dates/civilDate";

export type PaymentStatus = "pending" | "paid" | "overdue";
/** Natureza da cobrança: mensalidade regular ou acerto de rescisão. */
export type PaymentKind = "mensalidade" | "acerto-rescisao";
/** Forma de pagamento registrada (opcional). */
export type PaymentMethod = "pix" | "dinheiro" | "transferencia" | "cartao" | "outro";

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  pix: "Pix",
  dinheiro: "Dinheiro",
  transferencia: "Transferência",
  cartao: "Cartão",
  outro: "Outro",
};
export type ReminderType = "upcoming" | "dueToday" | "overdue";
export type ReminderChannel = "whatsapp" | "email";

/** Registro de envios de um canal de lembrete, para evitar reenvio no mesmo dia. */
export interface ReminderChannelLog {
  /** Lembrete "2 dias antes do vencimento" — enviado uma única vez */
  upcomingSentAt?: Date;
  /** Lembrete "vence hoje" — enviado uma única vez */
  dueTodaySentAt?: Date;
  /** Data (\"YYYY-MM-DD\") do último lembrete diário de atraso enviado */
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
  /**
   * Data civil de vencimento ("YYYY-MM-DD"), derivada de
   * ano/mês/dueDay com o dia limitado ao último dia do mês
   * (dia 31 em fevereiro vence dia 28/29).
   */
  dueDate: CivilDate;
  /** Valor original da mensalidade em centavos (já com desconto de pontualidade) */
  expectedValueCents: number;
  /** @deprecated Valor legado em reais decimais (transição). */
  expectedValue?: number;
  /** Valor efetivamente pago, em centavos (pode incluir juros ou desconto) */
  paidValueCents?: number;
  /** @deprecated Valor pago legado em reais decimais (transição). */
  paidValue?: number;
  status: PaymentStatus;
  /** Data civil do pagamento ("YYYY-MM-DD"). */
  paidAtDate?: CivilDate;
  /** @deprecated Instante legado do pagamento (transição). */
  paidAt?: Date;
  /** Data civil do vencimento que originou o atraso (fixada uma única vez). */
  overdueSinceDate?: CivilDate;
  /** @deprecated Instante legado do início do atraso (transição). */
  overdueSince?: Date;
  /** Registro de lembretes já enviados por canal (WhatsApp/e-mail), para evitar reenvio no mesmo dia */
  reminders?: PaymentReminderLog;
  /** Observação livre: juros, desconto, etc. */
  notes?: string;
  /** Desconto de pontualidade concedido neste pagamento, em centavos. */
  discountCents?: number;
  /**
   * Descontos promocionais concedidos neste pagamento, em
   * centavos (demonstrativo gravado no pagamento: parcelas pagas
   * nunca são recalculadas).
   */
  promoDiscountCents?: number;
  /** Demonstrativo dos descontos promocionais aplicados. */
  promoDiscountsApplied?: Array<{ description: string; amountCents: number }>;
  /** Nº da parcela no período (modo parcelas; snapshot da criação). */
  installmentIndex?: number;
  /** Total de parcelas do período (modo parcelas). */
  installmentTotal?: number;
  /** Natureza da cobrança (ausente = mensalidade). */
  kind?: PaymentKind;
  /** Rótulo da cobrança (ex.: "Acerto de rescisão"). */
  label?: string;
  /** Forma de pagamento (quando pago; opcional). */
  paymentMethod?: PaymentMethod;
  /** Demonstrativo do acerto de rescisão (quando kind = "acerto-rescisao"). */
  settlement?: {
    terminationDate: CivilDate;
    usedMonths: number;
    contractedMonths: number;
    usedMonthlyCents: number;
    chargedMonthlyCents: number;
    monthlyDifferenceCents: number;
    /** Regra de cancelamento aplicada (ausente = recálculo pela tabela, registros antigos). */
    rule?: string;
    /** Taxa cobrada em centavos (== expectedValueCents da cobrança). */
    amountCents?: number;
    remainingMonths?: number;
    remainingValueCents?: number;
    percentBps?: number;
    fixedCents?: number;
  };
  createdAt: Date;
  updatedAt?: Date;
}

export interface RegisterPaymentInput {
  studentId: string;
  month: number;
  year: number;
  paidValueCents: number;
  paidAtDate: CivilDate;
  notes?: string;
}

export interface UpdatePaymentInput {
  paidValueCents?: number;
  /** Forma de pagamento (opcional). */
  paymentMethod?: PaymentMethod;
  /** Desconto de pontualidade concedido, em centavos (0 limpa o desconto). */
  discountCents?: number;
  /** Descontos promocionais concedidos, em centavos (0 limpa). */
  promoDiscountCents?: number;
  /** Demonstrativo dos descontos promocionais ([] limpa). */
  promoDiscountsApplied?: Array<{ description: string; amountCents: number }>;
  /** Nº da parcela no período (modo parcelas). */
  installmentIndex?: number;
  /** Total de parcelas do período (modo parcelas). */
  installmentTotal?: number;
  /** @deprecated Valor pago legado em reais decimais (transição). */
  paidValue?: number;
  paidAtDate?: CivilDate;
  /** @deprecated Instante legado do pagamento (transição). */
  paidAt?: Date;
  status?: PaymentStatus;
  overdueSinceDate?: CivilDate;
  /** @deprecated Instante legado do início do atraso (transição). */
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
