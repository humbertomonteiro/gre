import { EnsureMonthlyPaymentRecordsUseCase } from "../../use-cases/monthlyPayment/EnsureMonthlyPaymentRecordsUseCase";
import { MonthlyPayment, Student } from "../../entities";
import { GRADES, MonthlyPaymentRepository } from "../../../types/entities";

function makeStudent(id: string, supportStartDate = "2024-01-01", paymentDay = 10) {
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
    supportStartDate,
    monthlyPaymentCents: 20000,
    paymentDay,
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

  it("não cria registro para mês anterior ao início do aluno (regressão do bug)", async () => {
    mockRepo.findByUserAndMonth.mockResolvedValue([]);
    const useCase = new EnsureMonthlyPaymentRecordsUseCase(mockRepo);
    const alunoDezembro = makeStudent("s1", "2026-12-13");

    const result = await useCase.execute("user-1", [alunoDezembro], 11, 2026);

    expect(result.isSuccess).toBe(true);
    expect(mockRepo.save).not.toHaveBeenCalled();
    expect(result.value).toEqual([]);
  });

  it("ignora registro retroativo já gravado para mês anterior ao início", async () => {
    const retroativo = MonthlyPayment.create({
      id: "p-retro",
      studentId: "s1",
      userId: "user-1",
      month: 11,
      year: 2026,
      dueDay: 10,
      dueDate: "2026-11-10",
      expectedValueCents: 20000,
      status: "overdue",
      overdueSinceDate: "2026-11-10",
      createdAt: new Date(),
    }).value!;
    mockRepo.findByUserAndMonth.mockResolvedValue([retroativo]);
    const useCase = new EnsureMonthlyPaymentRecordsUseCase(mockRepo);

    const result = await useCase.execute(
      "user-1",
      [makeStudent("s1", "2026-12-13")],
      11,
      2026
    );

    expect(result.isSuccess).toBe(true);
    expect(result.value).toEqual([]);
    expect(mockRepo.save).not.toHaveBeenCalled();
  });

  it("no mês de início após o dia de vencimento, vence no dia de início", async () => {
    mockRepo.findByUserAndMonth.mockResolvedValue([]);
    const useCase = new EnsureMonthlyPaymentRecordsUseCase(mockRepo);

    const result = await useCase.execute(
      "user-1",
      [makeStudent("s1", "2026-12-13", 10)],
      12,
      2026
    );

    expect(result.isSuccess).toBe(true);
    expect(result.value).toHaveLength(1);
    expect(result.value![0].dueDate).toBe("2026-12-13");
    expect(result.value![0].status).toBe("pending");
  });

  it("virada de ano: aluno de dezembro ganha registro em janeiro seguinte", async () => {
    mockRepo.findByUserAndMonth.mockResolvedValue([]);
    const useCase = new EnsureMonthlyPaymentRecordsUseCase(mockRepo);

    const result = await useCase.execute(
      "user-1",
      [makeStudent("s1", "2026-12-13", 10)],
      1,
      2027
    );

    expect(result.value).toHaveLength(1);
    expect(result.value![0].dueDate).toBe("2027-01-10");
  });

  it("pré-matrícula: nenhum registro antes do mês de início; o primeiro nasce no mês de início", async () => {
    mockRepo.findByUserAndMonth.mockResolvedValue([]);
    const useCase = new EnsureMonthlyPaymentRecordsUseCase(mockRepo);
    const aluno2027 = makeStudent("s2027", "2027-01-05", 10);

    const december = await useCase.execute("user-1", [aluno2027], 12, 2026);
    expect(december.isSuccess).toBe(true);
    expect(december.value).toEqual([]);
    expect(mockRepo.save).not.toHaveBeenCalled();

    const january = await useCase.execute("user-1", [aluno2027], 1, 2027);
    expect(january.value).toHaveLength(1);
    expect(january.value![0].dueDate).toBe("2027-01-10");
    expect(january.value![0].status).toBe("pending");
  });
});
