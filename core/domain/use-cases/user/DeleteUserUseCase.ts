import { AppError, Result, toAppError } from "../../../errors";
import { UserRepository } from "../../../types/repositories";

export class DeleteUserUseCase {
  constructor(private readonly userRepository: UserRepository) {}

  async execute(uid: string) {
    let user;
    try {
      user = await this.userRepository.findByUid(uid);
    } catch (error) {
      return Result.failure(toAppError(error, "Erro ao tentar deletar"));
    }

    if (!user) {
      return Result.failure(new AppError("Usuário não encontrado", 404));
    }

    try {
      await this.userRepository.delete(uid);
      return Result.success("Deleted successfully");
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return Result.failure(new AppError(`Erro ao tentar deletar: ${message}`));
    }
  }
}
