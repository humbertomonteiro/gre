"use client";

import { useCallback, useState } from "react";
import { MonthlyPaymentProps } from "@/core/types/entities";
import { makeGetPaymentHistoryByStudentUseCase } from "@/core/main/factories/monthlyPayment/makeGetPaymentHistoryByStudentUseCase";
import { useUser } from "./UserContext";
import { friendlyErrorMessage } from "@/app/lib/friendlyError";
import { CivilDate } from "@/core/application/dates/civilDate";

export function usePaymentHistory() {
  const { user } = useUser();
  const userId = user?.id ?? null;
  const [history, setHistory] = useState<MonthlyPaymentProps[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadHistory = useCallback(
    async (studentId: string, supportStartDate?: CivilDate) => {
      if (!userId) return;
      setIsLoading(true);
      setLoadError(null);
      try {
        const uc = makeGetPaymentHistoryByStudentUseCase();
        const result = await uc.execute(studentId, userId, supportStartDate);
        if (result.isSuccess && result.value) {
          setHistory(result.value.map((p) => p.toDTO()));
        } else if (result.error?.statusCode === 404) {
          setHistory([]);
        } else {
          setHistory([]);
          setLoadError(
            friendlyErrorMessage(
              result.error,
              "Não foi possível carregar o histórico de pagamentos."
            )
          );
        }
      } catch (error) {
        setHistory([]);
        setLoadError(
          friendlyErrorMessage(
            error,
            "Não foi possível carregar o histórico de pagamentos."
          )
        );
      } finally {
        setIsLoading(false);
      }
    },
    [userId]
  );

  return { history, isLoading, loadError, loadHistory };
}
