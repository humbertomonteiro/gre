import {
  buildMonthView,
  buildNotificationViews,
} from "../../../../app/contexts/monthlyPaymentView";
import { MonthlyPayment, Student } from "../../entities";
import { GRADES } from "../../../types/entities";

function makeStudent(
  id: string,
  supportStartDate: string,
  paymentDay = 10
) {
  const result = Student.create({
    id,
    userId: "user-1",
    classId: "class-1",
    name: `Aluno ${id}`,
    birthDate: "2015-01-01",
    grade: GRADES[0],
    schoolName: "Escola",
    guardianName: "Responsável",
    phone: "11999999999",
    supportStartDate,
    monthlyPaymentCents: 20000,
    paymentDay,
  });
  if (!result.isSuccess) throw result.error;
  return result.value!;
}

function makePayment(
  id: string,
  studentId: string,
  month: number,
  year: number,
  overrides: Partial<Parameters<typeof MonthlyPayment.create>[0]> = {}
) {
  const result = MonthlyPayment.create({
    id,
    studentId,
    userId: "user-1",
    month,
    year,
    dueDay: 10,
    dueDate: `${year}-${String(month).padStart(2, "0")}-10`,
    expectedValueCents: 20000,
    status: "pending",
    createdAt: new Date(),
    ...overrides,
  });
  if (!result.isSuccess) throw result.error;
  return result.value!;
}

const NOW = new Date(Date.UTC(2026, 11, 20, 12)); // 20/12/2026

describe("buildMonthView (visão financeira do mês)", () => {
  it("regressão: aluno criado em dezembro não aparece atrasado em novembro", () => {
    const student = makeStudent("s1", "2026-12-13");

    const { views, notStartedStudents } = buildMonthView(
      [student],
      [],
      11,
      2026,
      NOW
    );

    expect(views).toEqual([]);
    expect(notStartedStudents.map((s) => s.id)).toEqual(["s1"]);
  });

  it("mês de início após o vencimento: vence no dia de início e não nasce atrasado", () => {
    const student = makeStudent("s1", "2026-12-13", 10);

    const onStartDay = buildMonthView(
      [student],
      [],
      12,
      2026,
      new Date(Date.UTC(2026, 11, 13, 12))
    );
    expect(onStartDay.views).toHaveLength(1);
    expect(onStartDay.views[0].dueDate).toBe("2026-12-13");
    expect(onStartDay.views[0].computedStatus).toBe("pending");
    expect(onStartDay.views[0].amountDueCents).toBe(20000);

    const dayAfter = buildMonthView(
      [student],
      [],
      12,
      2026,
      new Date(Date.UTC(2026, 11, 14, 12))
    );
    expect(dayAfter.views[0].computedStatus).toBe("overdue");
    expect(dayAfter.views[0].daysLate).toBe(1);
    expect(dayAfter.views[0].amountDueCents).toBe(22000);
  });

  it("navegação repetida entre meses não cria atraso nem altera a visão", () => {
    const student = makeStudent("s1", "2026-12-13");

    for (const [month, year] of [
      [11, 2026],
      [10, 2026],
      [12, 2026],
      [11, 2026],
      [1, 2027],
      [11, 2026],
    ] as const) {
      const { views, notStartedStudents } = buildMonthView(
        [student],
        [],
        month,
        year,
        NOW
      );
      if (year === 2026 && month < 12) {
        expect(views).toEqual([]);
        expect(notStartedStudents).toHaveLength(1);
      } else {
        expect(views).toHaveLength(1);
        expect(notStartedStudents).toEqual([]);
      }
    }
  });

  it("registro retroativo de mês anterior ao início é ignorado", () => {
    const student = makeStudent("s1", "2026-12-13");
    const retroativo = makePayment("p1", "s1", 11, 2026, {
      status: "overdue",
      overdueSinceDate: "2026-11-10",
    });

    const { views } = buildMonthView([student], [retroativo], 11, 2026, NOW);
    expect(views).toEqual([]);
  });

  it("fevereiro com vencimento 31 usa o último dia do mês", () => {
    const student = makeStudent("s1", "2026-01-15", 31);
    const { views } = buildMonthView([student], [], 2, 2026, NOW);
    expect(views[0].dueDate).toBe("2026-02-28");
  });

  it("pago em dia × atrasado com multa", () => {
    const student = makeStudent("s1", "2026-01-05", 10);
    const paid = makePayment("p1", "s1", 12, 2026, {
      status: "paid",
      paidValueCents: 20000,
      paidAtDate: "2026-12-10",
    });
    const paidView = buildMonthView([student], [paid], 12, 2026, NOW);
    expect(paidView.views[0].computedStatus).toBe("paid");
    expect(paidView.views[0].amountDueCents).toBe(20000);

    const lateView = buildMonthView([student], [], 12, 2026, NOW);
    expect(lateView.views[0].computedStatus).toBe("overdue");
    expect(lateView.views[0].daysLate).toBe(10);
    expect(lateView.views[0].amountDueCents).toBe(22000);
  });

  it("multa configurável reflete nos valores em aberto e a troca de configuração atualiza a visão", () => {
    const student = makeStudent("s1", "2026-01-05", 10); // mensalidade R$ 200,00
    const percent = { mode: "percent" as const, percentBps: 200, fixedCents: 2000 };

    // 2% de R$ 200,00 = R$ 4,00 → valor atualizado R$ 204,00.
    const withPercent = buildMonthView([student], [], 12, 2026, NOW, percent);
    expect(withPercent.views[0].computedStatus).toBe("overdue");
    expect(withPercent.views[0].amountDueCents).toBe(20400);

    // Trocando para fixo de R$ 15,00 → R$ 215,00.
    const withFixed = buildMonthView([student], [], 12, 2026, NOW, {
      mode: "fixed",
      percentBps: 200,
      fixedCents: 1500,
    });
    expect(withFixed.views[0].amountDueCents).toBe(21500);

    // Pagamento já registrado não muda com a configuração.
    const paid = makePayment("p1", "s1", 12, 2026, {
      status: "paid",
      paidValueCents: 22000,
      paidAtDate: "2026-12-18",
    });
    const paidView = buildMonthView([student], [paid], 12, 2026, NOW, percent);
    expect(paidView.views[0].amountDueCents).toBe(22000);
  });

  it("mês futuro é 'future', sem atraso", () => {
    const student = makeStudent("s1", "2026-12-13");
    const { views } = buildMonthView([student], [], 2, 2027, NOW);
    expect(views[0].computedStatus).toBe("future");
    expect(views[0].amountDueCents).toBe(20000);
  });

  it("valor esperado vem do registro quando ele existe (histórico preservado)", () => {
    const student = makeStudent("s1", "2026-01-05");
    const record = makePayment("p1", "s1", 12, 2026, {
      expectedValueCents: 18000,
    });
    const { views } = buildMonthView([student], [record], 12, 2026, NOW);
    expect(views[0].expectedValueCents).toBe(18000);
  });

  describe("pré-matrícula (início em janeiro/2027)", () => {
    const preEnrolled = () => makeStudent("s2027", "2027-01-05", 10);

    it("dezembro/2026: sem cobrança, aluno em notStartedStudents", () => {
      const { views, notStartedStudents } = buildMonthView(
        [preEnrolled()],
        [],
        12,
        2026,
        NOW
      );
      expect(views).toEqual([]);
      expect(notStartedStudents.map((s) => s.id)).toEqual(["s2027"]);
    });

    it("janeiro/2027 visto de dezembro: mensalidade prevista, sem atraso", () => {
      const { views, notStartedStudents } = buildMonthView(
        [preEnrolled()],
        [],
        1,
        2027,
        NOW
      );
      expect(notStartedStudents).toEqual([]);
      expect(views).toHaveLength(1);
      expect(views[0].computedStatus).toBe("future");
      expect(views[0].dueDate).toBe("2027-01-10");
      expect(views[0].daysLate).toBe(0);
      expect(views[0].amountDueCents).toBe(20000);
    });

    it("virada automática: no dia do vencimento em janeiro é pendente, não atrasado", () => {
      const onDueDay = new Date(Date.UTC(2027, 0, 10, 12)); // 10/01/2027
      const { views } = buildMonthView([preEnrolled()], [], 1, 2027, onDueDay);
      expect(views[0].computedStatus).toBe("pending");
      expect(views[0].daysLate).toBe(0);

      const dayAfter = new Date(Date.UTC(2027, 0, 11, 12)); // 11/01/2027
      const overdue = buildMonthView([preEnrolled()], [], 1, 2027, dayAfter);
      expect(overdue.views[0].computedStatus).toBe("overdue");
    });

    it("notificações de dezembro não incluem a pré-matrícula", () => {
      const { overdueItems, pendingTodayItems } = buildNotificationViews(
        [preEnrolled()],
        [],
        NOW
      );
      expect(overdueItems).toEqual([]);
      expect(pendingTodayItems).toEqual([]);
    });
  });
});

describe("buildNotificationViews (notificações independentes da navegação)", () => {
  it("atraso real de qualquer mês aparece; mês anterior ao início não", () => {
    const student = makeStudent("s1", "2026-12-13", 10);
    const retroativo = makePayment("p-retro", "s1", 11, 2026, {
      status: "overdue",
      overdueSinceDate: "2026-11-10",
    });

    const { overdueItems } = buildNotificationViews(
      [student],
      [retroativo],
      NOW
    );

    // Só o atraso derivado de dezembro (venceu 13/12, sem registro).
    expect(overdueItems).toHaveLength(1);
    expect(overdueItems[0].dueDate).toBe("2026-12-13");
  });

  it("vencimento de hoje entra em pendingTodayItems", () => {
    const student = makeStudent("s1", "2026-12-01", 20);
    const { overdueItems, pendingTodayItems } = buildNotificationViews(
      [student],
      [],
      NOW
    );
    expect(overdueItems).toEqual([]);
    expect(pendingTodayItems).toHaveLength(1);
    expect(pendingTodayItems[0].dueDate).toBe("2026-12-20");
  });

  it("mês fora do contrato não gera notificação nem atraso", () => {
    const student = makeStudent("s1", "2026-07-01", 10);
    const withContract = student.update({
      contractDurationMonths: 6,
      contractStartDate: "2026-07-01",
    });
    if (!withContract.isSuccess) throw withContract.error;
    const contracted = withContract.value!;
    // Contrato jul–dez/2026; registro de jan/2027 é fora do período.
    const outside = makePayment("p-out", "s1", 1, 2027, {
      status: "overdue",
      overdueSinceDate: "2027-01-10",
    });
    const { overdueItems } = buildNotificationViews(
      [contracted],
      [outside],
      new Date(Date.UTC(2027, 1, 20, 12))
    );
    expect(overdueItems).toEqual([]);

    const { views } = buildMonthView(
      [contracted],
      [outside],
      1,
      2027,
      new Date(Date.UTC(2027, 1, 20, 12))
    );
    expect(views).toHaveLength(1);
    expect(views[0].computedStatus).toBe("outsideContract");
    expect(views[0].inContract).toBe(false);
    expect(views[0].amountDueCents).toBe(20000);
    expect(views[0].daysLate).toBe(0);
  });

  it("registro pago não gera notificação", () => {
    const student = makeStudent("s1", "2026-01-05", 10);
    const paid = makePayment("p1", "s1", 12, 2026, {
      status: "paid",
      paidValueCents: 20000,
      paidAtDate: "2026-12-09",
    });
    const { overdueItems, pendingTodayItems } = buildNotificationViews(
      [student],
      [paid],
      NOW
    );
    expect(overdueItems).toEqual([]);
    expect(pendingTodayItems).toEqual([]);
  });
});

describe("desconto de pontualidade e acerto na visão do mês", () => {
  const lateFee = { mode: "fixed" as const, fixedCents: 2000, percentBps: 200 };
  const BEFORE_DUE = new Date(Date.UTC(2026, 11, 5, 12)); // 05/12/2026

  it("mensalidade em aberto em dia mostra o valor com desconto", () => {
    const student = makeStudent("s1", "2026-01-05", 10);
    const { views } = buildMonthView(
      [student],
      [],
      12,
      2026,
      BEFORE_DUE,
      lateFee,
      2000
    );
    expect(views[0].expectedValueCents).toBe(20000);
    expect(views[0].onTimeDiscountCents).toBe(2000);
    expect(views[0].amountDueCents).toBe(18000);
  });

  it("acerto de rescisão aparece como linha própria no mês do vencimento", () => {
    const student = makeStudent("s1", "2026-01-05", 10);
    const charge = makePayment("acerto-1", "s1", 12, 2026, {
      expectedValueCents: 12000,
      kind: "acerto-rescisao",
      label: "Acerto de rescisão",
      settlement: {
        terminationDate: "2026-11-20",
        usedMonths: 3,
        contractedMonths: 7,
        usedMonthlyCents: 18000,
        chargedMonthlyCents: 14000,
        monthlyDifferenceCents: 4000,
      },
    });
    const { views } = buildMonthView(
      [student],
      [charge],
      12,
      2026,
      BEFORE_DUE,
      lateFee,
      2000
    );
    const settlementView = views.find((view) => view.isSettlementCharge);
    expect(settlementView).toBeDefined();
    expect(settlementView!.expectedValueCents).toBe(12000);
    expect(settlementView!.onTimeDiscountCents).toBe(0);
    expect(settlementView!.amountDueCents).toBe(12000);
    expect(settlementView!.inContract).toBe(true);
    // A mensalidade do mês continua existindo ao lado do acerto.
    expect(views.some((view) => !view.isSettlementCharge)).toBe(true);
  });
});
