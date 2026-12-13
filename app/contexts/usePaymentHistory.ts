"use client";

import { useCallback, useState } from "react";
import { MonthlyPaymentProps } from "@/core/types/entities";
import { makeGetPaymentHistoryByStudentUseCase } from "@/core/main/factories/monthlyPayment/makeGetPaymentHistoryByStudentUseCase";
import { useUser } from "./UserContext";

export function usePaymentHistory() {
  const { user } = useUser();
  const [history, setHistory] = useState<MonthlyPaymentProps[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  const loadHistory = useCallback(
    async (studentId: string) => {
      if (!user?.id) return;
      setIsLoading(true);
      try {
        const uc = makeGetPaymentHistoryByStudentUseCase();
        const result = await uc.execute(studentId, user.id);
        setHistory(
          result.isSuccess && result.value
            ? result.value.map((p) => p.toDTO())
            : []
        );
      } finally {
        setIsLoading(false);
      }
    },
    [user?.id]
  );

  return { history, isLoading, loadHistory };
}
