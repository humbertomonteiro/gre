import { Student, MonthlyPayment } from "../../entities";
import { GRADES } from "../../../types/entities";
import {
  buildDueTodayReminderEmail,
  buildGuardianNoticeEmail,
  buildOverdueReminderEmail,
  buildUpcomingReminderEmail,
} from "../../../application/email/paymentReminderEmailTemplates";

function makeStudent(overrides: Record<string, unknown> = {}) {
  const result = Student.create({
    id: "s1",
    userId: "user-1",
    classId: "class-1",
    name: "Ana Clara",
    birthDate: "2015-01-01",
    grade: GRADES[0],
    schoolName: "Escola",
    guardianName: "Maria Clara",
    phone: "11999999999",
    supportStartDate: "2024-01-01",
    monthlyPaymentCents: 20000,
    paymentDay: 10,
    ...overrides,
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

describe("templates de e-mail de cobrança", () => {
  it("upcoming: assunto, valor em pt-BR e data por extenso", () => {
    const email = buildUpcomingReminderEmail(makeStudent(), makePayment());

    expect(email.subject).toContain("Ana Clara");
    expect(email.subject).toContain("vence em 2 dias");
    expect(email.text).toMatch(/R\$\s200,00/);
    expect(email.text).toContain("10 de março de 2026");
    expect(email.html).toMatch(/R\$\s200,00/);
    expect(email.text).toContain("remoção");
  });

  it("dueToday: menciona o vencimento de hoje e o desconto", () => {
    const email = buildDueTodayReminderEmail(makeStudent(), makePayment());

    expect(email.subject).toContain("vencimento");
    expect(email.text).toContain("Hoje é o vencimento");
    expect(email.text).toContain("desconto de pontualidade");
  });

  it("overdue: valor atualizado com multa e dias de atraso", () => {
    const payment = makePayment({
      status: "overdue",
      overdueSinceDate: "2026-03-10",
    });
    const email = buildOverdueReminderEmail(
      makeStudent(),
      payment,
      new Date(Date.UTC(2026, 2, 15, 12))
    );

    // 5 dias de atraso, 1 mês corrido → 200 + 20 = 220.
    expect(email.text).toContain("5 dias");
    expect(email.text).toMatch(/R\$\s220,00/);
    expect(email.text).toMatch(/R\$\s200,00/);
    expect(email.subject).toContain("em atraso");
  });

  it("escapa HTML vindo dos nomes cadastrados", () => {
    const student = makeStudent({ name: "Ana <script>alert(1)</script>" });
    const email = buildUpcomingReminderEmail(student, makePayment());

    expect(email.html).not.toContain("<script>alert(1)</script>");
    expect(email.html).toContain("&lt;script&gt;");
  });

  it("aviso genérico: assunto livre, parágrafos por linha e rodapé", () => {
    const email = buildGuardianNoticeEmail(makeStudent(), {
      subject: "Reunião de responsáveis",
      body: "Teremos reunião na sexta-feira.\nTragam a caderneta do aluno.",
    });

    expect(email.subject).toBe("Reunião de responsáveis");
    expect(email.text).toContain("Olá, Maria Clara!");
    expect(email.text).toContain("Teremos reunião na sexta-feira.");
    expect(email.html).toContain("Tragam a caderneta do aluno.");
    expect(email.text).toContain("GRE — Gerenciador de Reforço Escolar");
  });
});
