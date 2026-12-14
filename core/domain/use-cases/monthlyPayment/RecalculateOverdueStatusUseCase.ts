import { MonthlyPayment, Student } from "../../entities";
import { Result, AppError } from "../../../errors";
import { MonthlyPaymentRepository } from "../../../types/entities";
import {
  compareCivilDates,
  todayCivil,
} from "../../../application/dates/civilDate";
import {
  PricingSettings,
  PricingSettingsReader,
} from "../../../application/pricing/pricing";

/**
 * Transiciona registros "pending" cujo vencimento já passou para "overdue",
 * fixando `overdueSinceDate` (= data civil do vencimento) uma única vez.
 * Nunca altera registros já "overdue" ou "paid" — é isso que faz a multa
 * (calculada a partir de `overdueSinceDate`) acumular corretamente mês a
 * mês. A comparação usa datas civis em America/Fortaleza: no dia do
 * vencimento o pagamento ainda está pendente; atrasa no dia seguinte.
 *
 * Com `studentsById`, registros de competências anteriores ao mês
 * de início do aluno (ou com vencimento anterior ao início) nunca
 * são transicionados — mensalidade não existe antes de o aluno
 * começar, e um registro retroativo indevido não vira atraso.
 */
export class RecalculateOverdueStatusUseCase {
  constructor(
    private readonly repo: MonthlyPaymentRepository,
    private readonly pricingReader?: PricingSettingsReader
  ) {}

  async execute(
    payments: MonthlyPayment[],
    now: Date = new Date(),
    studentsById?: Map<string, Student>
  ): Promise<Result<void>> {
    try {
      const today = todayCivil(now);
      // Calendário letivo pela configuração atual da escola
      // (cache por dono; os pagamentos são de um único dono no cron).
      const pricingCache = new Map<string, PricingSettings | null>();
      const pricingFor = async (
        userId: string
      ): Promise<PricingSettings | null> => {
        if (!this.pricingReader) return null;
        if (!pricingCache.has(userId)) {
          pricingCache.set(
            userId,
            await this.pricingReader.findPricingSettings(userId)
          );
        }
        return pricingCache.get(userId) ?? null;
      };
      for (const payment of payments) {
        if (payment.status !== "pending") continue;

        // Sem mensalidade não há atraso: registros fora da
        // interseção (antes do início do aluno ou fora do período
        // do contrato) nunca são transicionados.
        const student = studentsById?.get(payment.studentId);
        if (student) {
          if (!student.hasStartedByMonth(payment.month, payment.year)) continue;
          // O acerto de rescisão é devido mesmo fora do período do
          // contrato; as mensalidades seguem a interseção.
          if (
            !payment.isSettlementCharge &&
            !student.isMonthInContract(
              payment.month,
              payment.year,
              await pricingFor(payment.userId)
            )
          )
            continue;
          if (compareCivilDates(payment.dueDate, student.supportStartDate) < 0)
            continue;
        }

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
