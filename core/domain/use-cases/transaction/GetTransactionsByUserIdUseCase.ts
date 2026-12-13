import { Transaction } from "../../entities";
import { TransactionRepository } from "../../../types/repositories";
import { AppError, Result, toAppError } from "../../../errors";

export class GetTransactionsByUserIdUseCase {
  constructor(private readonly transactionRepository: TransactionRepository) {}

  async execute(userId: string): Promise<Result<Transaction[]>> {
    try {
      const transactions =
        await this.transactionRepository.findByUserId(userId);

      if (!transactions || transactions.length === 0) {
        return Result.failure(
          new AppError("Nenhuma transação encontrada", 404)
        );
      }

      return Result.success(transactions);
    } catch (error) {
      return Result.failure(toAppError(error, "Erro ao buscar transações"));
    }
  }
}
