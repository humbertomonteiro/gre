import { MonthlyPayment, Student } from "../../entities";
import { dueDateFor } from "../../../application/dates/civilDate";
import { Result, AppError } from "../../../errors";
import { MonthlyPaymentRepository } from "../../../types/entities";

/**
 * Garante que exista um registro (ao menos "pending") para cada aluno no
 * mês/ano informados. Idempotente: alunos que já têm registro (qualquer
 * status) para o período são ignorados.
 */
export class EnsureMonthlyPaymentRecordsUseCase {
  constructor(private readonly repo: MonthlyPaymentRepository) {}

  async execute(
    userId: string,
    students: Student[],
    month: number,
    year: number
  ): Promise<Result<MonthlyPayment[]>> {
    try {
      const existing = await this.repo.findByUserAndMonth(userId, month, year);
      const existingStudentIds = new Set(existing.map((p) => p.studentId));

      const created: MonthlyPayment[] = [];
      for (const student of students) {
        if (existingStudentIds.has(student.id)) continue;

        const result = MonthlyPayment.create({
          id: crypto.randomUUID(),
          studentId: student.id,
          userId,
          month,
          year,
          dueDay: student.paymentDay,
          dueDate: dueDateFor(year, month, student.paymentDay),
          expectedValueCents: student.monthlyPaymentCents,
          status: "pending",
          createdAt: new Date(),
        });
        if (!result.isSuccess || !result.value) continue;

        await this.repo.save(result.value);
        created.push(result.value);
      }

      return Result.success([...existing, ...created]);
    } catch (e: unknown) {
      const msg =
        e instanceof Error ? e.message : "Erro ao garantir registros de pagamento";
      return Result.failure(new AppError(msg, 500));
    }
  }
}
