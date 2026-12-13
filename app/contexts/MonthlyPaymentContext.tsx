"use client";

import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useState,
  useEffect,
  useMemo,
} from "react";
import { MonthlyPayment } from "@/core/domain/entities";
import { MonthlyPaymentProps, UpdatePaymentInput } from "@/core/types/entities";
import { makeGetMonthlyPaymentsByMonthUseCase } from "@/core/main/factories/monthlyPayment/makeGetMonthlyPaymentsByMonthUseCase";
import { makeGetAllMonthlyPaymentsByUserUseCase } from "@/core/main/factories/monthlyPayment/makeGetAllMonthlyPaymentsByUserUseCase";
import { makeUpsertMonthlyPaymentUseCase } from "@/core/main/factories/monthlyPayment/makeUpsertMonthlyPaymentUseCase";
import { makeUpdateMonthlyPaymentUseCase } from "@/core/main/factories/monthlyPayment/makeUpdateMonthlyPaymentUseCase";
import { useUser } from "./UserContext";
import { useStudent } from "./StudentsContext";
import { Student } from "@/core/domain/entities";
import { friendlyErrorMessage } from "@/app/lib/friendlyError";
import { CivilDate, parseCivilDate, todayCivil } from "@/core/application/dates/civilDate";
import {
  DEFAULT_LATE_FEE_CONFIG,
  LateFeeConfig,
} from "@/core/application/finance/financeSettings";
import { FirebaseFinanceSettingsRepository } from "@/core/infra/firebase/repositories/FirebaseFinanceSettingsRepository";
import {
  StudentPaymentView,
  buildMonthView,
  buildNotificationViews,
} from "./monthlyPaymentView";

export type { StudentPaymentView } from "./monthlyPaymentView";

// ─── tipos exportados ─────────────────────────────────────────────────────────


interface MonthlyPaymentContextType {
  // navegação de mês
  viewMonth: number; // 1–12
  viewYear: number;
  goToPrevMonth: () => void;
  goToNextMonth: () => void;

  // dados
  monthView: StudentPaymentView[];
  /** Alunos que ainda não haviam começado no mês exibido. */
  notStartedStudents: Student[];
  isLoading: boolean;
  /** Mensagem amigável do último erro ao carregar (null = sem erro). */
  loadError: string | null;
  /** Recarrega os registros do mês exibido e as notificações. */
  reload: () => Promise<void>;

  // ações
  registerPayment: (
    student: Student,
    paidValueCents: number,
    paidAtDate: CivilDate,
    notes?: string
  ) => Promise<{ error?: string }>;
  updatePayment: (
    paymentId: string,
    input: UpdatePaymentInput
  ) => Promise<{ error?: string }>;
  markOverdue: (student: Student) => Promise<{ error?: string }>;

  // notificações (reais, independentes do mês navegado)
  overdueCount: number;
  overdueItems: StudentPaymentView[];
  pendingTodayItems: StudentPaymentView[];

  // multa por atraso configurada pelo dono
  lateFeeConfig: LateFeeConfig;
  updateLateFeeConfig: (
    config: LateFeeConfig
  ) => Promise<{ error?: string }>;
}

const NOT_STARTED_ERROR =
  "Este aluno ainda não havia começado neste mês — não há mensalidade para registrar.";

// ─── provider ────────────────────────────────────────────────────────────────

export function MonthlyPaymentProvider({ children }: { children: ReactNode }) {
  const { user } = useUser();
  const { students } = useStudent();

  const [now] = useState(() => new Date());
  const [todayParts] = useState(() => parseCivilDate(todayCivil(now))!);
  const [viewMonth, setViewMonth] = useState(todayParts.month);
  const [viewYear, setViewYear] = useState(todayParts.year);
  const [records, setRecords] = useState<MonthlyPayment[]>([]);
  const [allRecords, setAllRecords] = useState<MonthlyPayment[]>([]);
  const [loadedLateFee, setLoadedLateFee] = useState<{
    userId: string;
    config: LateFeeConfig;
  } | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [reloadCount, setReloadCount] = useState(0);
  const userId = user?.id ?? null;

  // Configuração de multa do dono (padrão histórico até carregar).
  const lateFeeConfig =
    loadedLateFee && loadedLateFee.userId === userId
      ? loadedLateFee.config
      : DEFAULT_LATE_FEE_CONFIG;

  const reload = useCallback(async () => {
    // Limpa a chave para o estado de carregamento voltar a ser exibido
    // enquanto o efeito busca os registros novamente.
    setLoadedKey(null);
    setReloadCount((c) => c + 1);
  }, []);

  // ── carregar registros do Firestore para o mês exibido ───────────────────
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!userId || students.length === 0) return;
      const uc = makeGetMonthlyPaymentsByMonthUseCase();
      const result = await uc.execute(userId, viewMonth, viewYear);
      if (cancelled) return;
      if (result.isSuccess && result.value) {
        setLoadError(null);
        setRecords(result.value);
      } else if (result.error?.statusCode === 404) {
        setLoadError(null);
        setRecords([]);
      } else {
        setLoadError(
          friendlyErrorMessage(
            result.error,
            "Não foi possível carregar as mensalidades."
          )
        );
      }
      setLoadedKey(`${userId}-${viewMonth}-${viewYear}`);
    })();
    return () => {
      cancelled = true;
    };
  }, [userId, viewMonth, viewYear, students.length, reloadCount]);

  // ── carregar todas as mensalidades para as notificações ──────────────────
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!userId || students.length === 0) return;
      const uc = makeGetAllMonthlyPaymentsByUserUseCase();
      const result = await uc.execute(userId);
      if (cancelled) return;
      if (result.isSuccess && result.value) {
        setAllRecords(result.value);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [userId, students.length, reloadCount]);

  // O carregamento é derivado de "ainda não carregou para esta chave".
  const isLoading =
    userId !== null &&
    students.length > 0 &&
    loadedKey !== `${userId}-${viewMonth}-${viewYear}`;

  // ── visão do mês navegado: só alunos que já haviam começado ──────────────
  const { views: monthView, notStartedStudents } = useMemo(
    () => buildMonthView(students, records, viewMonth, viewYear, now, lateFeeConfig),
    [students, records, viewMonth, viewYear, now, lateFeeConfig]

  );

  // ── notificações reais (qualquer mês, a partir do início) ────────────────
  const { overdueItems, pendingTodayItems } = useMemo(
    () => buildNotificationViews(students, allRecords, now, lateFeeConfig),
    [students, allRecords, now, lateFeeConfig]
  );

  // ── configuração da multa por atraso ─────────────────────────────────────
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    new FirebaseFinanceSettingsRepository()
      .findLateFeeConfig(userId)
      .then((config) => {
        if (!cancelled) setLoadedLateFee({ userId, config });
      })
      .catch(() => {
        // Sem leitura, vale o padrão histórico.
      });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const updateLateFeeConfig = useCallback(
    async (config: LateFeeConfig): Promise<{ error?: string }> => {
      if (!userId) return { error: "Usuário não autenticado." };
      try {
        await new FirebaseFinanceSettingsRepository().saveLateFeeConfig(
          userId,
          config
        );
        setLoadedLateFee({ userId, config });
        return {};
      } catch (err) {
        return { error: friendlyErrorMessage(err) };
      }
    },
    [userId]
  );

  // ── navegação ────────────────────────────────────────────────────────────
  const goToPrevMonth = () => {
    if (viewMonth === 1) {
      setViewMonth(12);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goToNextMonth = () => {
    if (viewMonth === 12) {
      setViewMonth(1);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  // ── ações ────────────────────────────────────────────────────────────────
  const upsertLocal = useCallback((payment: MonthlyPayment) => {
    setRecords((prev) => {
      const filtered = prev.filter((r) => r.studentId !== payment.studentId);
      return [...filtered, payment];
    });
    setAllRecords((prev) => {
      const filtered = prev.filter((r) => r.id !== payment.id);
      return [...filtered, payment];
    });
  }, []);

  const registerPayment = async (
    student: Student,
    paidValueCents: number,
    paidAtDate: CivilDate,
    notes?: string
  ): Promise<{ error?: string }> => {
    if (!user?.id) return { error: "Usuário não autenticado" };
    if (!student.hasStartedByMonth(viewMonth, viewYear)) {
      return { error: NOT_STARTED_ERROR };
    }
    if (!student.isMonthInContract(viewMonth, viewYear)) {
      return {
        error:
          "Este mês está fora do período do contrato do aluno. Renove o contrato para voltar a cobrar.",
      };
    }

    const existingRecord = records.find((r) => r.studentId === student.id);

    const props: MonthlyPaymentProps = existingRecord
      ? {
          ...existingRecord.toDTO(),
          paidValueCents,
          paidAtDate,
          notes: notes ?? existingRecord.notes,
          status: "paid",
          updatedAt: new Date(),
        }
      : {
          id: crypto.randomUUID(),
          studentId: student.id,
          userId: user.id,
          month: viewMonth,
          year: viewYear,
          dueDay: student.paymentDay,
          dueDate: student.dueDateInMonth(viewMonth, viewYear)!,
          expectedValueCents: student.monthlyPaymentCents,
          paidValueCents,
          paidAtDate,
          notes,
          status: "paid",
          createdAt: new Date(),
        };

    const uc = makeUpsertMonthlyPaymentUseCase();
    const result = await uc.execute(props);

    if (!result.isSuccess || !result.value) {
      return {
        error: friendlyErrorMessage(result.error, "Erro ao registrar pagamento"),
      };
    }

    upsertLocal(result.value);
    return {};
  };

  const updatePayment = async (
    paymentId: string,
    input: UpdatePaymentInput
  ): Promise<{ error?: string }> => {
    const uc = makeUpdateMonthlyPaymentUseCase();
    const result = await uc.execute(paymentId, input);

    if (!result.isSuccess) {
      return {
        error: friendlyErrorMessage(result.error, "Erro ao atualizar pagamento"),
      };
    }

    // Atualiza localmente (mês exibido e notificações)
    const applyLocal = (prev: MonthlyPayment[]) =>
      prev.map((r) => {
        if (r.id !== paymentId) return r;
        const updated = r.update(input);
        return updated.isSuccess && updated.value ? updated.value : r;
      });
    setRecords(applyLocal);
    setAllRecords(applyLocal);
    return {};
  };

  const markOverdue = async (
    student: Student
  ): Promise<{ error?: string }> => {
    if (!user?.id) return { error: "Usuário não autenticado" };
    if (!student.hasStartedByMonth(viewMonth, viewYear)) {
      return { error: NOT_STARTED_ERROR };
    }
    if (!student.isMonthInContract(viewMonth, viewYear)) {
      return { error: "Este mês está fora do período do contrato do aluno." };
    }

    const existingRecord = records.find((r) => r.studentId === student.id);
    if (existingRecord) {
      return updatePayment(existingRecord.id, {
        status: "overdue",
        overdueSinceDate: existingRecord.overdueSinceDate ?? existingRecord.dueDate,
      });
    }

    const dueDate = student.dueDateInMonth(viewMonth, viewYear)!;
    const props: MonthlyPaymentProps = {
      id: crypto.randomUUID(),
      studentId: student.id,
      userId: user.id,
      month: viewMonth,
      year: viewYear,
      dueDay: student.paymentDay,
      dueDate,
      expectedValueCents: student.monthlyPaymentCents,
      status: "overdue",
      overdueSinceDate: dueDate,
      createdAt: new Date(),
    };

    const uc = makeUpsertMonthlyPaymentUseCase();
    const result = await uc.execute(props);
    if (!result.isSuccess || !result.value) {
      return {
        error: friendlyErrorMessage(result.error, "Erro ao marcar como atrasado"),
      };
    }

    upsertLocal(result.value);
    return {};
  };

  return (
    <MonthlyPaymentContext.Provider
      value={{
        viewMonth,
        viewYear,
        goToPrevMonth,
        goToNextMonth,
        monthView,
        notStartedStudents,
        isLoading,
        loadError,
        reload,
        registerPayment,
        updatePayment,
        markOverdue,
        // Alunos distintos com atraso (um aluno pode ter vários meses).
        overdueCount: new Set(overdueItems.map((v) => v.student.id)).size,
        overdueItems,
        pendingTodayItems,
        lateFeeConfig,
        updateLateFeeConfig,
      }}
    >
      {children}
    </MonthlyPaymentContext.Provider>
  );
}

// ─── context + hook ───────────────────────────────────────────────────────────

const MonthlyPaymentContext = createContext<
  MonthlyPaymentContextType | undefined
>(undefined);

export const useMonthlyPayment = () => {
  const ctx = useContext(MonthlyPaymentContext);
  if (!ctx)
    throw new Error(
      "useMonthlyPayment must be used within a MonthlyPaymentProvider"
    );
  return ctx;
};
