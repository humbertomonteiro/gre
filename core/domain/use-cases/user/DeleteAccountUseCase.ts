import { Result, toAppError } from "../../../errors";

/** Porta de eliminação dos dados do dono (implementada com o Admin SDK). */
export interface AccountDataEraser {
  /** Apaga todos os documentos do dono; devolve a contagem por coleção. */
  deleteAllUserData(uid: string): Promise<Record<string, number>>;
}

/** Porta de eliminação do usuário de autenticação. */
export interface AuthUserEraser {
  deleteUser(uid: string): Promise<void>;
}

export interface DeleteAccountResult {
  deletedByCollection: Record<string, number>;
}

/**
 * Exclui a conta do professor e todos os dados dele (LGPD —
 * eliminação, art. 18, VI). Só apaga os dados do `uid` autenticado
 * (a rota deriva o uid do ID token verificado; nunca do corpo da
 * requisição). Ordem: dados primeiro, usuário do Auth por último —
 * se a eliminação dos dados falhar no meio, a conta continua
 * acessível e a operação pode ser repetida.
 */
export class DeleteAccountUseCase {
  constructor(
    private readonly accountData: AccountDataEraser,
    private readonly authUsers: AuthUserEraser
  ) {}

  async execute(uid: string): Promise<Result<DeleteAccountResult>> {
    try {
      const deletedByCollection =
        await this.accountData.deleteAllUserData(uid);
      await this.authUsers.deleteUser(uid);
      return Result.success({ deletedByCollection });
    } catch (error) {
      return Result.failure(toAppError(error, "Erro ao excluir a conta"));
    }
  }
}
