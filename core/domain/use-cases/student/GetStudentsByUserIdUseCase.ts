import { Student } from "../../entities";
import { StudentRepository } from "../../../types/repositories";
import { AppError, Result, toAppError } from "../../../errors";

export class GetStudentsByUserIdUseCase {
  constructor(private readonly studentRepository: StudentRepository) {}

  async execute(userId: string): Promise<Result<Student[]>> {
    try {
      const students = await this.studentRepository.findByUserId(userId);

      if (!students || students.length === 0) {
        return Result.failure(new AppError("Nenhum estudante encontrado", 404));
      }

      return Result.success(students);
    } catch (error) {
      return Result.failure(toAppError(error, "Erro ao buscar estudantes"));
    }
  }
}
