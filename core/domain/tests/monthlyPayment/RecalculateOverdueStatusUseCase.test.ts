import { RecalculateOverdueStatusUseCase } from "../../use-cases/monthlyPayment/RecalculateOverdueStatusUseCase";
import { MonthlyPayment } from "../../entities";
import { MonthlyPaymentProps, MonthlyPaymentRepository } from "../../../types/entities";

function makePayment(overrides: Partial<MonthlyPaymentProps> = {}) {
  const props: MonthlyPaymentProps = {
    id: "p1",
    studentId: "s1",
    userId: "user-1",
    month: 3,
    year: 2026,
    dueDay: 10,
    expectedValue: 200,
    status: "pending",
    createdAt: new Date(),
    ...overrides,
  };
  const result = MonthlyPayment.create(props);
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

describe("RecalculateOverdueStatusUseCase", () => {
  beforeEach(() => {
    jest.resetAllMocks();
  });

  it("transiciona pending para overdue quando o vencimento já passou, fixando overdueSince", async () => {
    const payment = makePayment({ dueDay: 10 });
    const now = new Date(2026, 2, 15); // venceu dia 10/03, hoje é 15/03

    const useCase = new RecalculateOverdueStatusUseCase(mockRepo);
    await useCase.execute([payment], now);

    expect(mockRepo.update).toHaveBeenCalledTimes(1);
    expect(mockRepo.update).toHaveBeenCalledWith("p1", {
      status: "overdue",
      overdueSince: new Date(2026, 2, 10),
    });
  });

  it("não altera pagamento pending cujo vencimento ainda não chegou (nem no próprio dia)", async () => {
    const aindaNaoVenceu = makePayment({ dueDay: 20 });
    const venceHoje = makePayment({ id: "p2", dueDay: 15 });
    const now = new Date(2026, 2, 15);

    const useCase = new RecalculateOverdueStatusUseCase(mockRepo);
    await useCase.execute([aindaNaoVenceu, venceHoje], now);

    expect(mockRepo.update).not.toHaveBeenCalled();
  });

  it("nunca altera pagamentos já 'paid' ou já 'overdue' (preserva overdueSince fixado)", async () => {
    const paid = makePayment({ status: "paid", paidValue: 200, paidAt: new Date() });
    const overdue = makePayment({
      id: "p2",
      status: "overdue",
      overdueSince: new Date(2026, 0, 1),
    });
    const now = new Date(2026, 2, 15);

    const useCase = new RecalculateOverdueStatusUseCase(mockRepo);
    await useCase.execute([paid, overdue], now);

    expect(mockRepo.update).not.toHaveBeenCalled();
  });
});
