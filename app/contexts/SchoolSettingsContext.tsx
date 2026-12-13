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
import { FirebaseSchoolSettingsRepository } from "@/core/infra/firebase/repositories/FirebaseSchoolSettingsRepository";
import {
  normalizeSchoolSettings,
  SchoolSettings,
} from "@/core/types/entities/schoolSettingsTypes";
import { friendlyErrorMessage } from "@/app/lib/friendlyError";
import { useUser } from "./UserContext";

interface SchoolSettingsContextType {
  /** Configuração salva (null = ainda não configurada). */
  settings: SchoolSettings | null;
  /** true enquanto a primeira carga (deste usuário) não terminou. */
  isLoading: boolean;
  /** Mensagem amigável do último erro ao carregar (null = sem erro). */
  loadError: string | null;
  refresh: () => Promise<void>;
  save: (settings: SchoolSettings) => Promise<{ error?: string }>;
}

const SchoolSettingsContext = createContext<
  SchoolSettingsContextType | undefined
>(undefined);

export function SchoolSettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<SchoolSettings | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const repositoryRef = useRef(new FirebaseSchoolSettingsRepository());
  const { user } = useUser();
  const userId = user?.id ?? null;

  const refresh = useCallback(async () => {
    if (!userId) return;
    try {
      const loaded = await repositoryRef.current.get(userId);
      setLoadError(null);
      setSettings(loaded);
    } catch (error) {
      setLoadError(
        friendlyErrorMessage(
          error,
          "Não foi possível carregar os dados da escola."
        )
      );
    }
    setLoadedFor(userId);
  }, [userId]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!userId) return;
      try {
        const loaded = await repositoryRef.current.get(userId);
        if (cancelled) return;
        setLoadError(null);
        setSettings(loaded);
      } catch (error) {
        if (cancelled) return;
        setLoadError(
          friendlyErrorMessage(
            error,
            "Não foi possível carregar os dados da escola."
          )
        );
      }
      if (!cancelled) setLoadedFor(userId);
    })();
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const save = useCallback(
    async (next: SchoolSettings): Promise<{ error?: string }> => {
      if (!userId) return { error: "Sua sessão expirou. Faça login novamente." };
      const normalized = normalizeSchoolSettings(
        { ...next, updatedAt: new Date() },
        userId
      );
      try {
        await repositoryRef.current.save(normalized);
        setSettings(normalized);
        setLoadError(null);
        return {};
      } catch (error) {
        return {
          error: friendlyErrorMessage(
            error,
            "Não foi possível salvar os dados da escola. Tente novamente."
          ),
        };
      }
    },
    [userId]
  );

  // Sem sessão (ou trocando de usuário), nada do usuário anterior aparece.
  const isCurrentUserLoaded = userId !== null && loadedFor === userId;

  const value: SchoolSettingsContextType = {
    settings: isCurrentUserLoaded ? settings : null,
    isLoading: userId !== null && !isCurrentUserLoaded,
    loadError: isCurrentUserLoaded ? loadError : null,
    refresh,
    save,
  };

  return (
    <SchoolSettingsContext.Provider value={value}>
      {children}
    </SchoolSettingsContext.Provider>
  );
}

export const useSchoolSettings = () => {
  const context = useContext(SchoolSettingsContext);
  if (context === undefined) {
    throw new Error(
      "useSchoolSettings must be used within a SchoolSettingsProvider"
    );
  }
  return context;
};
