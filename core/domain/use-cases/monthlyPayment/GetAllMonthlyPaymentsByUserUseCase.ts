import { MonthlyPayment } from "../../entities";
import { Result, AppError } from "../../../errors";
import { MonthlyPaymentRepository } from "../../../types/entities";

/**
 * Todas as mensalidades do dono, de todas as competências.
 * Usado pelas notificações (atrasos reais de qualquer mês),
 * que não dependem do mês navegado na tela financeira.
 */
export class GetAllMonthlyPaymentsByUserUseCase {
  constructor(private readonly repo: MonthlyPaymentRepository) {}

  async execute(userId: string): Promise<Result<MonthlyPayment[]>> {
    try {
      const payments = await this.repo.findAllByUser(userId);
      return Result.success(payments);
    } catch (e: unknown) {
      const msg =
        e instanceof Error ? e.message : "Erro ao buscar pagamentos";
      return Result.failure(new AppError(msg, 500));
    }
  }
}
