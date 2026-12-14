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
import {
  MonthlyPaymentProps,
  PaymentMethod,
  UpdatePaymentInput,
} from "@/core/types/entities";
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
  CancellationFeeConfig,
  DEFAULT_CANCELLATION_FEE_CONFIG,
  DEFAULT_LATE_FEE_CONFIG,
  LateFeeConfig,
} from "@/core/application/finance/financeSettings";
import { FirebaseFinanceSettingsRepository } from "@/core/infra/firebase/repositories/FirebaseFinanceSettingsRepository";
import {
  StudentPaymentView,
  buildMonthView,
  buildNotificationViews,
} from "./monthlyPaymentView";
import { usePricingSettings } from "./PricingSettingsContext";
import { grantedOnTimeDiscount } from "@/core/application/pricing/pricing";
import { promoDiscountsForCompetence } from "@/core/application/pricing/promotionalDiscounts";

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
    notes?: string,
    paymentMethod?: PaymentMethod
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
  // desconto de pontualidade configurado (tabelas de preços)
  onTimeDiscountCents: number;
  updateLateFeeConfig: (
    config: LateFeeConfig
  ) => Promise<{ error?: string }>;
  // regra padrão da taxa de cancelamento configurada pelo dono
  cancellationFeeConfig: CancellationFeeConfig;
  updateCancellationFeeConfig: (
    config: CancellationFeeConfig
  ) => Promise<{ error?: string }>;
}

const NOT_STARTED_ERROR =
  "Este aluno ainda não havia começado neste mês — não há mensalidade para registrar.";

// ─── provider ────────────────────────────────────────────────────────────────

export function MonthlyPaymentProvider({ children }: { children: ReactNode }) {
  const { user } = useUser();
  const { students } = useStudent();
  const { settings: pricingSettings } = usePricingSettings();
  const onTimeDiscountCents = pricingSettings.onTimeDiscountCents;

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
  const [loadedCancellation, setLoadedCancellation] = useState<{
    userId: string;
    config: CancellationFeeConfig;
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
  // Regra padrão de cancelamento (padrão: recálculo pela tabela).
  const cancellationFeeConfig =
    loadedCancellation && loadedCancellation.userId === userId
      ? loadedCancellation.config
      : DEFAULT_CANCELLATION_FEE_CONFIG;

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
    () =>
      buildMonthView(
        students,
        records,
        viewMonth,
        viewYear,
        now,
        lateFeeConfig,
        onTimeDiscountCents,
        pricingSettings
      ),
    [students, records, viewMonth, viewYear, now, lateFeeConfig, onTimeDiscountCents, pricingSettings]

  );

  // ── notificações reais (qualquer mês, a partir do início) ────────────────
  const { overdueItems, pendingTodayItems } = useMemo(
    () =>
      buildNotificationViews(
        students,
        allRecords,
        now,
        lateFeeConfig,
        onTimeDiscountCents,
        pricingSettings
      ),
    [students, allRecords, now, lateFeeConfig, onTimeDiscountCents, pricingSettings]
  );

  // ── configurações financeiras (multa + cancelamento) ─────────────────────
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    new FirebaseFinanceSettingsRepository()
      .findFinanceSettings(userId)
      .then((settings) => {
        if (cancelled) return;
        setLoadedLateFee({ userId, config: settings.lateFee });
        setLoadedCancellation({ userId, config: settings.cancellation });
      })
      .catch(() => {
        // Sem leitura, valem os padrões históricos.
      });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const updateLateFeeConfig = useCallback(
    async (config: LateFeeConfig): Promise<{ error?: string }> => {
      if (!userId) return { error: "Usuário não autenticado." };
      try {
        await new FirebaseFinanceSettingsRepository().saveFinanceSettings(
          userId,
          { lateFee: config, cancellation: cancellationFeeConfig }
        );
        setLoadedLateFee({ userId, config });
        return {};
      } catch (err) {
        return { error: friendlyErrorMessage(err) };
      }
    },
    [userId, cancellationFeeConfig]
  );

  const updateCancellationFeeConfig = useCallback(
    async (config: CancellationFeeConfig): Promise<{ error?: string }> => {
      if (!userId) return { error: "Usuário não autenticado." };
      try {
        await new FirebaseFinanceSettingsRepository().saveFinanceSettings(
          userId,
          { lateFee: lateFeeConfig, cancellation: config }
        );
        setLoadedCancellation({ userId, config });
        return {};
      } catch (err) {
        return { error: friendlyErrorMessage(err) };
      }
    },
    [userId, lateFeeConfig]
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
      const filtered = prev.filter((r) => r.id !== payment.id);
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
    notes?: string,
    paymentMethod?: PaymentMethod
  ): Promise<{ error?: string }> => {
    if (!user?.id) return { error: "Usuário não autenticado" };
    if (!student.hasStartedByMonth(viewMonth, viewYear)) {
      return { error: NOT_STARTED_ERROR };
    }
    if (!student.isMonthInContract(viewMonth, viewYear, pricingSettings)) {
      return {
        error:
          "Este mês está fora do período do contrato do aluno. Renove o contrato para voltar a cobrar.",
      };
    }

    const existingRecord =
      records.find((r) => r.studentId === student.id && !r.isSettlementCharge) ??
      null;
    const dueDate =
      existingRecord?.dueDate ??
      student.dueDateInMonth(viewMonth, viewYear, pricingSettings)!;
    const expectedValueCents =
      existingRecord?.expectedValueCents ?? student.monthlyPaymentCents;
    // Descontos promocionais reduzem a parcela primeiro; o
    // demonstrativo é gravado no pagamento (parcela paga nunca é
    // recalculada). A pontualidade incide sobre o líquido.
    const promo = promoDiscountsForCompetence(
      student.promotionalDiscounts,
      viewMonth,
      viewYear,
      expectedValueCents
    );
    const discountCents = grantedOnTimeDiscount(
      promo.netCents,
      paidValueCents,
      dueDate,
      paidAtDate,
      onTimeDiscountCents
    );
    const installment = student.installmentInfo(
      viewMonth,
      viewYear,
      pricingSettings
    );

    const props: MonthlyPaymentProps = existingRecord
      ? {
          ...existingRecord.toDTO(),
          paidValueCents,
          paidAtDate,
          discountCents,
          promoDiscountCents: promo.totalCents,
          promoDiscountsApplied: promo.items,
          installmentIndex:
            existingRecord.installmentIndex ?? installment?.index,
          installmentTotal:
            existingRecord.installmentTotal ?? installment?.total,
          paymentMethod: paymentMethod ?? existingRecord.paymentMethod,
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
          dueDate,
          expectedValueCents,
          paidValueCents,
          paidAtDate,
          discountCents,
          promoDiscountCents: promo.totalCents,
          promoDiscountsApplied: promo.items,
          installmentIndex: installment?.index,
          installmentTotal: installment?.total,
          paymentMethod,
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
    // Desconto de pontualidade acompanha o pagamento: pago até o
    // vencimento concede; desfazer o pagamento zera o desconto.
    const record =
      records.find((r) => r.id === paymentId) ??
      allRecords.find((r) => r.id === paymentId);
    let effectiveInput = input;
    if (record && input.status === "paid") {
      const paidValueCents = input.paidValueCents ?? record.paidValueCents ?? 0;
      const paidAtDate = input.paidAtDate ?? record.paidAtDate;
      const student = students.find((s) => s.id === record.studentId);
      const promo = record.isSettlementCharge
        ? { items: [], totalCents: 0, netCents: record.expectedValueCents }
        : promoDiscountsForCompetence(
            student?.promotionalDiscounts,
            record.month,
            record.year,
            record.expectedValueCents
          );
      effectiveInput = {
        ...input,
        promoDiscountCents: promo.totalCents,
        promoDiscountsApplied: promo.items,
        discountCents:
          paidAtDate && !record.isSettlementCharge
            ? grantedOnTimeDiscount(
                promo.netCents,
                paidValueCents,
                record.dueDate,
                paidAtDate,
                onTimeDiscountCents
              )
            : 0,
      };
    } else if (input.status && input.status !== "paid") {
      // Desfazer o pagamento limpa os demonstrativos: a cobrança
      // volta a refletir os descontos vigentes do aluno.
      effectiveInput = {
        ...input,
        discountCents: 0,
        promoDiscountCents: 0,
        promoDiscountsApplied: [],
      };
    }

    const uc = makeUpdateMonthlyPaymentUseCase();
    const result = await uc.execute(paymentId, effectiveInput);

    if (!result.isSuccess) {
      return {
        error: friendlyErrorMessage(result.error, "Erro ao atualizar pagamento"),
      };
    }

    // Atualiza localmente (mês exibido e notificações)
    const applyLocal = (prev: MonthlyPayment[]) =>
      prev.map((r) => {
        if (r.id !== paymentId) return r;
        const updated = r.update(effectiveInput);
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
    if (!student.isMonthInContract(viewMonth, viewYear, pricingSettings)) {
      return { error: "Este mês está fora do período do contrato do aluno." };
    }

    const existingRecord = records.find((r) => r.studentId === student.id);
    if (existingRecord) {
      return updatePayment(existingRecord.id, {
        status: "overdue",
        overdueSinceDate: existingRecord.overdueSinceDate ?? existingRecord.dueDate,
      });
    }

    const dueDate = student.dueDateInMonth(viewMonth, viewYear, pricingSettings)!;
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
        onTimeDiscountCents,
        updateLateFeeConfig,
        cancellationFeeConfig,
        updateCancellationFeeConfig,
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
