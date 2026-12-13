import {
  buildReminderMessage,
  REMINDER_TEMPLATE_TEXTS,
} from "../../../application/whatsapp/paymentReminderTemplates";
import { MonthlyPayment, Student } from "../../entities";
import { GRADES } from "../../../types/entities";

function makeStudent() {
  const result = Student.create({
    id: "s1",
    userId: "user-1",
    classId: "class-1",
    name: "João Silva",
    birthDate: "2015-01-01",
    grade: GRADES[0],
    schoolName: "Escola",
    guardianName: "Maria Silva",
    phone: "11999999999",
    supportStartDate: "2024-01-01",
    monthlyPaymentCents: 20000,
    paymentDay: 10,
  });
  if (!result.isSuccess) throw result.error;
  return result.value!;
}

function makePayment(overrides: Record<string, unknown> = {}) {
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
    ...overrides,
  });
  if (!result.isSuccess) throw result.error;
  return result.value!;
}

describe("paymentReminderTemplates", () => {
  const brl200 = new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(200);

  it("lembrete de 2 dias: template e parâmetros posicionais", () => {
    const message = buildReminderMessage(
      "upcoming",
      makeStudent(),
      makePayment()
    );

    expect(message.template?.name).toBe("lembrete_vencimento_2dias");
    expect(message.template?.languageCode).toBe("pt_BR");
    expect(message.template?.parameters).toEqual([
      "Maria Silva",
      "João Silva",
      brl200,
      "10 de março",
    ]);
    expect(message.body).toBe(
      `Olá, Maria Silva! Passando para lembrar que a mensalidade de João Silva, no valor de ${brl200}, vence em 2 dias, no dia 10 de março. Qualquer dúvida, estamos à disposição!`
    );
  });

  it("vencimento hoje: template e parâmetros", () => {
    const message = buildReminderMessage(
      "dueToday",
      makeStudent(),
      makePayment()
    );

    expect(message.template?.name).toBe("lembrete_vencimento_hoje");
    expect(message.template?.parameters).toEqual([
      "Maria Silva",
      "João Silva",
      brl200,
    ]);
    expect(message.body).toContain("Hoje é o vencimento da mensalidade de João Silva");
  });

  it("atraso: parâmetros incluem dias de atraso e valor atual com multa", () => {
    const now = new Date(Date.UTC(2026, 2, 15, 12));
    const payment = makePayment({
      status: "overdue",
      overdueSinceDate: "2026-03-10",
    });

    const message = buildReminderMessage(
      "overdue",
      makeStudent(),
      payment,
      undefined,
      now
    );

    expect(message.template?.name).toBe("lembrete_atraso");
    expect(message.template?.parameters[2]).toBe("5");
    // amountDue: desconto de pontualidade perdido (multa por mês corrido).
    expect(message.template?.parameters[3]).toBe(
      new Intl.NumberFormat("pt-BR", {
        style: "currency",
        currency: "BRL",
      }).format(payment.amountDue(now))
    );
    expect(message.body).toContain("está atrasada há 5 dia(s)");
  });

  it("respeita nomes de template personalizados do dono", () => {
    const message = buildReminderMessage("overdue", makeStudent(), makePayment(), {
      upcoming: "a",
      dueToday: "b",
      overdue: "cobranca_atraso_v2",
    });

    expect(message.template?.name).toBe("cobranca_atraso_v2");
  });

  it("textos dos templates usam variáveis posicionais sequenciais", () => {
    for (const text of Object.values(REMINDER_TEMPLATE_TEXTS)) {
      const vars = [...text.matchAll(/\{\{(\d+)\}\}/g)].map((m) =>
        Number(m[1])
      );
      expect(vars).toEqual(vars.map((_, i) => i + 1));
      // A Meta não aceita template começando ou terminando com variável.
      expect(text.startsWith("{{")).toBe(false);
      expect(text.endsWith("}}")).toBe(false);
    }
  });
});
