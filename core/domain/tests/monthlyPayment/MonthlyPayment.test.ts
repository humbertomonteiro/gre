import { MonthlyPayment } from "../../entities";
import { MonthlyPaymentProps } from "../../../types/entities";

function makePayment(overrides: Partial<MonthlyPaymentProps> = {}) {
  const props: MonthlyPaymentProps = {
    id: "p1",
    studentId: "s1",
    userId: "user-1",
    month: 3,
    year: 2026,
    dueDay: 10,
    dueDate: "2026-03-10",
    expectedValueCents: 20000,
    status: "pending",
    createdAt: new Date(),
    ...overrides,
  };
  // dueDay sobrescrito sem dueDate: o vencimento acompanha o dia.
  if (overrides.dueDay !== undefined && overrides.dueDate === undefined) {
    props.dueDate = `${props.year}-${String(props.month).padStart(2, "0")}-${String(props.dueDay).padStart(2, "0")}`;
  }
  const result = MonthlyPayment.create(props);
  if (!result.isSuccess) throw result.error;
  return result.value!;
}

describe("MonthlyPayment Entity", () => {
  it("cria um pagamento válido com sucesso", () => {
    const result = MonthlyPayment.create({
      id: "p1",
      studentId: "s1",
      userId: "user-1",
      month: 3,
      year: 2026,
      dueDay: 10,
    dueDate: "2026-03-10",
      expectedValueCents: 20000,
      status: "pending",
      createdAt: new Date(),
    });

    expect(result.isSuccess).toBe(true);
    expect(result.value).toBeInstanceOf(MonthlyPayment);
  });

  describe("cálculo da multa por atraso", () => {
    it("calculateMonthsLate/calculateAmountDue seguem a regra de +R$20 por mês corrido em aberto", () => {
      const overdueSince = new Date(Date.UTC(2026, 0, 10, 12)); // venceu em 10/01/2026

      // Mesmo mês do vencimento → 1º mês de atraso → +20
      expect(
        MonthlyPayment.calculateMonthsLate(overdueSince, new Date(Date.UTC(2026, 0, 20, 12)))
      ).toBe(1);
      expect(MonthlyPayment.calculateAmountDue(200, 1)).toBe(220);

      // Virou para fevereiro ainda em aberto → 2º mês → +40
      expect(
        MonthlyPayment.calculateMonthsLate(overdueSince, new Date(Date.UTC(2026, 1, 5, 12)))
      ).toBe(2);
      expect(MonthlyPayment.calculateAmountDue(200, 2)).toBe(240);

      // Virou para março ainda em aberto → 3º mês → +60
      expect(
        MonthlyPayment.calculateMonthsLate(overdueSince, new Date(Date.UTC(2026, 2, 1, 12)))
      ).toBe(3);
      expect(MonthlyPayment.calculateAmountDue(200, 3)).toBe(260);
    });

    it("amountDue() reflete a multa acumulada para um pagamento overdue", () => {
      const payment = makePayment({
        status: "overdue",
        overdueSinceDate: "2026-01-10",
      });

      expect(payment.amountDue(new Date(Date.UTC(2026, 2, 1, 12)))).toBe(260);
      expect(payment.monthsLate(new Date(Date.UTC(2026, 2, 1, 12)))).toBe(3);
    });

    it("daysLate() conta os dias corridos desde overdueSince", () => {
      const payment = makePayment({
        status: "overdue",
        overdueSinceDate: "2026-03-10",
      });

      expect(payment.daysLate(new Date(Date.UTC(2026, 2, 15, 12)))).toBe(5);
    });

    it("daysLate/monthsLate/amountDue retornam neutro quando não está atrasado", () => {
      const pending = makePayment({ status: "pending" });
      const beforeDue = new Date(Date.UTC(2026, 2, 5, 12)); // 05/03, vence 10/03
      expect(pending.daysLate(beforeDue)).toBe(0);
      expect(pending.monthsLate(beforeDue)).toBe(0);
      expect(pending.amountDue(beforeDue)).toBe(200);
      expect(pending.isOverdueAt(beforeDue)).toBe(false);

      const paid = makePayment({ status: "paid", paidValueCents: 18000 });
      expect(paid.amountDue()).toBe(180);
    });

    it("pendente vencido conta como atrasado mesmo sem transição de status", () => {
      const pending = makePayment({ status: "pending", dueDay: 10 });
      const now = new Date(Date.UTC(2026, 2, 15, 12)); // 15/03, venceu 10/03

      expect(pending.isOverdueAt(now)).toBe(true);
      expect(pending.effectiveStatus(now)).toBe("overdue");
      expect(pending.daysLate(now)).toBe(5);
      expect(pending.monthsLate(now)).toBe(1);
      expect(pending.amountDueCents(now)).toBe(22000);

      // No dia do vencimento ainda é pendente.
      const dueDay = new Date(Date.UTC(2026, 2, 10, 12));
      expect(pending.isOverdueAt(dueDay)).toBe(false);
      expect(pending.amountDueCents(dueDay)).toBe(20000);
    });

    it("multa percentual configurada: 2% de R$ 120,00 = R$ 2,40 por mês", () => {
      const payment = makePayment({
        status: "overdue",
        month: 9,
        dueDate: "2026-09-10",
        overdueSinceDate: "2026-09-10",
        expectedValueCents: 12000,
      });
      const percent = { mode: "percent" as const, percentBps: 200, fixedCents: 2000 };

      // 1 mês de atraso → R$ 122,40; 3 meses → R$ 127,20.
      expect(payment.amountDueCents(new Date(Date.UTC(2026, 8, 15, 12)), percent)).toBe(12240);
      expect(payment.amountDueCents(new Date(Date.UTC(2026, 10, 20, 12)), percent)).toBe(12720);
      // Sem configuração, vale o padrão histórico de R$ 20/mês.
      expect(payment.amountDueCents(new Date(Date.UTC(2026, 10, 20, 12)))).toBe(18000);
    });

    it("multa fixa configurada e percentual zero (sem multa)", () => {
      const payment = makePayment({
        status: "overdue",
        month: 9,
        dueDate: "2026-09-10",
        overdueSinceDate: "2026-09-10",
        expectedValueCents: 12000,
      });
      const now = new Date(Date.UTC(2026, 10, 20, 12)); // 3 meses de atraso

      expect(
        payment.amountDueCents(now, { mode: "fixed", percentBps: 200, fixedCents: 1500 })
      ).toBe(12000 + 1500 * 3);
      expect(
        payment.amountDueCents(now, { mode: "percent", percentBps: 0, fixedCents: 0 })
      ).toBe(12000);
    });

    it("trocar a configuração não altera pagamento já registrado", () => {
      const paid = makePayment({
        status: "paid",
        month: 9,
        dueDate: "2026-09-10",
        paidAtDate: "2026-10-05",
        paidValueCents: 14000,
        expectedValueCents: 12000,
      });
      const percent = { mode: "percent" as const, percentBps: 200, fixedCents: 2000 };
      expect(paid.amountDueCents(new Date(Date.UTC(2026, 11, 1, 12)), percent)).toBe(14000);
      expect(paid.amountDueCents(new Date(Date.UTC(2026, 11, 1, 12)))).toBe(14000);
    });

    it("overdue sem overdueSinceDate conta o atraso do vencimento", () => {
      const overdue = makePayment({ status: "overdue", dueDay: 10 });
      expect(overdue.overdueSinceDate).toBe("2026-03-10");
      expect(overdue.daysLate(new Date(Date.UTC(2026, 2, 15, 12)))).toBe(5);
    });

    it("aceita vencimento posterior ao dia regular dentro da competência (mês de início)", () => {
      const payment = makePayment({
        month: 12,
        year: 2026,
        dueDay: 10,
        dueDate: "2026-12-13",
      });
      expect(payment.dueDate).toBe("2026-12-13");
    });

    it("determineReminderType retorna 'overdue' para pendente vencido", () => {
      const pending = makePayment({ status: "pending", dueDay: 10 });
      expect(
        pending.determineReminderType(new Date(Date.UTC(2026, 2, 15, 12)))
      ).toBe("overdue");
    });
  });

  describe("determineReminderType", () => {
    it("retorna 'upcoming' exatamente 2 dias antes do vencimento", () => {
      const payment = makePayment({ dueDay: 17, status: "pending" });
      expect(payment.determineReminderType(new Date(Date.UTC(2026, 2, 15, 12)))).toBe(
        "upcoming"
      );
    });

    it("não repete o lembrete 'upcoming' se já foi enviado", () => {
      const payment = makePayment({
        dueDay: 17,
        status: "pending",
        reminders: { upcomingSentAt: new Date(Date.UTC(2026, 2, 15, 12)) },
      });
      expect(
        payment.determineReminderType(new Date(Date.UTC(2026, 2, 15, 12)))
      ).toBeNull();
    });

    it("retorna 'dueToday' no dia do vencimento", () => {
      const payment = makePayment({ dueDay: 15, status: "pending" });
      expect(payment.determineReminderType(new Date(Date.UTC(2026, 2, 15, 12)))).toBe(
        "dueToday"
      );
    });

    it("retorna 'overdue' uma vez por dia enquanto o pagamento estiver atrasado", () => {
      const payment = makePayment({
        status: "overdue",
        overdueSinceDate: "2026-03-10",
      });
      expect(payment.determineReminderType(new Date(Date.UTC(2026, 2, 15, 12)))).toBe(
        "overdue"
      );
    });

    it("não reenvia o lembrete de atraso no mesmo dia", () => {
      const payment = makePayment({
        status: "overdue",
        overdueSinceDate: "2026-03-10",
        reminders: { lastOverdueReminderDate: "2026-03-15" },
      });
      expect(
        payment.determineReminderType(new Date(Date.UTC(2026, 2, 15, 12)))
      ).toBeNull();
    });

    it("retorna null para pagamentos já pagos", () => {
      const payment = makePayment({ status: "paid", paidValueCents: 20000 });
      expect(payment.determineReminderType(new Date(Date.UTC(2026, 2, 15, 12)))).toBeNull();
    });

    it("canais são independentes: WhatsApp já enviado não bloqueia o e-mail", () => {
      const payment = makePayment({
        status: "overdue",
        overdueSinceDate: "2026-03-10",
        reminders: { lastOverdueReminderDate: "2026-03-15" },
      });
      const now = new Date(Date.UTC(2026, 2, 15, 12));
      expect(payment.determineReminderType(now, "whatsapp")).toBeNull();
      expect(payment.determineReminderType(now, "email")).toBe("overdue");
    });

    it("canais são independentes: e-mail já enviado não bloqueia o WhatsApp", () => {
      const payment = makePayment({
        dueDay: 17,
        status: "pending",
        reminders: { email: { upcomingSentAt: new Date(Date.UTC(2026, 2, 15, 12)) } },
      });
      const now = new Date(Date.UTC(2026, 2, 15, 12));
      expect(payment.determineReminderType(now, "email")).toBeNull();
      expect(payment.determineReminderType(now, "whatsapp")).toBe("upcoming");
    });
  });
});

describe("desconto de pontualidade e acerto de rescisão", () => {
  const lateFee = { mode: "fixed" as const, fixedCents: 2000, percentBps: 200 };

  it("amountDueCents aplica o desconto enquanto em dia e some após o vencimento", () => {
    const payment = makePayment({ expectedValueCents: 14000 });
    const beforeDue = new Date(Date.UTC(2026, 2, 9, 12));
    const onDue = new Date(Date.UTC(2026, 2, 10, 12));
    const afterDue = new Date(Date.UTC(2026, 2, 11, 12));
    expect(payment.amountDueCents(beforeDue, lateFee, 2000)).toBe(12000);
    expect(payment.amountDueCents(onDue, lateFee, 2000)).toBe(12000);
    // Um dia depois: sem desconto, com multa.
    expect(payment.amountDueCents(afterDue, lateFee, 2000)).toBeGreaterThan(
      14000
    );
  });

  it("acerto de rescisão não tem desconto de pontualidade nem lembrete automático", () => {
    const charge = makePayment({
      expectedValueCents: 12000,
      kind: "acerto-rescisao",
      label: "Acerto de rescisão",
      settlement: {
        terminationDate: "2026-02-20",
        usedMonths: 3,
        contractedMonths: 7,
        usedMonthlyCents: 18000,
        chargedMonthlyCents: 14000,
        monthlyDifferenceCents: 4000,
      },
    });
    expect(charge.isSettlementCharge).toBe(true);
    const beforeDue = new Date(Date.UTC(2026, 2, 9, 12));
    expect(charge.amountDueCents(beforeDue, lateFee, 2000)).toBe(12000);
    expect(charge.determineReminderType(beforeDue)).toBeNull();
  });

  it("forma de pagamento válida é preservada; inválida é descartada", () => {
    const paid = makePayment({
      status: "paid",
      paidValueCents: 20000,
      paidAtDate: "2026-03-09",
      paymentMethod: "pix",
    });
    expect(paid.paymentMethod).toBe("pix");
    expect(paid.toDTO().paymentMethod).toBe("pix");

    const invalid = MonthlyPayment.create({
      id: "p10",
      studentId: "s1",
      userId: "user-1",
      month: 3,
      year: 2026,
      dueDay: 10,
      dueDate: "2026-03-10",
      expectedValueCents: 20000,
      status: "paid",
      paidValueCents: 20000,
      paidAtDate: "2026-03-09",
      paymentMethod: "cheque" as never,
      createdAt: new Date(),
    });
    expect(invalid.isSuccess).toBe(true);
    expect(invalid.value!.paymentMethod).toBeUndefined();
    expect("paymentMethod" in invalid.value!.toDTO()).toBe(false);
  });

  it("update com forma de pagamento grava o método", () => {
    const payment = makePayment({});
    const updated = payment.update({
      status: "paid",
      paidValueCents: 20000,
      paidAtDate: "2026-03-09",
      paymentMethod: "dinheiro",
    });
    expect(updated.isSuccess).toBe(true);
    expect(updated.value!.paymentMethod).toBe("dinheiro");
  });

  it("discountCents inválido é normalizado para zero (legado tolerante)", () => {
    const result = MonthlyPayment.create({
      id: "p9",
      studentId: "s1",
      userId: "user-1",
      month: 3,
      year: 2026,
      dueDay: 10,
      dueDate: "2026-03-10",
      expectedValueCents: 20000,
      status: "paid",
      paidValueCents: 18000,
      paidAtDate: "2026-03-09",
      discountCents: -100,
      createdAt: new Date(),
    });
    expect(result.isSuccess).toBe(true);
    expect(result.value!.discountCents).toBe(0);
  });
});
