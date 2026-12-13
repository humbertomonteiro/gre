import { MonthlyPayment } from "../../entities";
import { Result, AppError } from "../../../errors";
import { MonthlyPaymentRepository } from "../../../types/entities";

export class GetPaymentHistoryByStudentUseCase {
  constructor(private readonly repo: MonthlyPaymentRepository) {}

  async execute(
    studentId: string,
    userId: string
  ): Promise<Result<MonthlyPayment[]>> {
    try {
      const payments = await this.repo.findByStudent(studentId, userId);
      const sorted = [...payments].sort((a, b) =>
        a.year !== b.year ? b.year - a.year : b.month - a.month
      );
      return Result.success(sorted);
    } catch (e: unknown) {
      const msg =
        e instanceof Error ? e.message : "Erro ao buscar histórico de pagamentos";
      return Result.failure(new AppError(msg, 500));
    }
  }
}
