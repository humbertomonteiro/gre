import { SendPaymentRemindersUseCase } from "../../use-cases/monthlyPayment/SendPaymentRemindersUseCase";
import { MonthlyPayment, Student } from "../../entities";
import { GRADES, MonthlyPaymentRepository } from "../../../types/entities";
import { WhatsAppProvider } from "../../../application/providers/WhatsAppProvider";

function makeStudent(id: string) {
  const result = Student.create({
    id,
    userId: "user-1",
    classId: "class-1",
    name: "Aluno Teste",
    birthDate: new Date("2015-01-01"),
    grade: GRADES[0],
    schoolName: "Escola",
    guardianName: "Responsável",
    phone: "11999999999",
    supportStartDate: new Date("2024-01-01"),
    monthlyPayment: 200,
    paymentDay: 10,
  });
  if (!result.isSuccess) throw result.error;
  return result.value!;
}

function makeOverduePayment(overrides: Record<string, unknown> = {}) {
  const result = MonthlyPayment.create({
    id: "p1",
    studentId: "s1",
    userId: "user-1",
    month: 3,
    year: 2026,
    dueDay: 10,
    expectedValue: 200,
    status: "overdue",
    overdueSince: new Date(2026, 2, 10),
    createdAt: new Date(),
    ...overrides,
  });
  if (!result.isSuccess) throw result.error;
  return result.value!;
}

const mockRepo: jest.Mocked<MonthlyPaymentRepository> = {
  save: jest.fn(),
  update: jest.fn(),
  findByUserAndMonth: jest.fn(),
  findOverdueByUser: jest.fn(),
  findByStudent: jest.fn(),
  delete: jest.fn(),
};

const mockWhatsApp: jest.Mocked<WhatsAppProvider> = {
  sendMessage: jest.fn(),
};

describe("SendPaymentRemindersUseCase", () => {
  beforeEach(() => {
    jest.resetAllMocks();
  });

  it("envia o lembrete de atraso e registra o envio", async () => {
    const now = new Date(2026, 2, 15);
    const payment = makeOverduePayment();
    const student = makeStudent("s1");
    mockWhatsApp.sendMessage.mockResolvedValue({ success: true });

    const useCase = new SendPaymentRemindersUseCase(mockRepo, mockWhatsApp);
    const result = await useCase.execute([payment], new Map([["s1", student]]), now);

    expect(result.isSuccess).toBe(true);
    expect(result.value?.sent).toBe(1);
    expect(mockWhatsApp.sendMessage).toHaveBeenCalledTimes(1);
    expect(mockWhatsApp.sendMessage).toHaveBeenCalledWith(
      expect.objectContaining({ to: student.phone })
    );
    expect(mockRepo.update).toHaveBeenCalledWith("p1", {
      reminders: { lastOverdueReminderDate: "2026-03-15" },
    });
  });

  it("não reenvia o lembrete de atraso no mesmo dia (idempotência)", async () => {
    const now = new Date(2026, 2, 15);
    const payment = makeOverduePayment({
      reminders: { lastOverdueReminderDate: "2026-03-15" },
    });
    const student = makeStudent("s1");

    const useCase = new SendPaymentRemindersUseCase(mockRepo, mockWhatsApp);
    const result = await useCase.execute([payment], new Map([["s1", student]]), now);

    expect(result.isSuccess).toBe(true);
    expect(result.value?.sent).toBe(0);
    expect(mockWhatsApp.sendMessage).not.toHaveBeenCalled();
    expect(mockRepo.update).not.toHaveBeenCalled();
  });

  it("não envia (e não quebra) quando não há aluno correspondente ao pagamento", async () => {
    const now = new Date(2026, 2, 15);
    const payment = makeOverduePayment();

    const useCase = new SendPaymentRemindersUseCase(mockRepo, mockWhatsApp);
    const result = await useCase.execute([payment], new Map(), now);

    expect(result.isSuccess).toBe(true);
    expect(result.value?.sent).toBe(0);
    expect(mockWhatsApp.sendMessage).not.toHaveBeenCalled();
  });
});
