import {
  AuthProvider,
  AuthUser,
} from "../../../application/providers/AuthProvider";
import { AppError } from "@/core/errors";
import { auth } from "../config";
import {
  createUserWithEmailAndPassword,
  deleteUser,
  EmailAuthProvider,
  onAuthStateChanged,
  reauthenticateWithCredential,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  User as FirebaseUser,
} from "firebase/auth";

/** Traduz erros do Firebase Auth para mensagens seguras em pt-BR. */
function mapAuthError(error: unknown): AppError {
  const code =
    typeof error === "object" && error !== null && "code" in error
      ? String((error as { code: unknown }).code)
      : "";

  switch (code) {
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
      // Não revela se o problema é o e-mail ou a senha.
      return new AppError("E-mail ou senha incorretos.", 401);
    case "auth/email-already-in-use":
      return new AppError("Este e-mail já está cadastrado.", 409);
    case "auth/weak-password":
      return new AppError("A senha deve ter pelo menos 6 caracteres.", 400);
    case "auth/invalid-email":
      return new AppError("E-mail inválido.", 400);
    case "auth/too-many-requests":
      return new AppError(
        "Muitas tentativas. Aguarde alguns minutos e tente novamente.",
        429
      );
    case "auth/network-request-failed":
      return new AppError(
        "Falha de conexão. Verifique sua internet e tente novamente.",
        503
      );
    default:
      return new AppError(
        "Não foi possível concluir a autenticação. Tente novamente.",
        500
      );
  }
}

function toAuthUser(user: FirebaseUser): AuthUser {
  return { userId: user.uid, email: user.email ?? "" };
}

export class FirebaseAuthProvider implements AuthProvider {
  async register(email: string, password: string) {
    try {
      const { user } = await createUserWithEmailAndPassword(
        auth,
        email,
        password
      );
      return { userId: user.uid };
    } catch (error) {
      throw mapAuthError(error);
    }
  }

  async login(email: string, password: string) {
    try {
      const { user } = await signInWithEmailAndPassword(auth, email, password);
      return { userId: user.uid };
    } catch (error) {
      throw mapAuthError(error);
    }
  }

  async logout() {
    await signOut(auth);
  }

  async getCurrentUser(): Promise<AuthUser | null> {
    // auth.currentUser pode ser null enquanto a sessão ainda restaura;
    // aguardar o primeiro evento evita o "bounce" para o login no F5.
    return new Promise((resolve) => {
      const unsubscribe = onAuthStateChanged(auth, (user) => {
        unsubscribe();
        resolve(user ? toAuthUser(user) : null);
      });
    });
  }

  onAuthStateChanged(callback: (user: AuthUser | null) => void) {
    return onAuthStateChanged(auth, (user) => {
      callback(user ? toAuthUser(user) : null);
    });
  }

  async sendPasswordReset(email: string) {
    try {
      await sendPasswordResetEmail(auth, email);
    } catch (error) {
      const code =
        typeof error === "object" && error !== null && "code" in error
          ? String((error as { code: unknown }).code)
          : "";
      // Não revela se o e-mail está cadastrado.
      if (code === "auth/user-not-found") return;
      throw mapAuthError(error);
    }
  }

  async getIdToken(): Promise<string | null> {
    if (!auth.currentUser) return null;
    return auth.currentUser.getIdToken();
  }

  async reauthenticate(password: string): Promise<void> {
    const user = auth.currentUser;
    if (!user?.email) {
      throw new AppError("Sessão expirada. Faça login novamente.", 401);
    }
    try {
      const credential = EmailAuthProvider.credential(user.email, password);
      await reauthenticateWithCredential(user, credential);
    } catch (error) {
      throw mapAuthError(error);
    }
  }

  async deleteCurrentUser() {
    if (auth.currentUser) {
      await deleteUser(auth.currentUser);
    }
  }
}
