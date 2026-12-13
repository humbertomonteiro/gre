import { Result, AppError, toAppError } from "../../../errors";
import {
  MonthlyPaymentRepository,
  NoteRepository,
  StudentRepository,
} from "../../../types/entities";

/**
 * Exclui o aluno e tudo que pertence a ele (anotações e
 * mensalidades), para não restarem dados órfãos do menor no banco
 * (LGPD — eliminação). A ordem importa: primeiro os dependentes,
 * por último o aluno; se algo falhar no meio, repetir a exclusão
 * conclui o restante.
 */
export class DeleteStudentUseCase {
  constructor(
    private readonly studentRepository: StudentRepository,
    private readonly noteRepository: NoteRepository,
    private readonly monthlyPaymentRepository: MonthlyPaymentRepository
  ) {}

  async execute(id: string): Promise<Result<void>> {
    try {
      const student = await this.studentRepository.findById(id);
      if (!student) {
        return Result.failure(new AppError("Estudante não encontrado", 404));
      }

      const notes = await this.noteRepository.findByStudentId(
        id,
        student.userId
      );
      for (const note of notes) {
        await this.noteRepository.delete(note.id);
      }

      const payments = await this.monthlyPaymentRepository.findByStudent(
        id,
        student.userId
      );
      for (const payment of payments) {
        await this.monthlyPaymentRepository.delete(payment.id);
      }

      await this.studentRepository.delete(id);
      return Result.success(undefined);
    } catch (error: unknown) {
      return Result.failure(toAppError(error, "Erro ao deletar estudante"));
    }
  }
}
