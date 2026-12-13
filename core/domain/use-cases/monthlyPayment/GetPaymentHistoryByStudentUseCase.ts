import { MonthlyPayment } from "../../entities";
import { Result, AppError } from "../../../errors";
import { MonthlyPaymentRepository } from "../../../types/entities";
import {
  CivilDate,
  isMonthBeforeStart,
} from "../../../application/dates/civilDate";

export class GetPaymentHistoryByStudentUseCase {
  constructor(private readonly repo: MonthlyPaymentRepository) {}

  async execute(
    studentId: string,
    userId: string,
    supportStartDate?: CivilDate
  ): Promise<Result<MonthlyPayment[]>> {
    try {
      const payments = await this.repo.findByStudent(studentId, userId);
      // Registros de competências anteriores ao início do aluno
      // são inválidos (mensalidade não existia) e ficam fora do
      // histórico exibido.
      const valid = supportStartDate
        ? payments.filter(
            (p) => !isMonthBeforeStart(supportStartDate, p.month, p.year)
          )
        : payments;
      const sorted = [...valid].sort((a, b) =>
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
