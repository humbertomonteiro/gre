import { GetPaymentHistoryByStudentUseCase } from "../../use-cases/monthlyPayment/GetPaymentHistoryByStudentUseCase";
import { MonthlyPayment } from "../../entities";
import { MonthlyPaymentRepository } from "../../../types/entities";

function makePayment(id: string, month: number, year: number) {
  const result = MonthlyPayment.create({
    id,
    studentId: "s1",
    userId: "user-1",
    month,
    year,
    dueDay: 10,
    dueDate: "2026-03-10",
    expectedValueCents: 20000,
    status: "pending",
    createdAt: new Date(),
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

describe("GetPaymentHistoryByStudentUseCase", () => {
  beforeEach(() => {
    jest.resetAllMocks();
  });

  it("retorna o histórico do aluno ordenado do mais recente para o mais antigo", async () => {
    const jan = makePayment("p-jan", 1, 2026);
    const dec = makePayment("p-dec", 12, 2025);
    const mar = makePayment("p-mar", 3, 2026);
    mockRepo.findByStudent.mockResolvedValue([jan, dec, mar]);

    const useCase = new GetPaymentHistoryByStudentUseCase(mockRepo);
    const result = await useCase.execute("s1", "u1");

    expect(mockRepo.findByStudent).toHaveBeenCalledWith("s1", "u1");

    expect(result.isSuccess).toBe(true);
    expect(result.value!.map((p) => p.id)).toEqual(["p-mar", "p-jan", "p-dec"]);
  });

  it("com supportStartDate, exclui registros anteriores ao início do aluno", async () => {
    const nov = makePayment("p-nov", 11, 2026);
    const dec = makePayment("p-dec", 12, 2026);
    const jan = makePayment("p-jan", 1, 2027);
    mockRepo.findByStudent.mockResolvedValue([nov, dec, jan]);

    const useCase = new GetPaymentHistoryByStudentUseCase(mockRepo);
    const result = await useCase.execute("s1", "u1", "2026-12-13");

    expect(result.isSuccess).toBe(true);
    expect(result.value!.map((p) => p.id)).toEqual(["p-jan", "p-dec"]);
  });
});
