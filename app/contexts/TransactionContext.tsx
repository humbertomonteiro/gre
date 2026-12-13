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

interface TransactionsContextType {
  transactions: Transaction[];
  isLoading: boolean;
  reload: () => void;
}

const TransactionsContext = createContext<TransactionsContextType | undefined>(
  undefined
);

export function TransactionsProvider({ children }: { children: ReactNode }) {
  const { user } = useUser();
  const userId = user?.id ?? null;
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!userId) return;

    const getTransactions = makeGetTransactionsByUserIdUseCase();
    const t = await getTransactions.execute(userId);

    setTransactions(t.isSuccess && t.value ? t.value : []);
    setLoadedFor(userId);
  }, [userId]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!userId) return;
      const getTransactions = makeGetTransactionsByUserIdUseCase();
      const t = await getTransactions.execute(userId);
      if (cancelled) return;
      setTransactions(t.isSuccess && t.value ? t.value : []);
      setLoadedFor(userId);
    })();
    return () => {
      cancelled = true;
    };
  }, [userId]);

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
