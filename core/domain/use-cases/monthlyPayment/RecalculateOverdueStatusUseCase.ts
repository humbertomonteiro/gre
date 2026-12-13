import { MonthlyPayment } from "../../entities";
import { Result, AppError } from "../../../errors";
import { MonthlyPaymentRepository } from "../../../types/entities";
import {
  compareCivilDates,
  todayCivil,
} from "../../../application/dates/civilDate";

/**
 * Transiciona registros "pending" cujo vencimento já passou para "overdue",
 * fixando `overdueSinceDate` (= data civil do vencimento) uma única vez.
 * Nunca altera registros já "overdue" ou "paid" — é isso que faz a multa
 * (calculada a partir de `overdueSinceDate`) acumular corretamente mês a
 * mês. A comparação usa datas civis em America/Fortaleza: no dia do
 * vencimento o pagamento ainda está pendente; atrasa no dia seguinte.
 */
export class RecalculateOverdueStatusUseCase {
  constructor(private readonly repo: MonthlyPaymentRepository) {}

  async execute(
    payments: MonthlyPayment[],
    now: Date = new Date()
  ): Promise<Result<void>> {
    try {
      const today = todayCivil(now);
      for (const payment of payments) {
        if (payment.status !== "pending") continue;

        if (compareCivilDates(today, payment.dueDate) <= 0) continue;

        await this.repo.update(payment.id, {
          status: "overdue",
          overdueSinceDate: payment.dueDate,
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
