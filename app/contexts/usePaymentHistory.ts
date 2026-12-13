"use client";

import { useCallback, useState } from "react";
import { MonthlyPaymentProps } from "@/core/types/entities";
import { makeGetPaymentHistoryByStudentUseCase } from "@/core/main/factories/monthlyPayment/makeGetPaymentHistoryByStudentUseCase";

export function usePaymentHistory() {
  const [history, setHistory] = useState<MonthlyPaymentProps[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  const loadHistory = useCallback(async (studentId: string) => {
    setIsLoading(true);
    try {
      const uc = makeGetPaymentHistoryByStudentUseCase();
      const result = await uc.execute(studentId);
      setHistory(
        result.isSuccess && result.value
          ? result.value.map((p) => p.toDTO())
          : []
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  return { history, isLoading, loadHistory };
}
