import { Student } from "../../entities";
import { StudentRepository, StudentProps } from "../../../types/entities";
import { Result, toAppError } from "../../../errors";

export class CreateStudentUseCase {
  constructor(private readonly studentRepository: StudentRepository) {}

  async execute(data: StudentProps): Promise<Result<Student>> {
    const studentOrError = Student.create(data);

    if (!studentOrError.isSuccess || !studentOrError.value) {
      return studentOrError;
    }

    try {
      await this.studentRepository.save(studentOrError.value);
      return Result.success(studentOrError.value);
    } catch (error) {
      return Result.failure(toAppError(error, "Erro ao salvar estudante"));
    }
  }
}
