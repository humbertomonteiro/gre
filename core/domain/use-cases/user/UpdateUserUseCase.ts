import { AppError, Result, toAppError } from "../../../errors";
import { UpdateUserProps } from "../../../types/entities";
import { UserRepository } from "../../../types/repositories";

export class UpdateUserUseCase {
  constructor(private readonly userRepository: UserRepository) {}

  async execute(uid: string, updates: UpdateUserProps) {
    let user;
    try {
      user = await this.userRepository.findByUid(uid);
    } catch (error) {
      return Result.failure(toAppError(error, "Erro ao atualizar usuário"));
    }

    if (!user) {
      return Result.failure(new AppError("Usuário não encontrado", 404));
    }

    const userUpdated = user.update(updates);
    if (!userUpdated.isSuccess || !userUpdated.value) {
      return Result.failure(
        userUpdated.error ?? new AppError("Erro ao atualizar usuário", 400)
      );
    }

    try {
      await this.userRepository.update(uid, userUpdated.value.toDTO());
      return Result.success(userUpdated.value);
    } catch (error) {
      return Result.failure(toAppError(error, "Erro ao atualizar usuário"));
    }
  }
}
