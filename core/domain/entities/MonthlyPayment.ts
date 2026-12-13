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
import {
  centsToReais,
  isValidCents,
  normalizeMoneyToCents,
} from "../../application/money/money";
import {
  CivilDate,
  addDaysCivil,
  civilDateToLegacyInstant,
  diffCalendarMonthsCivil,
  diffDaysCivil,
  dueDateFor,
  isCivilDate,
  toCivilDate,
  todayCivil,
} from "../../application/dates/civilDate";

/** Multa fixa (centavos) somada para cada mês corrido que o pagamento permanece em aberto: R$ 20,00 */
export const LATE_FEE_PER_MONTH_CENTS = 2000;

/** Multa fixa legada em reais (transição). */
const LATE_FEE_PER_MONTH = 20;

export class MonthlyPayment {
  private constructor(private readonly props: MonthlyPaymentProps) {}

  public static create(props: MonthlyPaymentProps): Result<MonthlyPayment> {
    const normalized = MonthlyPayment.normalize(props);
    const err = MonthlyPayment.validate(normalized);
    if (err) return Result.failure(err);

    return Result.success(
      new MonthlyPayment({
        ...normalized,
        createdAt: normalized.createdAt ?? new Date(),
      })
    );
  }

  public update(input: UpdatePaymentInput): Result<MonthlyPayment> {
    const merged: MonthlyPaymentProps = {
      ...this.props,
      ...MonthlyPayment.normalizeUpdate(input),
      updatedAt: new Date(),
    };
    const normalized = MonthlyPayment.normalize(merged);
    const err = MonthlyPayment.validate(normalized);
    if (err) return Result.failure(err);
    return Result.success(new MonthlyPayment(normalized));
  }

  /**
   * Normaliza um documento/DTO (novo ou legado) para o formato
   * vigente: centavos inteiros como fonte da verdade e datas civis
   * de vencimento/pagamento/atraso. Os campos legados (reais
   * decimais e instantes) são preenchidos a partir dos novos para
   * manter a escrita dupla durante a transição — um rollback do
   * app continua lendo os documentos novos.
   */
  public static normalize(props: MonthlyPaymentProps): MonthlyPaymentProps {
    const expectedValueCents =
      normalizeMoneyToCents(props.expectedValueCents, props.expectedValue) ??
      Number.NaN;
    const paidValueCents =
      props.paidValueCents === undefined && props.paidValue === undefined
        ? undefined
        : (normalizeMoneyToCents(props.paidValueCents, props.paidValue) ??
          Number.NaN);

    const dueDate =
      isCivilDate(props.dueDate) &&
      props.dueDate === dueDateFor(props.year, props.month, props.dueDay)
        ? props.dueDate
        : dueDateFor(props.year, props.month, props.dueDay);

    const paidAtDate =
      toCivilDate(props.paidAtDate) ?? toCivilDate(props.paidAt) ?? undefined;
    const overdueSinceDate =
      toCivilDate(props.overdueSinceDate) ??
      toCivilDate(props.overdueSince) ??
      undefined;

    const normalized: MonthlyPaymentProps = {
      ...props,
      dueDate,
      expectedValueCents,
      expectedValue: isValidCents(expectedValueCents)
        ? centsToReais(expectedValueCents)
        : props.expectedValue,
      paidValueCents,
      paidValue:
        paidValueCents !== undefined && isValidCents(paidValueCents)
          ? centsToReais(paidValueCents)
          : props.paidValue,
      paidAtDate,
      paidAt: paidAtDate
        ? civilDateToLegacyInstant(paidAtDate)
        : props.paidAt,
      overdueSinceDate,
      overdueSince: overdueSinceDate
        ? civilDateToLegacyInstant(overdueSinceDate)
        : props.overdueSince,
    };

    // Chaves com `undefined` quebram a escrita no Firestore (o Admin
    // SDK rejeita valores undefined): o DTO normalizado nunca as
    // carrega.
    for (const key of Object.keys(normalized) as Array<
      keyof MonthlyPaymentProps
    >) {
      if (normalized[key] === undefined) delete normalized[key];
    }
    return normalized;
  }

  /**
   * Normaliza um `UpdatePaymentInput` (que pode vir no formato novo
   * ou legado) para os campos vigentes + legados sincronizados.
   * Usado pela entidade e pelos repositórios, que escrevem o input
   * direto no Firestore.
   */
  public static normalizeUpdate(
    input: UpdatePaymentInput
  ): UpdatePaymentInput {
    const normalized: UpdatePaymentInput = { ...input };

    if (input.paidValueCents !== undefined || input.paidValue !== undefined) {
      const cents = normalizeMoneyToCents(
        input.paidValueCents,
        input.paidValue
      );
      if (cents !== null) {
        normalized.paidValueCents = cents;
        normalized.paidValue = centsToReais(cents);
      }
    }

    if (input.paidAtDate !== undefined || input.paidAt !== undefined) {
      const civil = toCivilDate(input.paidAtDate) ?? toCivilDate(input.paidAt);
      if (civil) {
        normalized.paidAtDate = civil;
        normalized.paidAt = civilDateToLegacyInstant(civil);
      }
    }

    if (
      input.overdueSinceDate !== undefined ||
      input.overdueSince !== undefined
    ) {
      const civil =
        toCivilDate(input.overdueSinceDate) ??
        toCivilDate(input.overdueSince);
      if (civil) {
        normalized.overdueSinceDate = civil;
        normalized.overdueSince = civilDateToLegacyInstant(civil);
      }
    }

    // Updates também não podem carregar `undefined` para o Firestore.
    for (const key of Object.keys(normalized) as Array<
      keyof UpdatePaymentInput
    >) {
      if (normalized[key] === undefined) delete normalized[key];
    }
    return normalized;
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

    if (!isCivilDate(props.dueDate))
      return new MonthlyPaymentError(
        "dueDate",
        "Data de vencimento inválida."
      );

    if (!isValidCents(props.expectedValueCents) || props.expectedValueCents <= 0)
      return new MonthlyPaymentError(
        "expectedValue",
        "Valor esperado deve ser maior que zero."
      );

    if (
      props.paidValueCents !== undefined &&
      (!isValidCents(props.paidValueCents) || props.paidValueCents < 0)
    )
      return new MonthlyPaymentError(
        "paidValue",
        "Valor pago não pode ser negativo."
      );

    if (props.paidAtDate !== undefined && !isCivilDate(props.paidAtDate))
      return new MonthlyPaymentError("paidAt", "Data do pagamento inválida.");

    if (
      props.overdueSinceDate !== undefined &&
      !isCivilDate(props.overdueSinceDate)
    )
      return new MonthlyPaymentError(
        "overdueSince",
        "Data de início do atraso inválida."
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
  /** Data civil de vencimento ("YYYY-MM-DD"). */
  get dueDate(): CivilDate { return this.props.dueDate; }
  get expectedValueCents() { return this.props.expectedValueCents; }
  /** @deprecated Valor em reais decimais derivado dos centavos (transição). */
  get expectedValue() { return centsToReais(this.props.expectedValueCents); }
  get paidValueCents() { return this.props.paidValueCents; }
  /** @deprecated Valor pago em reais decimais derivado dos centavos (transição). */
  get paidValue() {
    return this.props.paidValueCents === undefined
      ? undefined
      : centsToReais(this.props.paidValueCents);
  }
  get status() { return this.props.status; }
  get paidAtDate() { return this.props.paidAtDate; }
  /** @deprecated Instante legado do pagamento (transição). */
  get paidAt() { return this.props.paidAt; }
  get overdueSinceDate() { return this.props.overdueSinceDate; }
  /** @deprecated Instante legado do início do atraso (transição). */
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
  public static calculateMonthsLate(
    overdueSince: CivilDate | Date,
    now: Date = new Date()
  ): number {
    const since = toCivilDate(overdueSince);
    if (!since) return 1;
    return Math.max(1, diffCalendarMonthsCivil(todayCivil(now), since) + 1);
  }

  /** Valor devido em centavos = valor esperado + R$ 20,00 por mês corrido em atraso. */
  public static calculateAmountDueCents(
    expectedValueCents: number,
    monthsLate: number
  ): number {
    return expectedValueCents + LATE_FEE_PER_MONTH_CENTS * monthsLate;
  }

  /** @deprecated Versão legada em reais decimais (transição). */
  public static calculateAmountDue(
    expectedValue: number,
    monthsLate: number
  ): number {
    return expectedValue + LATE_FEE_PER_MONTH * monthsLate;
  }

  /** Dias corridos desde o vencimento. 0 se não estiver atrasado. */
  public daysLate(now: Date = new Date()): number {
    if (this.props.status !== "overdue" || !this.props.overdueSinceDate) return 0;
    return Math.max(
      0,
      diffDaysCivil(todayCivil(now), this.props.overdueSinceDate)
    );
  }

  /** Meses corridos em atraso (usado no cálculo da multa). 0 se não estiver atrasado. */
  public monthsLate(now: Date = new Date()): number {
    if (this.props.status !== "overdue" || !this.props.overdueSinceDate) return 0;
    return MonthlyPayment.calculateMonthsLate(this.props.overdueSinceDate, now);
  }

  /** Valor atualmente devido em centavos, já considerando a multa por atraso. */
  public amountDueCents(now: Date = new Date()): number {
    if (this.props.status === "paid") {
      return this.props.paidValueCents ?? this.props.expectedValueCents;
    }
    if (this.props.status === "overdue") {
      return MonthlyPayment.calculateAmountDueCents(
        this.props.expectedValueCents,
        this.monthsLate(now)
      );
    }
    return this.props.expectedValueCents;
  }

  /** @deprecated Valor devido em reais decimais derivado dos centavos (transição). */
  public amountDue(now: Date = new Date()): number {
    return centsToReais(this.amountDueCents(now));
  }

  /** Registro de envios de um canal (WhatsApp = campos na raiz; e-mail = `reminders.email`). */
  public channelLog(channel: ReminderChannel): ReminderChannelLog {
    if (channel === "email") return this.props.reminders?.email ?? {};
    return this.props.reminders ?? {};
  }

  /**
   * Determina se (e qual) lembrete deve ser enviado hoje num canal,
   * evitando reenvio no mesmo dia via `reminders`. "Hoje" é a data
   * civil em America/Fortaleza. Os canais são independentes: o
   * registro do WhatsApp não bloqueia o do e-mail.
   */
  public determineReminderType(
    now: Date = new Date(),
    channel: ReminderChannel = "whatsapp"
  ): ReminderType | null {
    if (this.props.status === "paid") return null;

    const reminders = this.channelLog(channel);
    const today = todayCivil(now);

    if (today === addDaysCivil(this.props.dueDate, -2) && !reminders?.upcomingSentAt) {
      return "upcoming";
    }

    if (today === this.props.dueDate && !reminders?.dueTodaySentAt) {
      return "dueToday";
    }

    if (this.props.status === "overdue") {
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
