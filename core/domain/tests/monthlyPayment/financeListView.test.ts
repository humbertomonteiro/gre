import { buildMonthView } from "../../../../app/contexts/monthlyPaymentView";
import {
  filterFinanceViews,
  financeStatusCounts,
  matchesStudentSearch,
  normalizeSearchText,
  summarizeFinanceMonth,
} from "../../../../app/contexts/financeListView";
import { MonthlyPayment, Student } from "../../entities";
import { GRADES } from "../../../types/entities";

function makeStudent(
  id: string,
  name: string,
  overrides: Partial<Parameters<typeof Student.create>[0]> = {}
) {
  const result = Student.create({
    id,
    userId: "user-1",
    classId: "turma-a",
    name,
    birthDate: "2015-01-01",
    grade: GRADES[0],
    schoolName: "Escola",
    guardianName: "Responsável",
    phone: "11999999999",
    supportStartDate: "2026-12-01",
    monthlyPaymentCents: 20000,
    paymentDay: 10,
    ...overrides,
  });
  if (!result.isSuccess) throw result.error;
  return result.value!;
}

function makePayment(
  id: string,
  studentId: string,
  overrides: Partial<Parameters<typeof MonthlyPayment.create>[0]> = {}
) {
  const result = MonthlyPayment.create({
    id,
    studentId,
    userId: "user-1",
    month: 12,
    year: 2026,
    dueDay: 10,
    dueDate: "2026-12-10",
    expectedValueCents: 20000,
    status: "pending",
    createdAt: new Date(),
    ...overrides,
  });
  if (!result.isSuccess) throw result.error;
  return result.value!;
}

const NOW = new Date(Date.UTC(2026, 11, 20, 12)); // 20/12/2026

function decemberViews() {
  const joao = makeStudent("s1", "João Pedro Almeida");
  const maria = makeStudent("s2", "Maria Clara Souza", {
    classId: "turma-b",
    paymentDay: 25,
  });
  const ana = makeStudent("s3", "Ana Beatriz Lima", { paymentDay: 5 });
  const payments = [
    // João: pago em dia com desconto de R$ 20.
    makePayment("p1", "s1", {
      status: "paid",
      paidValueCents: 18000,
      paidAtDate: "2026-12-09",
      discountCents: 2000,
      paymentMethod: "pix",
    }),
    // Ana: atrasada (venceu dia 5, hoje é 20).
    makePayment("p3", "s3", { dueDay: 5, dueDate: "2026-12-05" }),
    // Ana: taxa de cancelamento em aberto.
    makePayment("p4", "s3", {
      dueDay: 15,
      dueDate: "2026-12-15",
      expectedValueCents: 12000,
      kind: "acerto-rescisao",
      label: "Taxa de cancelamento",
      settlement: {
        terminationDate: "2026-12-10",
        usedMonths: 3,
        contractedMonths: 7,
        usedMonthlyCents: 18000,
        chargedMonthlyCents: 14000,
        monthlyDifferenceCents: 4000,
        rule: "tabela",
        amountCents: 12000,
      },
    }),
  ];
  return buildMonthView([joao, maria, ana], payments, 12, 2026, NOW, undefined, 2000)
    .views;
}

describe("busca de alunos", () => {
  it("ignora acentos e caixa", () => {
    expect(normalizeSearchText("João Pedro")).toBe("joao pedro");
    expect(matchesStudentSearch("João Pedro Almeida", "joao")).toBe(true);
    expect(matchesStudentSearch("João Pedro Almeida", "ALMEIDA")).toBe(true);
    expect(matchesStudentSearch("Maria Clara Souza", "clara souza")).toBe(true);
    expect(matchesStudentSearch("Maria Clara Souza", "pedro")).toBe(false);
  });

  it("busca vazia casa com todos", () => {
    expect(matchesStudentSearch("Ana", "  ")).toBe(true);
  });
});

describe("filterFinanceViews", () => {
  const views = decemberViews();

  it("busca por sobrenome encontra o aluno", () => {
    const result = filterFinanceViews(views, {
      query: "almeida",
      status: "all",
      classId: null,
      sort: "vencimento",
    });
    expect(result.map((v) => v.student.id)).toEqual(["s1"]);
  });

  it("filtra por status, incluindo taxa de cancelamento", () => {
    const overdue = filterFinanceViews(views, {
      query: "",
      status: "overdue",
      classId: null,
      sort: "vencimento",
    });
    // Ana atrasada na mensalidade e na taxa (venceu dia 15).
    expect(overdue).toHaveLength(2);
    expect(overdue.every((v) => v.student.id === "s3")).toBe(true);

    const acertos = filterFinanceViews(views, {
      query: "",
      status: "acerto",
      classId: null,
      sort: "vencimento",
    });
    expect(acertos).toHaveLength(1);
    expect(acertos[0].isSettlementCharge).toBe(true);
  });

  it("filtra por turma", () => {
    const result = filterFinanceViews(views, {
      query: "",
      status: "all",
      classId: "turma-b",
      sort: "nome",
    });
    expect(result.map((v) => v.student.id)).toEqual(["s2"]);
  });

  it("combina busca + status + turma", () => {
    const result = filterFinanceViews(views, {
      query: "ana",
      status: "overdue",
      classId: "turma-a",
      sort: "vencimento",
    });
    expect(result).toHaveLength(2);
    const none = filterFinanceViews(views, {
      query: "ana",
      status: "paid",
      classId: null,
      sort: "vencimento",
    });
    expect(none).toEqual([]);
  });

  it("ordena por vencimento, nome e maior valor", () => {
    const byDue = filterFinanceViews(views, {
      query: "",
      status: "all",
      classId: null,
      sort: "vencimento",
    });
    expect(byDue[0].student.id).toBe("s3"); // vence dia 5

    const byName = filterFinanceViews(views, {
      query: "",
      status: "all",
      classId: null,
      sort: "nome",
    });
    expect(byName.map((v) => v.student.name)).toEqual([
      "Ana Beatriz Lima",
      "Ana Beatriz Lima",
      "João Pedro Almeida",
      "Maria Clara Souza",
    ]);

    const byValue = filterFinanceViews(views, {
      query: "",
      status: "all",
      classId: null,
      sort: "valor",
    });
    // Maior valor devido primeiro (Ana atrasada com multa).
    expect(byValue[0].student.id).toBe("s3");
    expect(byValue[0].amountDueCents).toBeGreaterThan(
      byValue[byValue.length - 1].amountDueCents
    );
  });
});

describe("resumo e contagens do mês", () => {
  const views = decemberViews();

  it("soma previsto, recebido, aberto, atrasado e descontos", () => {
    const summary = summarizeFinanceMonth(views);
    // Previsto: 3 mensalidades de R$ 200 + taxa de R$ 120.
    expect(summary.previstoCents).toBe(72000);
    expect(summary.recebidoCents).toBe(18000);
    expect(summary.descontosCents).toBe(2000);
    // Maria pendente em dia: R$ 180 com desconto.
    expect(summary.abertoCents).toBe(18000);
    // Ana: mensalidade R$ 200 + multa R$ 20; taxa R$ 120 + multa R$ 20.
    expect(summary.atrasadoCents).toBe(36000);
    expect(summary.atrasadosCount).toBe(2);
  });

  it("contagens por status batem com a lista", () => {
    const counts = financeStatusCounts(views);
    expect(counts.all).toBe(4);
    expect(counts.paid).toBe(1);
    expect(counts.pending).toBe(1);
    expect(counts.overdue).toBe(2);
    expect(counts.acerto).toBe(1);
    expect(counts.future).toBe(0);
  });
});
