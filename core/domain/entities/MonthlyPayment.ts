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
  compareCivilDates,
  diffCalendarMonthsCivil,
  diffDaysCivil,
  dueDateFor,
  isCivilDate,
  parseCivilDate,
  toCivilDate,
  todayCivil,
} from "../../application/dates/civilDate";

import {
  DEFAULT_LATE_FEE_CONFIG,
  LateFeeConfig,
  lateFeePerMonthCents,
} from "../../application/finance/financeSettings";
import {
  AppliedPromoDiscount,
  normalizeAppliedPromoDiscounts,
} from "../../application/pricing/promotionalDiscounts";

/** Multa padrão por mês de atraso (centavos): R$ 20,00 — vale quando o dono não configurou outra regra. */
export const LATE_FEE_PER_MONTH_CENTS = DEFAULT_LATE_FEE_CONFIG.fixedCents;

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

    // O vencimento regular é dueDateFor(ano, mês, dueDay), mas ele
    // pode diferir dentro da competência: no mês de início ele é
    // posterior (o próprio dia de início) e, no modo parcelas, a
    // primeira parcela do entrante vence no primeiro dia de aula
    // (anterior ao dia de vencimento). Aceita qualquer data civil
    // da competência; fora dela, cai para o vencimento regular.
    const regularDueDate = dueDateFor(props.year, props.month, props.dueDay);
    const dueParts = parseCivilDate(props.dueDate);
    const dueDate =
      dueParts &&
      dueParts.year === props.year &&
      dueParts.month === props.month
        ? props.dueDate
        : regularDueDate;

    const paidAtDate =
      toCivilDate(props.paidAtDate) ?? toCivilDate(props.paidAt) ?? undefined;
    // Registro "overdue" sem início de atraso (ex.: marcado
    // manualmente) tem o atraso contado do vencimento.
    const overdueSinceDate =
      toCivilDate(props.overdueSinceDate) ??
      toCivilDate(props.overdueSince) ??
      (props.status === "overdue" ? dueDate : undefined);

    const discountCents =
      props.discountCents !== undefined && isValidCents(props.discountCents)
        ? props.discountCents
        : undefined;
    const kind =
      props.kind === "acerto-rescisao" ? "acerto-rescisao" : undefined;
    const paymentMethod = MonthlyPayment.normalizePaymentMethod(
      props.paymentMethod
    );
    // Demonstrativo promocional gravado no pagamento (snapshot).
    const promoDiscountsApplied = normalizeAppliedPromoDiscounts(
      props.promoDiscountsApplied
    );
    const promoDiscountCents =
      props.promoDiscountCents !== undefined &&
      isValidCents(props.promoDiscountCents)
        ? props.promoDiscountCents
        : promoDiscountsApplied.length > 0
          ? promoDiscountsApplied.reduce((sum, item) => sum + item.amountCents, 0)
          : undefined;
    const installmentIndex = MonthlyPayment.normalizeInstallmentPart(
      props.installmentIndex
    );
    const installmentTotal = MonthlyPayment.normalizeInstallmentPart(
      props.installmentTotal
    );
    const hasInstallment =
      installmentIndex !== undefined &&
      installmentTotal !== undefined &&
      installmentIndex <= installmentTotal;

    const normalized: MonthlyPaymentProps = {
      ...props,
      dueDate,
      discountCents,
      promoDiscountCents,
      promoDiscountsApplied:
        promoDiscountsApplied.length > 0 ? promoDiscountsApplied : undefined,
      installmentIndex: hasInstallment ? installmentIndex : undefined,
      installmentTotal: hasInstallment ? installmentTotal : undefined,
      kind,
      paymentMethod,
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

    if (
      input.discountCents !== undefined &&
      !isValidCents(input.discountCents)
    ) {
      delete normalized.discountCents;
    }

    if (
      input.promoDiscountCents !== undefined &&
      !isValidCents(input.promoDiscountCents)
    ) {
      delete normalized.promoDiscountCents;
    }
    if (input.promoDiscountsApplied !== undefined) {
      normalized.promoDiscountsApplied = normalizeAppliedPromoDiscounts(
        input.promoDiscountsApplied
      );
    }
    if (
      input.installmentIndex !== undefined &&
      !MonthlyPayment.normalizeInstallmentPart(input.installmentIndex)
    ) {
      delete normalized.installmentIndex;
    }
    if (
      input.installmentTotal !== undefined &&
      !MonthlyPayment.normalizeInstallmentPart(input.installmentTotal)
    ) {
      delete normalized.installmentTotal;
    }

    if (input.paymentMethod !== undefined) {
      const method = MonthlyPayment.normalizePaymentMethod(
        input.paymentMethod
      );
      if (method) normalized.paymentMethod = method;
      else delete normalized.paymentMethod;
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

    const dueParts = parseCivilDate(props.dueDate);
    if (
      !dueParts ||
      dueParts.year !== props.year ||
      dueParts.month !== props.month
    )
      return new MonthlyPaymentError(
        "dueDate",
        "Data de vencimento fora da competência (mês/ano)."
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

    if (
      props.discountCents !== undefined &&
      (!isValidCents(props.discountCents) || props.discountCents < 0)
    )
      return new MonthlyPaymentError(
        "paidValue",
        "Desconto não pode ser negativo."
      );

    if (
      props.promoDiscountCents !== undefined &&
      (!isValidCents(props.promoDiscountCents) || props.promoDiscountCents < 0)
    )
      return new MonthlyPaymentError(
        "paidValue",
        "Desconto promocional não pode ser negativo."
      );

    if (
      props.installmentIndex !== undefined &&
      !MonthlyPayment.normalizeInstallmentPart(props.installmentIndex)
    )
      return new MonthlyPaymentError(
        "status",
        "Número da parcela inválido."
      );

    if (
      props.installmentTotal !== undefined &&
      !MonthlyPayment.normalizeInstallmentPart(props.installmentTotal)
    )
      return new MonthlyPaymentError(
        "status",
        "Total de parcelas inválido."
      );

    if (
      props.kind !== undefined &&
      props.kind !== "mensalidade" &&
      props.kind !== "acerto-rescisao"
    )
      return new MonthlyPaymentError("status", "Tipo de cobrança inválido.");

    if (
      props.paymentMethod !== undefined &&
      !MonthlyPayment.normalizePaymentMethod(props.paymentMethod)
    )
      return new MonthlyPaymentError(
        "paidValue",
        "Forma de pagamento inválida."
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
  get discountCents() { return this.props.discountCents ?? 0; }
  /** Descontos promocionais gravados neste pagamento (centavos). */
  get promoDiscountCents() { return this.props.promoDiscountCents ?? 0; }
  get promoDiscountsApplied(): AppliedPromoDiscount[] {
    return this.props.promoDiscountsApplied ?? [];
  }
  get installmentIndex() { return this.props.installmentIndex; }
  get installmentTotal() { return this.props.installmentTotal; }
  /** "Parcela 3 de 7" quando a cobrança é uma parcela do semestre. */
  get installmentLabel(): string | null {
    return this.props.installmentIndex && this.props.installmentTotal
      ? `Parcela ${this.props.installmentIndex} de ${this.props.installmentTotal}`
      : null;
  }
  get kind() { return this.props.kind ?? "mensalidade"; }
  get label() { return this.props.label; }
  get paymentMethod() { return this.props.paymentMethod; }

  /** Parte válida da numeração de parcela (1–24) ou undefined. */
  public static normalizeInstallmentPart(
    value: unknown
  ): number | undefined {
    return typeof value === "number" &&
      Number.isSafeInteger(value) &&
      value >= 1 &&
      value <= 24
      ? value
      : undefined;
  }

  /** Forma de pagamento válida ou undefined (descarta valores estranhos). */
  public static normalizePaymentMethod(
    value: unknown
  ): MonthlyPaymentProps["paymentMethod"] {
    return value === "pix" ||
      value === "dinheiro" ||
      value === "transferencia" ||
      value === "cartao" ||
      value === "outro"
      ? value
      : undefined;
  }
  get settlement() { return this.props.settlement; }
  /** Cobrança de acerto de rescisão (fora do período do contrato, mas devida). */
  get isSettlementCharge() { return this.kind === "acerto-rescisao"; }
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

  /**
   * Valor devido em centavos = valor esperado + multa por mês
   * corrido em atraso, conforme a configuração do dono
   * (percentual da mensalidade ou valor fixo; padrão R$ 20/mês).
   */
  public static calculateAmountDueCents(
    expectedValueCents: number,
    monthsLate: number,
    lateFee: LateFeeConfig = DEFAULT_LATE_FEE_CONFIG
  ): number {
    return (
      expectedValueCents +
      lateFeePerMonthCents(expectedValueCents, lateFee) * monthsLate
    );
  }

  /** @deprecated Versão legada em reais decimais (transição). */
  public static calculateAmountDue(
    expectedValue: number,
    monthsLate: number
  ): number {
    return expectedValue + LATE_FEE_PER_MONTH * monthsLate;
  }

  /**
   * O pagamento está atrasado neste instante? Vale o fato, não só
   * o status gravado: um "pending" cujo vencimento já passou está
   * atrasado mesmo que o robô diário ainda não tenha transicionado
   * o status. No dia do vencimento ainda não está atrasado.
   */
  public isOverdueAt(now: Date = new Date()): boolean {
    if (this.props.status === "paid") return false;
    if (this.props.status === "overdue") return true;
    return compareCivilDates(todayCivil(now), this.props.dueDate) > 0;
  }

  /** Status efetivo: "overdue" para pendente vencido, senão o gravado. */
  public effectiveStatus(now: Date = new Date()): PaymentStatus {
    return this.isOverdueAt(now) ? "overdue" : this.props.status;
  }

  /** Início do atraso para cálculo: o fixado, ou o vencimento. */
  private effectiveOverdueSince(): CivilDate {
    return this.props.overdueSinceDate ?? this.props.dueDate;
  }

  /** Dias corridos desde o vencimento. 0 se não estiver atrasado. */
  public daysLate(now: Date = new Date()): number {
    if (!this.isOverdueAt(now)) return 0;
    return Math.max(
      0,
      diffDaysCivil(todayCivil(now), this.effectiveOverdueSince())
    );
  }

  /** Meses corridos em atraso (usado no cálculo da multa). 0 se não estiver atrasado. */
  public monthsLate(now: Date = new Date()): number {
    if (!this.isOverdueAt(now)) return 0;
    return MonthlyPayment.calculateMonthsLate(this.effectiveOverdueSince(), now);
  }

  /**
   * Valor atualmente devido em centavos. O desconto promocional
   * reduz a parcela primeiro: a multa por atraso e o desconto de
   * pontualidade incidem sobre o valor líquido após o
   * promocional. O acerto de rescisão não tem descontos.
   */
  public amountDueCents(
    now: Date = new Date(),
    lateFee: LateFeeConfig = DEFAULT_LATE_FEE_CONFIG,
    onTimeDiscountCents = 0,
    promoDiscountCents = 0
  ): number {
    if (this.props.status === "paid") {
      return this.props.paidValueCents ?? this.props.expectedValueCents;
    }
    const netCents = this.isSettlementCharge
      ? this.props.expectedValueCents
      : Math.max(
          0,
          this.props.expectedValueCents - Math.max(0, promoDiscountCents)
        );
    if (this.isOverdueAt(now)) {
      return MonthlyPayment.calculateAmountDueCents(
        netCents,
        this.monthsLate(now),
        lateFee
      );
    }
    if (!this.isSettlementCharge && onTimeDiscountCents > 0) {
      return netCents - Math.min(onTimeDiscountCents, netCents);
    }
    return netCents;
  }

  /** @deprecated Valor devido em reais decimais derivado dos centavos (transição). */
  public amountDue(
    now: Date = new Date(),
    lateFee: LateFeeConfig = DEFAULT_LATE_FEE_CONFIG
  ): number {
    return centsToReais(this.amountDueCents(now, lateFee));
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
    // O acerto de rescisão é cobrado na tela/portal; os lembretes
    // automáticos falam de mensalidade e não se aplicam a ele.
    if (this.isSettlementCharge) return null;

    const reminders = this.channelLog(channel);
    const today = todayCivil(now);

    if (today === addDaysCivil(this.props.dueDate, -2) && !reminders?.upcomingSentAt) {
      return "upcoming";
    }

    if (today === this.props.dueDate && !reminders?.dueTodaySentAt) {
      return "dueToday";
    }

    if (this.isOverdueAt(now)) {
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
