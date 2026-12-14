import { MonthlyPayment, Student } from "../../entities";
import { Result, AppError } from "../../../errors";
import { MonthlyPaymentRepository } from "../../../types/entities";

/**
 * Garante que exista um registro (ao menos "pending") para cada aluno
 * elegível no mês/ano informados. Idempotente: alunos que já têm
 * registro (qualquer status) para o período são ignorados.
 *
 * A elegibilidade é a interseção de dois limites: o aluno já havia
 * começado (`supportStartDate`) E a competência está dentro do
 * período do contrato. Fora dessa interseção nunca existe
 * mensalidade (nem atraso). Registros eventualmente já gravados
 * fora dela são ignorados no retorno (a limpeza dos dados é feita
 * por `scripts/cleanup-retroactive-payments.mjs`).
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
      const eligible = students.filter(
        (s) => s.hasStartedByMonth(month, year) && s.isMonthInContract(month, year)
      );
      const eligibleIds = new Set(eligible.map((s) => s.id));

      const existing = await this.repo.findByUserAndMonth(userId, month, year);
      // Cobranças de acerto não contam como a mensalidade do mês.
      const validExisting = existing.filter(
        (p) => eligibleIds.has(p.studentId) && !p.isSettlementCharge
      );
      const existingStudentIds = new Set(validExisting.map((p) => p.studentId));

      const created: MonthlyPayment[] = [];
      for (const student of eligible) {
        if (existingStudentIds.has(student.id)) continue;

        const dueDate = student.dueDateInMonth(month, year);
        if (!dueDate) continue;

        const installment = student.installmentInfo(month, year);
        const result = MonthlyPayment.create({
          id: crypto.randomUUID(),
          studentId: student.id,
          userId,
          month,
          year,
          dueDay: student.paymentDay,
          dueDate,
          expectedValueCents: student.monthlyPaymentCents,
          installmentIndex: installment?.index,
          installmentTotal: installment?.total,
          status: "pending",
          createdAt: new Date(),
        });
        if (!result.isSuccess || !result.value) continue;

        await this.repo.save(result.value);
        created.push(result.value);
      }

      return Result.success([...validExisting, ...created]);
    } catch (e: unknown) {
      const msg =
        e instanceof Error ? e.message : "Erro ao garantir registros de pagamento";
      return Result.failure(new AppError(msg, 500));
    }
  }
}
