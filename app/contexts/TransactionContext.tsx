"use client";

import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import { useUser } from "./UserContext";
import { makeGetTransactionsByUserIdUseCase } from "@/core/main/factories/transaction/makeGetTransactionsByUserIdUseCase";
import { Transaction } from "@/core/domain/entities";
import { friendlyErrorMessage } from "@/app/lib/friendlyError";

interface TransactionsContextType {
  transactions: Transaction[];
  isLoading: boolean;
  /** Mensagem amigável do último erro ao carregar (null = sem erro). */
  loadError: string | null;
  reload: () => Promise<void>;
}

const TransactionsContext = createContext<TransactionsContextType | undefined>(
  undefined
);

export function TransactionsProvider({ children }: { children: ReactNode }) {
  const { user } = useUser();
  const userId = user?.id ?? null;
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);

  const applyResult = useCallback(
    (t: Awaited<ReturnType<ReturnType<typeof makeGetTransactionsByUserIdUseCase>["execute"]>>) => {
      if (t.isSuccess && t.value) {
        setLoadError(null);
        setTransactions(t.value);
      } else if (t.error?.statusCode === 404) {
        setLoadError(null);
        setTransactions([]);
      } else {
        setLoadError(
          friendlyErrorMessage(
            t.error,
            "Não foi possível carregar as transações."
          )
        );
      }
    },
    []
  );

  const loadData = useCallback(async () => {
    if (!userId) return;

    const getTransactions = makeGetTransactionsByUserIdUseCase();
    const t = await getTransactions.execute(userId);

    applyResult(t);
    setLoadedFor(userId);
  }, [userId, applyResult]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!userId) return;
      const getTransactions = makeGetTransactionsByUserIdUseCase();
      const t = await getTransactions.execute(userId);
      if (cancelled) return;
      applyResult(t);
      setLoadedFor(userId);
    })();
    return () => {
      cancelled = true;
    };
  }, [userId, applyResult]);

  // Sem sessão (ou trocando de usuário), nada do usuário anterior aparece;
  // o carregamento é derivado de "ainda não carregou para este usuário".
  const isCurrentUserLoaded = userId !== null && loadedFor === userId;
  const visibleTransactions = isCurrentUserLoaded ? transactions : [];
  const isLoading = userId !== null && !isCurrentUserLoaded;

  return (
    <TransactionsContext.Provider
      value={{
        transactions: visibleTransactions,
        isLoading,
        loadError: isCurrentUserLoaded ? loadError : null,
        reload: loadData,
      }}
    >
      {children}
    </TransactionsContext.Provider>
  );
}

export const useTransactions = () => {
  const ctx = useContext(TransactionsContext);
  if (!ctx) {
    throw new Error(
      "useTransactions must be used within a TransactionsProvider"
    );
  }
  return ctx;
};
