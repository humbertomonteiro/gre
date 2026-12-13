import { EnsureMonthlyPaymentRecordsUseCase } from "../../use-cases/monthlyPayment/EnsureMonthlyPaymentRecordsUseCase";
import { RecalculateOverdueStatusUseCase } from "../../use-cases/monthlyPayment/RecalculateOverdueStatusUseCase";
import { SendPaymentRemindersUseCase } from "../../use-cases/monthlyPayment/SendPaymentRemindersUseCase";
import { MonthlyPayment, Student } from "../../entities";
import { GRADES, MonthlyPaymentRepository } from "../../../types/entities";
import { WhatsAppChannelResolver } from "../../../application/whatsapp/whatsappSettings";

function makeStudent(id: string, overrides = {}) {
  const result = Student.create({
    id,
    userId: "user-1",
    classId: "class-1",
    name: "Aluno Teste",
    birthDate: "2015-01-01",
    grade: GRADES[0],
    schoolName: "Escola",
    guardianName: "Responsável",
    phone: "11999999999",
    supportStartDate: "2026-12-13",
    monthlyPaymentCents: 20000,
    paymentDay: 10,
    contractDurationMonths: 6,
    contractStartDate: "2026-12-13",
    ...overrides,
  });
  if (!result.isSuccess) throw result.error;
  return result.value!;
}

function makePayment(studentId: string, month: number, year: number) {
  return MonthlyPayment.create({
    id: `p-${studentId}-${month}-${year}`,
    studentId,
    userId: "user-1",
    month,
    year,
    dueDay: 10,
    dueDate: `${year}-${String(month).padStart(2, "0")}-10`,
    expectedValueCents: 20000,
    status: "pending",
    createdAt: new Date(),
  }).value!;
}

const mockRepo: jest.Mocked<MonthlyPaymentRepository> = {
  save: jest.fn(),
  update: jest.fn(),
  findByUserAndMonth: jest.fn(),
  findOverdueByUser: jest.fn(),
  findByStudent: jest.fn(),
  findAllByUser: jest.fn(),
  delete: jest.fn(),
};

describe("Financeiro baseado no contrato", () => {
  beforeEach(() => {
    jest.resetAllMocks();
  });

  it("não gera mensalidade fora do período do contrato", async () => {
    mockRepo.findByUserAndMonth.mockResolvedValue([]);
    const useCase = new EnsureMonthlyPaymentRecordsUseCase(mockRepo);
    const student = makeStudent("s1"); // contrato: dez/2026 a jun/2027

    const outside = await useCase.execute("user-1", [student], 7, 2027);
    expect(outside.isSuccess).toBe(true);
    expect(outside.value).toHaveLength(0);
    expect(mockRepo.save).not.toHaveBeenCalled();

    const inside = await useCase.execute("user-1", [student], 6, 2027);
    expect(inside.value).toHaveLength(1);
    expect(mockRepo.save).toHaveBeenCalledTimes(1);
  });

  it("ignora registro legado fora do contrato no retorno", async () => {
    const legacy = makePayment("s1", 7, 2027);
    mockRepo.findByUserAndMonth.mockResolvedValue([legacy]);
    const useCase = new EnsureMonthlyPaymentRecordsUseCase(mockRepo);

    const result = await useCase.execute("user-1", [makeStudent("s1")], 7, 2027);
    expect(result.value).toHaveLength(0);
    expect(mockRepo.save).not.toHaveBeenCalled();
  });

  it("contrato rescindido não gera cobrança após o mês da rescisão", async () => {
    mockRepo.findByUserAndMonth.mockResolvedValue([]);
    const useCase = new EnsureMonthlyPaymentRecordsUseCase(mockRepo);
    const student = makeStudent("s1").terminateContract("2027-02-15").value!;

    const feb = await useCase.execute("user-1", [student], 2, 2027);
    expect(feb.value).toHaveLength(1);

    const mar = await useCase.execute("user-1", [student], 3, 2027);
    expect(mar.value).toHaveLength(0);
  });

  it("recálculo de atraso não transiciona mês fora do contrato", async () => {
    const useCase = new RecalculateOverdueStatusUseCase(mockRepo);
    const student = makeStudent("s1");
    const outsidePayment = makePayment("s1", 7, 2027);
    const insidePayment = makePayment("s1", 6, 2027);
    const now = new Date("2027-08-01T12:00:00Z");

    await useCase.execute(
      [outsidePayment, insidePayment],
      now,
      new Map([[student.id, student]])
    );

    expect(mockRepo.update).toHaveBeenCalledTimes(1);
    expect(mockRepo.update).toHaveBeenCalledWith(insidePayment.id, {
      status: "overdue",
      overdueSinceDate: "2027-06-10",
    });
  });

  it("lembretes não são enviados para mês fora do contrato", async () => {
    const resolver: WhatsAppChannelResolver = {
      resolveForOwner: jest.fn(),
    } as unknown as WhatsAppChannelResolver;
    const useCase = new SendPaymentRemindersUseCase(mockRepo, resolver);
    const student = makeStudent("s1", {
      guardianWhatsappConsent: { granted: true, at: "2026-12-01T00:00:00Z" },
    });
    const outsidePayment = MonthlyPayment.create({
      id: "p-out",
      studentId: "s1",
      userId: "user-1",
      month: 7,
      year: 2027,
      dueDay: 10,
      dueDate: "2027-07-10",
      expectedValueCents: 20000,
      status: "overdue",
      overdueSinceDate: "2027-07-10",
      createdAt: new Date(),
    }).value!;

    const result = await useCase.execute(
      [outsidePayment],
      new Map([[student.id, student]]),
      new Date("2027-07-15T12:00:00Z")
    );

    expect(result.isSuccess).toBe(true);
    expect(result.value!.sent).toBe(0);
    expect(result.value!.skipped).toEqual([
      expect.objectContaining({ reason: "fora-do-contrato" }),
    ]);
    expect(resolver.resolveForOwner).not.toHaveBeenCalled();
  });
});
