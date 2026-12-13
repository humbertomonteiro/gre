import { AppError, Result, toAppError } from "../../../errors";
import { UpdateClassProps } from "../../../types/entities";
import { ClassRepository } from "../../../types/repositories";
import { ClassEntity } from "../../entities";

export class UpdateClassUseCase {
  constructor(private readonly classRepository: ClassRepository) {}

  async execute(
    id: string,
    data: UpdateClassProps
  ): Promise<Result<ClassEntity>> {
    try {
      const classEntity = await this.classRepository.findById(id);
      if (!classEntity) {
        return Result.failure(new AppError("Turma não encontrada", 404));
      }

      const updatedClass = classEntity.update(data);
      if (!updatedClass.isSuccess || !updatedClass.value) {
        return Result.failure(
          updatedClass.error ?? new AppError("Erro ao atualizar turma", 400)
        );
      }

      await this.classRepository.update(id, updatedClass.value.toDTO());
      return Result.success(updatedClass.value);
    } catch (error) {
      return Result.failure(toAppError(error, "Erro ao atualizar turma"));
    }
  }
}
