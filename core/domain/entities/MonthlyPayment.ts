import {
  differenceInCalendarDays,
  differenceInCalendarMonths,
  format,
  isSameDay,
  subDays,
} from "date-fns";
import {
  MonthlyPaymentProps,
  PaymentStatus,
  ReminderChannel,
  ReminderChannelLog,
  ReminderType,
  UpdatePaymentInput,
} from "../../types/entities/monthlyPaymentTypes";
import { Result } from "../../errors";
import { MonthlyPaymentError } from "../../errors/MonthlyPaymentError";

/** Multa fixa (R$) somada para cada mês corrido que o pagamento permanece em aberto */
const LATE_FEE_PER_MONTH = 20;

export class MonthlyPayment {
  private constructor(private readonly props: MonthlyPaymentProps) {}

  public static create(props: MonthlyPaymentProps): Result<MonthlyPayment> {
    const err = MonthlyPayment.validate(props);
    if (err) return Result.failure(err);

    return Result.success(
      new MonthlyPayment({
        ...props,
        createdAt: props.createdAt ?? new Date(),
      })
    );
  }

  public update(input: UpdatePaymentInput): Result<MonthlyPayment> {
    const updated: MonthlyPaymentProps = {
      ...this.props,
      ...input,
      updatedAt: new Date(),
    };
    const err = MonthlyPayment.validate(updated);
    if (err) return Result.failure(err);
    return Result.success(new MonthlyPayment(updated));
  }

  private static validate(
    props: Partial<MonthlyPaymentProps>
  ): MonthlyPaymentError | null {
    if (!props.studentId?.trim())
      return new MonthlyPaymentError("studentId", "studentId é obrigatório.");

    if (!props.userId?.trim())
      return new MonthlyPaymentError("userId", "userId é obrigatório.");

    if (!props.month || props.month < 1 || props.month > 12)
      return new MonthlyPaymentError("month", "Mês inválido (1–12).");

    if (!props.year || props.year < 2000)
      return new MonthlyPaymentError("year", "Ano inválido.");

    if (!props.dueDay || props.dueDay < 1 || props.dueDay > 31)
      return new MonthlyPaymentError("dueDay", "Dia de vencimento inválido.");

    if (props.expectedValue === undefined || props.expectedValue <= 0)
      return new MonthlyPaymentError(
        "expectedValue",
        "Valor esperado deve ser maior que zero."
      );

    if (props.paidValue !== undefined && props.paidValue < 0)
      return new MonthlyPaymentError(
        "paidValue",
        "Valor pago não pode ser negativo."
      );

    const validStatuses: PaymentStatus[] = ["pending", "paid", "overdue"];
    if (!props.status || !validStatuses.includes(props.status))
      return new MonthlyPaymentError("status", "Status inválido.");

    return null;
  }

  // ── Getters ──────────────────────────────────────────────────────────────
  get id() { return this.props.id; }
  get studentId() { return this.props.studentId; }
  get userId() { return this.props.userId; }
  get month() { return this.props.month; }
  get year() { return this.props.year; }
  get dueDay() { return this.props.dueDay; }
  get expectedValue() { return this.props.expectedValue; }
  get paidValue() { return this.props.paidValue; }
  get status() { return this.props.status; }
  get paidAt() { return this.props.paidAt; }
  get overdueSince() { return this.props.overdueSince; }
  get reminders() { return this.props.reminders; }
  get notes() { return this.props.notes; }
  get createdAt() { return this.props.createdAt; }
  get updatedAt() { return this.props.updatedAt; }

  // ── Regra de multa por atraso ───────────────────────────────────────────

  /**
   * Quantos meses corridos o pagamento está em aberto, contando o mês em que
   * venceu como 1. Ex.: venceu e ainda está em aberto no mesmo mês → 1;
   * virou o mês seguinte sem pagar → 2; e assim por diante.
   */
  public static calculateMonthsLate(overdueSince: Date, now: Date): number {
    return Math.max(1, differenceInCalendarMonths(now, overdueSince) + 1);
  }

  /** Valor devido = valor esperado + R$20 para cada mês corrido em atraso. */
  public static calculateAmountDue(
    expectedValue: number,
    monthsLate: number
  ): number {
    return expectedValue + LATE_FEE_PER_MONTH * monthsLate;
  }

  private get dueDate(): Date {
    return new Date(this.props.year, this.props.month - 1, this.props.dueDay);
  }

  /** Dias corridos desde o vencimento. 0 se não estiver atrasado. */
  public daysLate(now: Date = new Date()): number {
    if (this.props.status !== "overdue" || !this.props.overdueSince) return 0;
    return Math.max(0, differenceInCalendarDays(now, this.props.overdueSince));
  }

  /** Meses corridos em atraso (usado no cálculo da multa). 0 se não estiver atrasado. */
  public monthsLate(now: Date = new Date()): number {
    if (this.props.status !== "overdue" || !this.props.overdueSince) return 0;
    return MonthlyPayment.calculateMonthsLate(this.props.overdueSince, now);
  }

  /** Valor atualmente devido, já considerando a multa por atraso. */
  public amountDue(now: Date = new Date()): number {
    if (this.props.status === "paid") {
      return this.props.paidValue ?? this.props.expectedValue;
    }
    if (this.props.status === "overdue") {
      return MonthlyPayment.calculateAmountDue(
        this.props.expectedValue,
        this.monthsLate(now)
      );
    }
    return this.props.expectedValue;
  }

  /** Registro de envios de um canal (WhatsApp = campos na raiz; e-mail = `reminders.email`). */
  public channelLog(channel: ReminderChannel): ReminderChannelLog {
    if (channel === "email") return this.props.reminders?.email ?? {};
    return this.props.reminders ?? {};
  }

  /**
   * Determina se (e qual) lembrete deve ser enviado hoje num canal,
   * evitando reenvio no mesmo dia via `reminders`. Os canais são
   * independentes: o registro do WhatsApp não bloqueia o do e-mail.
   */
  public determineReminderType(
    now: Date = new Date(),
    channel: ReminderChannel = "whatsapp"
  ): ReminderType | null {
    if (this.props.status === "paid") return null;

    const reminders = this.channelLog(channel);

    if (
      isSameDay(now, subDays(this.dueDate, 2)) &&
      !reminders?.upcomingSentAt
    ) {
      return "upcoming";
    }

    if (isSameDay(now, this.dueDate) && !reminders?.dueTodaySentAt) {
      return "dueToday";
    }

    if (this.props.status === "overdue") {
      const today = format(now, "yyyy-MM-dd");
      if (reminders?.lastOverdueReminderDate !== today) {
        return "overdue";
      }
    }

    return null;
  }

  public toDTO(): MonthlyPaymentProps {
    return structuredClone(this.props);
  }
}
