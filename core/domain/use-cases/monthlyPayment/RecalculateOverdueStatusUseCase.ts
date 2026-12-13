import { differenceInCalendarDays } from "date-fns";
import { MonthlyPayment } from "../../entities";
import { Result, AppError } from "../../../errors";
import { MonthlyPaymentRepository } from "../../../types/entities";

/**
 * Transiciona registros "pending" cujo vencimento já passou para "overdue",
 * fixando `overdueSince` (= data do vencimento) uma única vez. Nunca altera
 * registros já "overdue" ou "paid" — é isso que faz a multa (calculada a
 * partir de `overdueSince`) acumular corretamente mês a mês.
 */
export class RecalculateOverdueStatusUseCase {
  constructor(private readonly repo: MonthlyPaymentRepository) {}

  async execute(
    payments: MonthlyPayment[],
    now: Date = new Date()
  ): Promise<Result<void>> {
    try {
      for (const payment of payments) {
        if (payment.status !== "pending") continue;

        const dueDate = new Date(payment.year, payment.month - 1, payment.dueDay);
        if (differenceInCalendarDays(now, dueDate) <= 0) continue;

        await this.repo.update(payment.id, {
          status: "overdue",
          overdueSince: dueDate,
        });
      }
      return Result.success(undefined);
    } catch (e: unknown) {
      const msg =
        e instanceof Error ? e.message : "Erro ao recalcular pagamentos atrasados";
      return Result.failure(new AppError(msg, 500));
    }
  }
}
