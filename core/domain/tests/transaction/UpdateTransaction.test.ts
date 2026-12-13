import { UpdateTransactionUseCase } from "../../use-cases/transaction/UpdateTransactionUseCase";
import { Transaction } from "../../entities";
import { AppError } from "../../../errors";
import { TransactionRepository } from "../../../types/repositories";

const mockTransactionRepository: jest.Mocked<TransactionRepository> = {
  save: jest.fn(),
  findByUserId: jest.fn(),
  update: jest.fn(),
  findById: jest.fn(),
  delete: jest.fn(),
};

describe("UpdateTransactionUseCase", () => {
  let useCase: UpdateTransactionUseCase;
  let transaction: Transaction;

  beforeEach(() => {
    jest.resetAllMocks();
    useCase = new UpdateTransactionUseCase(mockTransactionRepository);

    const transactionResult = Transaction.create({
      id: "tx-1",
      userId: "user-1",
      valueCents: 10000,
      type: "income",
      status: "pending",
      date: "2026-03-15",
      description: "Mensalidade",
    });

    transaction = transactionResult.value!;
  });

  it("deve atualizar uma transação com sucesso", async () => {
    mockTransactionRepository.findById.mockResolvedValue(transaction);
    mockTransactionRepository.update.mockResolvedValue(undefined);

    const result = await useCase.execute("tx-1", { valueCents: 15000 });

    expect(result.isSuccess).toBe(true);
    expect(result.value?.value).toBe(150);
    expect(mockTransactionRepository.update).toHaveBeenCalledWith(
      "tx-1",
      expect.objectContaining({ id: "tx-1", valueCents: 15000 })
    );
  });

  it("deve retornar erro se a transação não for encontrada", async () => {
    mockTransactionRepository.findById.mockResolvedValue(null);

    const result = await useCase.execute("invalid-id", { valueCents: 20000 });

    expect(result.isSuccess).toBe(false);
    expect(result.error).toBeInstanceOf(AppError);
    expect(result.error?.message).toBe("Transação não encontrada");
    expect(mockTransactionRepository.update).not.toHaveBeenCalled();
  });

  it("deve retornar erro se a validação falhar ao atualizar", async () => {
    mockTransactionRepository.findById.mockResolvedValue(transaction);

    const result = await useCase.execute("tx-1", { valueCents: 0 });

    expect(result.isSuccess).toBe(false);
    expect(result.error).toBeInstanceOf(AppError);
    expect(result.error?.message).toBe("O valor deve ser maior que zero");
    expect(mockTransactionRepository.update).not.toHaveBeenCalled();
  });

  it("deve retornar erro se o repositório lançar uma exceção", async () => {
    mockTransactionRepository.findById.mockResolvedValue(transaction);
    mockTransactionRepository.update.mockRejectedValue(
      new Error("Erro no banco de dados")
    );

    const result = await useCase.execute("tx-1", { valueCents: 20000 });

    expect(result.isSuccess).toBe(false);
    expect(result.error).toBeInstanceOf(AppError);
    expect(result.error?.message).toBe("Erro no banco de dados");
  });
});
