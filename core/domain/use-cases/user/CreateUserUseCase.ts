import { User } from "../../entities";
import { UserRepository } from "../../../types/repositories";
import { Result, toAppError } from "../../../errors";
import { AuthProvider } from "../../../application/providers/AuthProvider";

interface CreateUserRequest {
  name: string;
  email: string;
  password: string;
}

/**
 * Cadastro: cria a conta no Firebase Auth (único lugar onde a senha
 * existe) e grava apenas o perfil (nome/e-mail) no Firestore.
 * Nenhum hash de senha é gerado ou persistido pelo app.
 */
export class CreateUserUseCase {
  constructor(
    private readonly userRepository: UserRepository,
    private readonly auth: AuthProvider
  ) {}

  async execute(data: CreateUserRequest): Promise<Result<User>> {
    // Valida antes de criar a conta no Auth para não deixar órfãos.
    const validationError = User.validateProps({
      name: data.name,
      email: data.email,
    });
    if (validationError) return Result.failure(validationError);

    let authUserId: string | null = null;

    try {
      const authResult = await this.auth.register(data.email, data.password);
      authUserId = authResult.userId;

      const userOrError = User.create({
        id: authResult.userId,
        name: data.name,
        email: data.email,
      });

      if (!userOrError.isSuccess || !userOrError.value) {
        await this.cleanupAuthUser();
        return userOrError;
      }

      await this.userRepository.save(userOrError.value);
      return Result.success(userOrError.value);
    } catch (error) {
      // Se a conta foi criada no Auth mas o perfil não salvou,
      // remove a conta para o cadastro poder ser tentado de novo.
      if (authUserId) await this.cleanupAuthUser();
      return Result.failure(toAppError(error, "Erro ao criar usuário"));
    }
  }

  private async cleanupAuthUser(): Promise<void> {
    try {
      await this.auth.deleteCurrentUser();
    } catch {
      // Limpeza é best-effort; o erro original é o que importa.
      await this.auth.logout().catch(() => undefined);
    }
  }
}
