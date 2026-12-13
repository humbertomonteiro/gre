import { Transaction } from "../../entities/Transaction";
import { TransactionProps } from "../../../types/entities";
import { TransactionRepository } from "../../../types/repositories";
import { Result, toAppError } from "../../../errors";

export class CreateTransactionUseCase {
  constructor(private readonly transactionRepository: TransactionRepository) {}

  async execute(data: TransactionProps): Promise<Result<Transaction>> {
    // Cria a entidade Transaction
    const transactionOrError = Transaction.create({
      id: crypto.randomUUID(),
      userId: data.userId,
      valueCents: data.valueCents,
      value: data.value,
      type: data.type,
      status: data.status ?? "pending",
      date: data.date,
      description: data.description ?? "",
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    if (!transactionOrError.isSuccess || !transactionOrError.value) {
      return transactionOrError;
    }

    const transaction = transactionOrError.value;

    try {
      await this.transactionRepository.save(transaction);
      return Result.success(transaction);
    } catch (error) {
      return Result.failure(toAppError(error, "Erro ao criar transação"));
    }
  }
}
