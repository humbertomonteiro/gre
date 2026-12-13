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
import { FirebasePricingSettingsRepository } from "@/core/infra/firebase/repositories/FirebasePricingSettingsRepository";
import {
  defaultPricingSettings,
  normalizePricingSettings,
  PricingSettings,
} from "@/core/application/pricing/pricing";
import { friendlyErrorMessage } from "@/app/lib/friendlyError";
import { useUser } from "./UserContext";

interface PricingSettingsContextType {
  /** Tabelas vigentes (padrões da escola enquanto não houver documento salvo). */
  settings: PricingSettings;
  isLoading: boolean;
  loadError: string | null;
  refresh: () => Promise<void>;
  save: (settings: PricingSettings) => Promise<{ error?: string }>;
}

const PricingSettingsContext = createContext<
  PricingSettingsContextType | undefined
>(undefined);

export function PricingSettingsProvider({ children }: { children: ReactNode }) {
  const { user } = useUser();
  const userId = user?.id ?? null;
  const repositoryRef = useRef(new FirebasePricingSettingsRepository());
  const [loaded, setLoaded] = useState<{
    userId: string;
    settings: PricingSettings;
  } | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!userId) return;
    try {
      const settings = await repositoryRef.current.get(userId);
      setLoaded({ userId, settings });
      setLoadError(null);
    } catch (error) {
      setLoadError(
        friendlyErrorMessage(
          error,
          "Não foi possível carregar as tabelas de preços."
        )
      );
      setLoaded({ userId, settings: defaultPricingSettings(userId) });
    }
  }, [userId]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!userId) return;
      try {
        const settings = await repositoryRef.current.get(userId);
        if (cancelled) return;
        setLoaded({ userId, settings });
        setLoadError(null);
      } catch (error) {
        if (cancelled) return;
        setLoadError(
          friendlyErrorMessage(
            error,
            "Não foi possível carregar as tabelas de preços."
          )
        );
        setLoaded({ userId, settings: defaultPricingSettings(userId) });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const save = useCallback(
    async (next: PricingSettings): Promise<{ error?: string }> => {
      if (!userId) return { error: "Sua sessão expirou. Faça login novamente." };
      try {
        const saved = await repositoryRef.current.save(
          normalizePricingSettings(next, userId)
        );
        setLoaded({ userId, settings: saved });
        setLoadError(null);
        return {};
      } catch (error) {
        return {
          error: friendlyErrorMessage(
            error,
            "Não foi possível salvar as tabelas de preços. Tente novamente."
          ),
        };
      }
    },
    [userId]
  );

  const settings =
    loaded && loaded.userId === userId
      ? loaded.settings
      : defaultPricingSettings(userId ?? "");

  return (
    <PricingSettingsContext.Provider
      value={{
        settings,
        isLoading: userId !== null && loaded?.userId !== userId,
        loadError: loaded?.userId === userId ? loadError : null,
        refresh,
        save,
      }}
    >
      {children}
    </PricingSettingsContext.Provider>
  );
}

export const usePricingSettings = () => {
  const context = useContext(PricingSettingsContext);
  if (context === undefined) {
    throw new Error(
      "usePricingSettings must be used within a PricingSettingsProvider"
    );
  }
  return context;
};
