"use client";

import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { makeAuthProvider } from "@/core/main/factories/auth/makeAuthProvider";
import { makeLoginUserUseCase } from "@/core/main/factories/auth/makeLoginUserUseCase";
import { FirebaseUserRepository } from "@/core/infra/firebase/repositories/FirebaseUserRepository";
import { friendlyErrorMessage } from "@/app/lib/friendlyError";

/** Perfil público do usuário logado (nunca contém credenciais). */
export interface SessionUser {
  id: string;
  name: string;
  email: string;
}

interface AuthContextType {
  user: SessionUser | null;
  /** true até o primeiro estado definitivo da sessão ser conhecido. */
  isLoading: boolean;
  signIn: (email: string, password: string) => Promise<{ error?: string }>;
  signOut: () => Promise<void>;
  resetPassword: (email: string) => Promise<{ error?: string }>;
}

export const UserContext = createContext<AuthContextType | undefined>(
  undefined
);

// Cookie apenas de presença (valor fixo "1") para o proxy decidir
// redirecionamentos de UX. Não carrega token nem prova identidade:
// a barreira real são as regras do Firestore + este guard no cliente.
const SESSION_COOKIE = "gre-session";

function setPresenceCookie() {
  document.cookie = `${SESSION_COOKIE}=1; path=/; max-age=${60 * 60 * 24 * 30}; SameSite=Lax`;
}

function clearPresenceCookie() {
  document.cookie = `${SESSION_COOKIE}=; path=/; max-age=0; SameSite=Lax`;
  // Limpa o cookie legado que carregava o token.
  document.cookie = "auth-token=; path=/; max-age=0; SameSite=Lax";
}

export function UserProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const authRef = useRef(makeAuthProvider());
  const userRepositoryRef = useRef(new FirebaseUserRepository());

  useEffect(() => {
    // Remove resquícios da sessão antiga (DTO + token em localStorage).
    localStorage.removeItem("user");
    localStorage.removeItem("token");

    let active = true;

    const unsubscribe = authRef.current.onAuthStateChanged(
      async (authUser) => {
        if (!authUser) {
          if (active) {
            setUser(null);
            setIsLoading(false);
          }
          clearPresenceCookie();
          return;
        }

        try {
          const profile = await userRepositoryRef.current.findByUid(
            authUser.userId
          );
          if (!active) return;
          setUser({
            id: profile.id,
            name: profile.name,
            email: profile.email,
          });
          setPresenceCookie();
        } catch {
          // Conta sem perfil (ou erro de rede): não mantém meia-sessão.
          if (active) setUser(null);
          clearPresenceCookie();
          await authRef.current.logout().catch(() => undefined);
        } finally {
          if (active) setIsLoading(false);
        }
      }
    );

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const signIn = useCallback(
    async (email: string, password: string): Promise<{ error?: string }> => {
      const loginUser = makeLoginUserUseCase();
      const result = await loginUser.execute({ email, password });

      if (!result.isSuccess || !result.value) {
        return {
          error: friendlyErrorMessage(
            result.error,
            "Erro ao fazer login. Tente novamente."
          ),
        };
      }

      // O onAuthStateChanged popula o usuário; aqui só confirmamos.
      setUser({
        id: result.value.id,
        name: result.value.name,
        email: result.value.email,
      });
      setPresenceCookie();
      return {};
    },
    []
  );

  const signOut = useCallback(async () => {
    setUser(null);
    clearPresenceCookie();
    localStorage.removeItem("user");
    localStorage.removeItem("token");
    await authRef.current.logout();
  }, []);

  const resetPassword = useCallback(
    async (email: string): Promise<{ error?: string }> => {
      try {
        await authRef.current.sendPasswordReset(email);
        return {};
      } catch (error) {
        return {
          error: friendlyErrorMessage(
            error,
            "Não foi possível enviar o e-mail de recuperação."
          ),
        };
      }
    },
    []
  );

  const value: AuthContextType = {
    user,
    isLoading,
    signIn,
    signOut,
    resetPassword,
  };

  return <UserContext.Provider value={value}>{children}</UserContext.Provider>;
}

export const useUser = () => {
  const context = useContext(UserContext);

  if (context === undefined) {
    throw new Error("useUser must be used within a UserProvider");
  }

  return context;
};
