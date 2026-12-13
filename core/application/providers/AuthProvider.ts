export interface AuthUser {
  userId: string;
  email: string;
}

/**
 * Contrato de autenticação. A implementação real é o Firebase Auth —
 * a sessão é restaurada a partir do estado dele (onAuthStateChanged),
 * nunca de dados gravados manualmente no navegador.
 */
export interface AuthProvider {
  register(email: string, password: string): Promise<{ userId: string }>;
  login(email: string, password: string): Promise<{ userId: string }>;
  logout(): Promise<void>;
  /** Aguarda o primeiro estado definitivo e devolve o usuário atual. */
  getCurrentUser(): Promise<AuthUser | null>;
  /** Assina mudanças de sessão; devolve a função de cancelamento. */
  onAuthStateChanged(
    callback: (user: AuthUser | null) => void
  ): () => void;
  /** Envia o e-mail de redefinição de senha (sem revelar se o e-mail existe). */
  sendPasswordReset(email: string): Promise<void>;
  /** ID token da sessão atual, para chamar rotas de API autenticadas. */
  getIdToken(): Promise<string | null>;
  /** Reautentica com a senha atual (exigido antes de ações destrutivas). */
  reauthenticate(password: string): Promise<void>;
  /** Apaga a conta recém-criada (limpeza quando o cadastro falha no meio). */
  deleteCurrentUser(): Promise<void>;
}
