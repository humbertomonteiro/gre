import { MonthlyPayment } from "../../entities/MonthlyPayment";
import { Student } from "../../entities/Student";
import { Transaction } from "../../entities/Transaction";
import { formatCents } from "../../../application/money/money";
import {
  MonthlyPaymentProps,
  StudentProps,
  TransactionProps,
} from "../../../types/entities";

/**
 * Leitura compatível da transição para centavos/datas civis:
 * documentos legados (decimais + timestamps) e documentos novos
 * (centavos + datas civis) produzem os mesmos valores exibidos.
 */
describe("compatibilidade legado ↔ centavos/datas civis", () => {
  const baseStudent: Omit<StudentProps, "monthlyPaymentCents" | "birthDate" | "supportStartDate"> = {
    id: "aluno-1",
    userId: "dono-1",
    classId: "turma-1",
    name: "João Silva",
    grade: "Quinto Ano",
    schoolName: "Escola Municipal",
    guardianName: "Maria Silva",
    phone: "85999990000",
    paymentDay: 10,
    createdAt: new Date("2026-01-05T12:00:00Z"),
  };

  it("aluno legado (monthlyPayment decimal + timestamps) exibe o mesmo valor", () => {
    const legacy = Student.create({
      ...baseStudent,
      monthlyPaymentCents: undefined as unknown as number,
      monthlyPayment: 199.9,
      birthDate: new Date("2015-06-10T12:00:00Z") as unknown as string,
      supportStartDate: new Date("2024-01-01T12:00:00Z") as unknown as string,
    } as StudentProps);
    expect(legacy.isSuccess).toBe(true);
    const student = legacy.value!;
    expect(student.monthlyPaymentCents).toBe(19990);
    expect(formatCents(student.monthlyPaymentCents)).toBe(
      formatCents(19990)
    );
    expect(student.birthDate).toBe("2015-06-10");
    expect(student.supportStartDate).toBe("2024-01-01");
    // Dual-write: o DTO carrega os dois formatos sincronizados.
    const dto = student.toDTO();
    expect(dto.monthlyPaymentCents).toBe(19990);
    expect(dto.monthlyPayment).toBe(199.9);
  });

  it("aluno novo (centavos) prevalece sobre legado divergente", () => {
    const created = Student.create({
      ...baseStudent,
      monthlyPaymentCents: 25000,
      monthlyPayment: 199.9,
      birthDate: "2015-06-10",
      supportStartDate: "2024-01-01",
    });
    expect(created.isSuccess).toBe(true);
    expect(created.value!.monthlyPaymentCents).toBe(25000);
    expect(created.value!.toDTO().monthlyPayment).toBe(250);
  });

  it("mensalidade legada sem dueDate deriva o vencimento civil com clamp", () => {
    const legacy = MonthlyPayment.create({
      id: "mp-1",
      studentId: "aluno-1",
      userId: "dono-1",
      month: 2,
      year: 2026,
      dueDay: 31,
      expectedValue: 200,
      status: "pending",
      createdAt: new Date("2026-02-01T12:00:00Z"),
    } as unknown as MonthlyPaymentProps);
    expect(legacy.isSuccess).toBe(true);
    const payment = legacy.value!;
    expect(payment.expectedValueCents).toBe(20000);
    expect(payment.dueDate).toBe("2026-02-28");
  });

  it("mensalidade legada com overdueSince timestamp normaliza para civil", () => {
    const legacy = MonthlyPayment.create({
      id: "mp-2",
      studentId: "aluno-1",
      userId: "dono-1",
      month: 3,
      year: 2026,
      dueDay: 10,
      expectedValue: 200,
      status: "overdue",
      overdueSince: new Date("2026-03-10T12:00:00Z"),
      createdAt: new Date("2026-03-01T12:00:00Z"),
    } as unknown as MonthlyPaymentProps);
    expect(legacy.isSuccess).toBe(true);
    const payment = legacy.value!;
    expect(payment.overdueSinceDate).toBe("2026-03-10");
    expect(payment.daysLate(new Date("2026-03-15T12:00:00Z"))).toBe(5);
    expect(payment.amountDueCents(new Date("2026-03-15T12:00:00Z"))).toBe(22000);
  });

  it("transação legada (value decimal + date timestamp) exibe o mesmo valor", () => {
    const legacy = Transaction.create({
      id: "tx-1",
      userId: "dono-1",
      value: 123.45,
      type: "income",
      status: "paid",
      date: new Date("2026-03-15T12:00:00Z"),
      description: "Mensalidade",
      createdAt: new Date("2026-03-15T12:00:00Z"),
    } as unknown as TransactionProps);
    expect(legacy.isSuccess).toBe(true);
    const tx = legacy.value!;
    expect(tx.valueCents).toBe(12345);
    expect(tx.date).toBe("2026-03-15");
    expect(tx.toDTO().value).toBe(123.45);
  });

  it("multa em centavos: +R$ 20,00 por mês corrido, sem frações", () => {
    expect(MonthlyPayment.calculateAmountDueCents(20000, 0)).toBe(20000);
    expect(MonthlyPayment.calculateAmountDueCents(20000, 1)).toBe(22000);
    expect(MonthlyPayment.calculateAmountDueCents(19990, 3)).toBe(25990);
    // Legado decimal continua consistente.
    expect(MonthlyPayment.calculateAmountDue(199.9, 3)).toBe(259.9);
  });

  it("lembrete '2 dias antes' atravessa a virada do mês", () => {
    const payment = MonthlyPayment.create({
      id: "mp-3",
      studentId: "aluno-1",
      userId: "dono-1",
      month: 4,
      year: 2026,
      dueDay: 1,
      dueDate: "2026-04-01",
      expectedValueCents: 20000,
      status: "pending",
      createdAt: new Date("2026-03-01T12:00:00Z"),
    }).value!;
    // 30/03 está 2 dias antes de 01/04.
    expect(
      payment.determineReminderType(new Date("2026-03-30T12:00:00Z"))
    ).toBe("upcoming");
    expect(
      payment.determineReminderType(new Date("2026-03-31T12:00:00Z"))
    ).toBeNull();
    expect(
      payment.determineReminderType(new Date("2026-04-01T12:00:00Z"))
    ).toBe("dueToday");
  });

  it("vencimento dia 31 em fevereiro: lembrete usa o dia clampado", () => {
    const payment = MonthlyPayment.create({
      id: "mp-4",
      studentId: "aluno-1",
      userId: "dono-1",
      month: 2,
      year: 2026,
      dueDay: 31,
      dueDate: "2026-02-31", // inconsistente de propósito: é recalculado
      expectedValueCents: 20000,
      status: "pending",
      createdAt: new Date("2026-02-01T12:00:00Z"),
    }).value!;
    expect(payment.dueDate).toBe("2026-02-28");
    expect(
      payment.determineReminderType(new Date("2026-02-26T12:00:00Z"))
    ).toBe("upcoming");
    expect(
      payment.determineReminderType(new Date("2026-02-28T12:00:00Z"))
    ).toBe("dueToday");
  });

  it("normalizeUpdate sincroniza centavos e legado em updates parciais", () => {    const normalized = MonthlyPayment.normalizeUpdate({
      status: "paid",
      paidValueCents: 18050,
      paidAtDate: "2026-03-12",
    });
    expect(normalized.paidValue).toBe(180.5);
    expect(normalized.paidAt?.toISOString()).toBe("2026-03-12T12:00:00.000Z");

    const fromLegacy = MonthlyPayment.normalizeUpdate({ paidValue: 180.5 });
    expect(fromLegacy.paidValueCents).toBe(18050);
  });

  it("DTOs normalizados não carregam chaves undefined (Admin SDK rejeita)", () => {
    const payment = MonthlyPayment.create({
      id: "mp-5",
      studentId: "aluno-1",
      userId: "dono-1",
      month: 12,
      year: 2026,
      dueDay: 31,
      dueDate: "2026-12-31",
      expectedValueCents: 19990,
      status: "pending",
      createdAt: new Date("2026-12-01T12:00:00Z"),
    }).value!;
    const dto = payment.toDTO();
    expect(Object.values(dto).every((v) => v !== undefined)).toBe(true);
    expect("paidValueCents" in dto).toBe(false);
    expect("paidAtDate" in dto).toBe(false);

    const update = MonthlyPayment.normalizeUpdate({
      status: "overdue",
      overdueSinceDate: "2026-12-31",
      paidValueCents: undefined,
    });
    expect(Object.values(update).every((v) => v !== undefined)).toBe(true);
  });
});
