import { AppError, Result, toAppError } from "../../../errors";
import { Transaction } from "../../entities";
import { UpdateTransactionProps } from "../../../types/entities";
import { TransactionRepository } from "../../../types/repositories";

export class UpdateTransactionUseCase {
  constructor(private readonly transactionRepository: TransactionRepository) {}

  async execute(
    id: string,
    updates: UpdateTransactionProps
  ): Promise<Result<Transaction>> {
    const transaction = await this.transactionRepository.findById(id);

    if (!transaction) {
      return Result.failure(new AppError("Transação não encontrada", 404));
    }

    const transactionUpdated = transaction.update(updates);
    if (!transactionUpdated.isSuccess || !transactionUpdated.value) {
      return Result.failure(
        transactionUpdated.error ??
          new AppError("Erro ao atualizar transação", 400)
      );
    }

    try {
      await this.transactionRepository.update(
        id,
        transactionUpdated.value.toDTO()
      );
      return Result.success(transactionUpdated.value);
    } catch (error) {
      return Result.failure(toAppError(error, "Erro ao atualizar transação"));
    }
  }
}
