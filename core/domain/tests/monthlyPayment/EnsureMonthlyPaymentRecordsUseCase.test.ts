import { EnsureMonthlyPaymentRecordsUseCase } from "../../use-cases/monthlyPayment/EnsureMonthlyPaymentRecordsUseCase";
import { MonthlyPayment, Student } from "../../entities";
import { GRADES, MonthlyPaymentRepository } from "../../../types/entities";

function makeStudent(id: string) {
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
    supportStartDate: "2024-01-01",
    monthlyPaymentCents: 20000,
    paymentDay: 10,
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
  findAllByUser: jest.fn(),
  delete: jest.fn(),
};

describe("EnsureMonthlyPaymentRecordsUseCase", () => {
  beforeEach(() => {
    jest.resetAllMocks();
  });

  it("cria um registro pendente para cada aluno sem registro no mês", async () => {
    mockRepo.findByUserAndMonth.mockResolvedValue([]);
    const useCase = new EnsureMonthlyPaymentRecordsUseCase(mockRepo);
    const students = [makeStudent("s1"), makeStudent("s2")];

    const result = await useCase.execute("user-1", students, 3, 2026);

    expect(result.isSuccess).toBe(true);
    expect(mockRepo.save).toHaveBeenCalledTimes(2);
    expect(result.value).toHaveLength(2);
    expect(result.value!.every((p) => p.status === "pending")).toBe(true);
  });

  it("não cria registro duplicado para aluno que já possui registro no mês (idempotente)", async () => {
    const existing = MonthlyPayment.create({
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
    }).value!;

    mockRepo.findByUserAndMonth.mockResolvedValue([existing]);
    const useCase = new EnsureMonthlyPaymentRecordsUseCase(mockRepo);

    const result = await useCase.execute("user-1", [makeStudent("s1")], 3, 2026);

    expect(result.isSuccess).toBe(true);
    expect(mockRepo.save).not.toHaveBeenCalled();
    expect(result.value).toEqual([existing]);
  });
});
