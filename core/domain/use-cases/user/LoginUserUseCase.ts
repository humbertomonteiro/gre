import { UserRepository } from "../../../types/repositories";
import { AppError, Result, toAppError } from "../../../errors";
import { AuthProvider } from "../../../application/providers/AuthProvider";
import { User } from "../../entities";

interface LoginRequest {
  email: string;
  password: string;
}

/**
 * Login: autentica no Firebase Auth e carrega o perfil pelo UID
 * (nunca por busca de e-mail, que as regras do Firestore não permitem).
 */
export class LoginUserUseCase {
  constructor(
    private readonly userRepository: UserRepository,
    private readonly auth: AuthProvider
  ) {}

  async execute({
    email,
    password,
  }: LoginRequest): Promise<Result<User>> {
    try {
      const authResult = await this.auth.login(email, password);

      try {
        const user = await this.userRepository.findByUid(authResult.userId);
        return Result.success(user);
      } catch (error) {
        // Conta no Auth sem perfil no Firestore: encerra a sessão
        // para não deixar o app num estado meio-autenticado.
        await this.auth.logout().catch(() => undefined);
        if (error instanceof AppError && error.statusCode === 404) {
          return Result.failure(
            new AppError("Perfil de usuário não encontrado.", 404)
          );
        }
        throw error;
      }
    } catch (error) {
      return Result.failure(toAppError(error, "Erro ao realizar login"));
    }
  }
}
