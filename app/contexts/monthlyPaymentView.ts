import { MonthlyPayment, Student } from "@/core/domain/entities";
import { MonthlyPaymentProps, PaymentStatus } from "@/core/types/entities";
import {
  CivilDate,
  compareCivilDates,
  diffDaysCivil,
  monthIndex,
  parseCivilDate,
  todayCivil,
} from "@/core/application/dates/civilDate";
import {
  DEFAULT_LATE_FEE_CONFIG,
  LateFeeConfig,
} from "@/core/application/finance/financeSettings";
import {
  AppliedPromoDiscount,
  promoDiscountsForCompetence,
} from "@/core/application/pricing/promotionalDiscounts";
import type { PricingSettings } from "@/core/application/pricing/pricing";

/**
 * Montagem pura das visões financeiras (mês navegado e
 * notificações), separada do contexto para ser testável.
 *
 * Regras:
 * - Mensalidade só existe a partir do mês de início do aluno
 *   (`supportStartDate`). Meses anteriores não geram item, não
 *   contam nos totais e nunca aparecem como atraso — o aluno vai
 *   para `notStartedStudents`, para a tela explicar o vazio.
 * - No mês de início, o vencimento é o dia do aluno ou o dia de
 *   início (o que for depois): ninguém nasce atrasado.
 * - Atraso é fato, não só status gravado: pendente com
 *   vencimento passado conta como atrasado (com multa), mesmo
 *   sem registro ou antes de o robô diário transicionar o
 *   status. No dia do vencimento ainda é pendente.
 * - A cobrança é baseada no contrato: competência fora do
 *   período do contrato não gera pendência nem atraso — o item
 *   aparece como "outsideContract" (pagamento já feito continua
 *   visível como pago, fora dos totais).
 */

export interface StudentPaymentView {
  student: Student;
  payment: MonthlyPaymentProps | null; // null = sem registro no Firestore
  /** Cobrança de acerto de rescisão (devida mesmo fora do período do contrato). */
  isSettlementCharge: boolean;
  /** Desconto de pontualidade disponível enquanto em dia (centavos). */
  onTimeDiscountCents: number;
  /** Status calculado: pago, atrasado (fato), pendente, previsto ou fora do contrato. */
  computedStatus: PaymentStatus | "future" | "outsideContract";
  /** A competência está dentro do período do contrato do aluno? */
  inContract: boolean;
  /** Data civil de vencimento ("YYYY-MM-DD") da competência. */
  dueDate: CivilDate;
  /** Valor esperado (bruto) em centavos inteiros (o do registro, se houver). */
  expectedValueCents: number;
  /** "Parcela 3 de 7" no modo parcelas (null em mensalidades/acerto). */
  installmentLabel: string | null;
  installmentIndex: number | null;
  installmentTotal: number | null;
  /** Descontos promocionais da competência, com descrição. */
  promoDiscounts: AppliedPromoDiscount[];
  /** Total dos descontos promocionais em centavos. */
  promoDiscountCents: number;
  /** Valor líquido após os descontos promocionais (antes de pontualidade/multa). */
  netValueCents: number;
  /** Dias corridos em atraso (0 se não estiver atrasado) */
  daysLate: number;
  /** Meses corridos em atraso, usado no cálculo da multa (0 se não estiver atrasado) */
  monthsLate: number;
  /** Valor atualmente devido em centavos (já com a multa por atraso, quando aplicável) */
  amountDueCents: number;
}

export interface MonthViewResult {
  views: StudentPaymentView[];
  /** Alunos que ainda não haviam começado na competência exibida. */
  notStartedStudents: Student[];
}

function buildView(
  student: Student,
  record: MonthlyPayment | null,
  month: number,
  year: number,
  now: Date,
  lateFee: LateFeeConfig = DEFAULT_LATE_FEE_CONFIG,
  onTimeDiscountCents = 0,
  pricing?: PricingSettings | null
): StudentPaymentView | null {
  const dueDate =
    record?.dueDate ?? student.dueDateInMonth(month, year, pricing);
  if (!dueDate) return null;

  const isSettlementCharge = record?.isSettlementCharge ?? false;
  // O acerto de rescisão nasce da rescisão: é devido mesmo com a
  // competência fora do período do contrato.
  const inContract =
    isSettlementCharge || student.isMonthInContract(month, year, pricing);

  const today = todayCivil(now);
  const todayParts = parseCivilDate(today)!;
  const isFutureMonth =
    monthIndex(year, month) > monthIndex(todayParts.year, todayParts.month);

  let computedStatus: PaymentStatus | "future" | "outsideContract";
  if (record?.status === "paid") {
    computedStatus = "paid";
  } else if (!inContract) {
    computedStatus = "outsideContract";
  } else if (isFutureMonth) {
    computedStatus = "future";
  } else if (compareCivilDates(today, dueDate) > 0) {
    computedStatus = "overdue";
  } else {
    computedStatus = "pending";
  }

  const expectedValueCents =
    record?.expectedValueCents ?? student.monthlyPaymentCents;

  // Parcela do semestre: snapshot do registro ou derivada do
  // contrato (registros antigos sem snapshot).
  const derivedInstallment = isSettlementCharge
    ? null
    : student.installmentInfo(month, year, pricing);
  const installmentIndex =
    record?.installmentIndex ?? derivedInstallment?.index ?? null;
  const installmentTotal =
    record?.installmentTotal ?? derivedInstallment?.total ?? null;

  // Descontos promocionais: parcela paga usa o demonstrativo
  // gravado no pagamento (nunca recalcula); em aberto/futura usa
  // os descontos vigentes do aluno. O acerto não tem descontos.
  let promoDiscounts: AppliedPromoDiscount[] = [];
  let promoDiscountCents = 0;
  if (!isSettlementCharge) {
    if (record?.status === "paid") {
      promoDiscounts = record.promoDiscountsApplied;
      promoDiscountCents = record.promoDiscountCents;
    } else {
      const applied = promoDiscountsForCompetence(
        student.promotionalDiscounts,
        month,
        year,
        expectedValueCents
      );
      promoDiscounts = applied.items;
      promoDiscountCents = applied.totalCents;
    }
  }
  const netValueCents = Math.max(0, expectedValueCents - promoDiscountCents);

  let daysLate = 0;
  let monthsLate = 0;
  let amountDueCents = expectedValueCents;
  if (!inContract && record?.status !== "paid") {
    // Fora do contrato não há atraso nem multa.
  } else if (record) {
    daysLate = record.daysLate(now);
    monthsLate = record.monthsLate(now);
    amountDueCents = record.amountDueCents(
      now,
      lateFee,
      onTimeDiscountCents,
      promoDiscountCents
    );
  } else if (computedStatus === "overdue") {
    daysLate = Math.max(0, diffDaysCivil(today, dueDate));
    monthsLate = MonthlyPayment.calculateMonthsLate(dueDate, now);
    amountDueCents = MonthlyPayment.calculateAmountDueCents(
      netValueCents,
      monthsLate,
      lateFee
    );
  } else if (computedStatus === "pending" || computedStatus === "future") {
    // Em dia: o valor devido já reflete promocional + pontualidade.
    amountDueCents =
      netValueCents - Math.min(onTimeDiscountCents, netValueCents);
  }

  const discountAvailable =
    !isSettlementCharge &&
    (computedStatus === "pending" || computedStatus === "future")
      ? Math.min(onTimeDiscountCents, netValueCents)
      : 0;

  return {
    student,
    payment: record?.toDTO() ?? null,
    isSettlementCharge,
    onTimeDiscountCents: discountAvailable,
    computedStatus,
    inContract,
    dueDate,
    expectedValueCents,
    installmentLabel:
      installmentIndex && installmentTotal
        ? `Parcela ${installmentIndex} de ${installmentTotal}`
        : null,
    installmentIndex,
    installmentTotal,
    promoDiscounts,
    promoDiscountCents,
    netValueCents,
    daysLate,
    monthsLate,
    amountDueCents,
  };
}

/** Visão de uma competência: um item por aluno que já havia começado. */
export function buildMonthView(
  students: Student[],
  records: MonthlyPayment[],
  month: number,
  year: number,
  now: Date = new Date(),
  lateFee: LateFeeConfig = DEFAULT_LATE_FEE_CONFIG,
  onTimeDiscountCents = 0,
  pricing?: PricingSettings | null
): MonthViewResult {
  const views: StudentPaymentView[] = [];
  const notStartedStudents: Student[] = [];

  for (const student of students) {
    if (!student.hasStartedByMonth(month, year)) {
      notStartedStudents.push(student);
      continue;
    }
    const studentRecords = records.filter((r) => r.studentId === student.id);
    const record =
      studentRecords.find((r) => !r.isSettlementCharge) ?? null;
    const view = buildView(
      student,
      record,
      month,
      year,
      now,
      lateFee,
      onTimeDiscountCents,
      pricing
    );
    if (view) views.push(view);
    // Cobranças de acerto da competência aparecem como itens
    // próprios, ao lado da mensalidade do mês.
    for (const charge of studentRecords.filter((r) => r.isSettlementCharge)) {
      const chargeView = buildView(
        student,
        charge,
        month,
        year,
        now,
        lateFee,
        onTimeDiscountCents,
        pricing
      );
      if (chargeView) views.push(chargeView);
    }
  }

  views.sort(
    (a, b) =>
      a.student.paymentDay - b.student.paymentDay ||
      Number(a.isSettlementCharge) - Number(b.isSettlementCharge)
  );
  return { views, notStartedStudents };
}

export interface NotificationViews {
  overdueItems: StudentPaymentView[];
  pendingTodayItems: StudentPaymentView[];
}

/**
 * Notificações reais, independentes do mês navegado: atrasos de
 * qualquer competência a partir do início do aluno (com ou sem
 * registro no mês corrente) e vencimentos de hoje.
 */
export function buildNotificationViews(
  students: Student[],
  allRecords: MonthlyPayment[],
  now: Date = new Date(),
  lateFee: LateFeeConfig = DEFAULT_LATE_FEE_CONFIG,
  onTimeDiscountCents = 0,
  pricing?: PricingSettings | null
): NotificationViews {
  const today = parseCivilDate(todayCivil(now))!;
  const overdueItems: StudentPaymentView[] = [];
  const pendingTodayItems: StudentPaymentView[] = [];

  for (const student of students) {
    const studentRecords = allRecords.filter(
      (r) =>
        r.studentId === student.id &&
        student.hasStartedByMonth(r.month, r.year) &&
        (r.isSettlementCharge ||
          student.isMonthInContract(r.month, r.year, pricing))
    );

    for (const record of studentRecords) {
      const view = buildView(student, record, record.month, record.year, now, lateFee, onTimeDiscountCents, pricing);
      if (!view) continue;
      if (view.computedStatus === "overdue") overdueItems.push(view);
      if (
        view.computedStatus === "pending" &&
        view.dueDate === todayCivil(now)
      ) {
        pendingTodayItems.push(view);
      }
    }

    // Mês corrente sem registro: o atraso/vencimento de hoje é
    // derivado da data, mesmo antes de o robô criar o registro.
    const hasCurrentRecord = studentRecords.some(
      (r) => r.month === today.month && r.year === today.year
    );
    if (
      !hasCurrentRecord &&
      student.hasStartedByMonth(today.month, today.year) &&
      student.isMonthInContract(today.month, today.year, pricing)
    ) {
      const view = buildView(student, null, today.month, today.year, now, lateFee, onTimeDiscountCents, pricing);
      if (view?.computedStatus === "overdue") overdueItems.push(view);
      if (view?.computedStatus === "pending" && view.dueDate === todayCivil(now)) {
        pendingTodayItems.push(view);
      }
    }
  }

  return { overdueItems, pendingTodayItems };
}
