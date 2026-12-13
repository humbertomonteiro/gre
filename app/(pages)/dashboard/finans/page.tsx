"use client";

import { useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  CheckCircle,
  AlertCircle,
  DollarSign,
  TrendingUp,
  Users,
  X,
  Pencil,
} from "lucide-react";
import { useMonthlyPayment, StudentPaymentView } from "@/app/contexts/MonthlyPaymentContext";
import { useStudent } from "@/app/contexts/StudentsContext";
import type { Student } from "@/core/domain/entities";
import { ComputedStatus, STATUS_CONFIG } from "@/app/components/paymentStatusConfig";
import Modal from "@/app/components/ui/Modal";
import FormField, { inputClassName, inputWithIconClassName } from "@/app/components/ui/FormField";
import SubmitButton from "@/app/components/ui/SubmitButton";
import { RowsSkeleton } from "@/app/components/feedback/Skeleton";
import ErrorState from "@/app/components/feedback/ErrorState";
import EmptyState from "@/app/components/feedback/EmptyState";
import { useToast } from "@/app/components/feedback/Toast";
import {
  FieldErrors,
  PAYMENT_FORM_ORDER,
  focusFirstFieldError,
  validatePaymentForm,
} from "@/app/lib/fieldErrors";
import {
  formatCents,
  formatCentsInput,
  parseMoneyInput,
} from "@/core/application/money/money";
import {
  formatCivilDateBR,
  isCivilDate,
  parseCivilDate,
  todayCivil,
} from "@/core/application/dates/civilDate";
import WhatsAppButton from "@/app/components/WhatsAppButton";
import {
  guardianGreetingMessage,
  overdueWhatsAppMessage,
} from "@/core/application/whatsapp/whatsappLink";
import Link from "next/link";
import {
  LateFeeConfig,
  LateFeeMode,
  bpsToPercent,
  lateFeePerMonthCents,
  percentToBps,
} from "@/core/application/finance/financeSettings";

// ─── helpers ─────────────────────────────────────────────────────────────────

const MONTHS = [
  "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro",
];

function currency(cents: number) {
  return formatCents(cents);
}

/** "dezembro de 2026" a partir da data civil de início do aluno. */
function startMonthLabel(supportStartDate: string) {
  const parts = parseCivilDate(supportStartDate);
  if (!parts) return supportStartDate;
  return `${MONTHS[parts.month - 1].toLowerCase()} de ${parts.year}`;
}

/**
 * Como descrever o início de um aluno fora da competência exibida:
 * pré-matrícula (início ainda no futuro) usa "inicia em"; aluno que
 * já começou usa "começou em".
 */
function startDescription(student: Student) {
  return student.isPreEnrollment()
    ? `${student.name} (inicia em ${startMonthLabel(student.supportStartDate)} — pré-matrícula)`
    : `${student.name} (começou em ${startMonthLabel(student.supportStartDate)})`;
}

// ─── modal de pagamento ───────────────────────────────────────────────────────

interface PaymentModalProps {
  item: StudentPaymentView;
  onClose: () => void;
}

function PaymentModal({ item, onClose }: PaymentModalProps) {
  const toast = useToast();
  const {
    registerPayment,
    updatePayment,
    onTimeDiscountCents: configuredDiscountCents,
  } = useMonthlyPayment();
  const {
    student,
    payment,
    expectedValueCents,
    computedStatus,
    amountDueCents,
    daysLate,
    dueDate,
    isSettlementCharge,
  } = item;
  // O desconto configurado vale pela data do pagamento informada,
  // mesmo se hoje a mensalidade já está vencida (pagamento
  // retroativo em dia).
  const onTimeDiscountCents = configuredDiscountCents;

  const isEdit = !!payment;

  const [paidAt, setPaidAt] = useState(payment?.paidAtDate ?? todayCivil());
  // Pagamento até o vencimento já vem com o desconto de
  // pontualidade aplicado (exceto no acerto de rescisão).
  const discountedFor = (date: string) =>
    !isSettlementCharge && date <= dueDate
      ? Math.max(0, expectedValueCents - onTimeDiscountCents)
      : computedStatus === "overdue"
        ? amountDueCents
        : expectedValueCents;
  const [paidValue, setPaidValue] = useState(
    formatCentsInput(payment?.paidValueCents ?? discountedFor(paidAt))
  );
  const [paidValueTouched, setPaidValueTouched] = useState(false);
  const [notes, setNotes] = useState(payment?.notes ?? "");
  const [isLoading, setIsLoading] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const formRef = useRef<HTMLFormElement>(null);

  const clearError = (field: string) =>
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading) return;

    const paidValueCents = parseMoneyInput(paidValue);
    const errors = validatePaymentForm({ paidValue, paidAt });
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      focusFirstFieldError(errors, PAYMENT_FORM_ORDER, formRef.current ?? document);
      return;
    }

    setIsLoading(true);
    let result: { error?: string };

    if (paidValueCents === null || !isCivilDate(paidAt)) {
      // validatePaymentForm já apontou o campo; nada a enviar.
      setIsLoading(false);
      return;
    }

    if (isEdit && payment) {
      result = await updatePayment(payment.id, {
        paidValueCents,
        paidAtDate: paidAt,
        notes: notes || undefined,
        status: "paid",
      });
    } else {
      result = await registerPayment(student, paidValueCents, paidAt, notes || undefined);
    }

    setIsLoading(false);
    if (result.error) {
      toast.error(result.error);
    } else {
      toast.success(isEdit ? "Pagamento atualizado." : "Pagamento registrado.");
      onClose();
    }
  };

  const parsedPaidCents = parseMoneyInput(paidValue);
  const diffCents =
    parsedPaidCents === null ? 0 : parsedPaidCents - expectedValueCents;
  const hasDiff = parsedPaidCents !== null && diffCents !== 0;

  return (
    <Modal titleId="payment-modal-title" onClose={onClose}>
      {/* Header */}
      <div className="flex items-center justify-between p-6 border-b border-slate-100">
        <div>
          <h2 id="payment-modal-title" className="text-base font-bold text-slate-800">
            {isEdit ? "Editar Pagamento" : "Registrar Pagamento"}
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">{student.name}</p>
        </div>
        <button
          onClick={onClose}
          aria-label="Fechar"
          className="flex items-center justify-center min-w-11 min-h-11 hover:bg-slate-100 rounded-lg transition-colors"
        >
          <X className="w-5 h-5 text-slate-500" aria-hidden="true" />
        </button>
      </div>

      <form ref={formRef} onSubmit={handleSave} noValidate>
        {/* Body */}
        <div className="p-6 space-y-4">
          {/* Info read-only */}
          <div className="flex gap-3">
            <div className="flex-1 bg-slate-50 rounded-xl p-3">
              <p className="text-xs text-slate-500">Mensalidade</p>
              <p className="text-sm font-semibold text-slate-800 mt-0.5">
                {currency(expectedValueCents)}
              </p>
            </div>
            <div className="flex-1 bg-slate-50 rounded-xl p-3">
              <p className="text-xs text-slate-500">Vencimento</p>
              <p className="text-sm font-semibold text-slate-800 mt-0.5">
                {formatCivilDateBR(dueDate)}
              </p>
            </div>
          </div>

          {isSettlementCharge && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
              <p className="text-xs font-medium text-amber-800">
                Acerto de rescisão — recálculo do período utilizado no
                cancelamento antecipado. Não tem desconto de pontualidade.
              </p>
            </div>
          )}

          {!isSettlementCharge && onTimeDiscountCents > 0 && paidAt <= dueDate && (
            <div className="bg-green-50 border border-green-200 rounded-xl px-3 py-2">
              <p className="text-xs font-medium text-green-800">
                Desconto de pontualidade de {currency(onTimeDiscountCents)}{" "}
                aplicado: {currency(Math.max(0, expectedValueCents - onTimeDiscountCents))}{" "}
                pagando até {formatCivilDateBR(dueDate)}.
              </p>
            </div>
          )}

          {computedStatus === "overdue" && (
            <div className="bg-red-50 border border-red-200 rounded-xl px-3 py-2">
              <p className="text-xs font-medium text-red-700">
                Atrasado há {daysLate} dia{daysLate === 1 ? "" : "s"} · Valor
                atual (sem desconto de pontualidade): {currency(amountDueCents)}
              </p>
            </div>
          )}

          {/* Valor pago */}
          <FormField
            name="paidValue"
            label="Valor pago"
            required
            error={fieldErrors.paidValue}
          >
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 text-sm font-medium" aria-hidden="true">
                R$
              </span>
              <input
                type="text"
                inputMode="decimal"
                value={paidValue}
                onChange={(e) => { setPaidValue(e.target.value); setPaidValueTouched(true); clearError("paidValue"); }}
                className={inputWithIconClassName(Boolean(fieldErrors.paidValue), "text-gray-700")}
                disabled={isLoading}
              />
            </div>
            {hasDiff && (
              <p className={`text-xs mt-1 font-medium ${diffCents > 0 ? "text-amber-700" : "text-green-700"}`}>
                {diffCents > 0
                  ? `+ ${currency(diffCents)} acima da mensalidade (juros/multa)`
                  : !isSettlementCharge &&
                      paidAt <= dueDate &&
                      Math.abs(diffCents) <= onTimeDiscountCents
                    ? `${currency(Math.abs(diffCents))} de desconto de pontualidade`
                    : `${currency(Math.abs(diffCents))} abaixo da mensalidade`}
              </p>
            )}
          </FormField>

          {/* Data do pagamento */}
          <FormField
            name="paidAt"
            label="Data do pagamento"
            required
            error={fieldErrors.paidAt}
          >
            <input
              type="date"
              value={paidAt}
              onChange={(e) => {
                setPaidAt(e.target.value);
                clearError("paidAt");
                if (!paidValueTouched && !payment?.paidValueCents) {
                  setPaidValue(formatCentsInput(discountedFor(e.target.value)));
                }
              }}
              className={inputClassName(Boolean(fieldErrors.paidAt), "text-gray-700")}
              disabled={isLoading}
            />
          </FormField>

          {/* Observação */}
          <FormField name="notes" label="Observação">
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ex: R$10,00 de juros por atraso, desconto combinado…"
              className={inputClassName(false, "text-gray-700 text-sm resize-none")}
              disabled={isLoading}
            />
          </FormField>
        </div>

        {/* Footer */}
        {isEdit && payment?.status === "paid" && (
          <div className="px-6 pb-3">
            <button
              type="button"
              disabled={isLoading}
              onClick={async () => {
                setIsLoading(true);
                const result = await updatePayment(payment.id, {
                  status: "pending",
                  paidValueCents: 0,
                  discountCents: 0,
                });
                setIsLoading(false);
                if (result.error) {
                  toast.error(result.error);
                } else {
                  toast.success("Pagamento desfeito. A mensalidade voltou a ficar em aberto.");
                  onClose();
                }
              }}
              className="w-full min-h-11 py-2.5 border border-red-300 rounded-xl text-red-700 text-sm font-medium hover:bg-red-50 disabled:opacity-50"
            >
              Desfazer pagamento
            </button>
          </div>
        )}
        <div className="flex gap-3 p-6 pt-0">
          <button
            type="button"
            onClick={onClose}
            disabled={isLoading}
            className="flex-1 min-h-11 py-2.5 border border-slate-500 rounded-xl text-slate-700 text-sm font-medium hover:bg-slate-50 disabled:opacity-50"
          >
            Cancelar
          </button>
          <SubmitButton
            type="submit"
            loading={isLoading}
            loadingLabel="Salvando…"
            className="flex-1"
          >
            Salvar
          </SubmitButton>
        </div>
      </form>
    </Modal>
  );
}

// ─── modal da multa por atraso ───────────────────────────────────────────────

function lateFeeSummary(config: LateFeeConfig): string {
  if (config.mode === "percent") {
    const pct = bpsToPercent(config.percentBps);
    const label = pct.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
    return `${label}% da mensalidade por mês de atraso`;
  }
  return `${currency(config.fixedCents)} por mês de atraso`;
}

function LateFeeModal({ onClose }: { onClose: () => void }) {
  const toast = useToast();
  const { lateFeeConfig, updateLateFeeConfig } = useMonthlyPayment();
  const [mode, setMode] = useState<LateFeeMode>(lateFeeConfig.mode);
  const [fixedInput, setFixedInput] = useState(
    formatCentsInput(lateFeeConfig.fixedCents)
  );
  const [percentInput, setPercentInput] = useState(
    bpsToPercent(lateFeeConfig.percentBps).toLocaleString("pt-BR", {
      maximumFractionDigits: 2,
    })
  );
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const parsedFixed = parseMoneyInput(fixedInput);
  const parsedPercent = Number(percentInput.replace(/\./g, "").replace(",", "."));
  const draft: LateFeeConfig = {
    mode,
    fixedCents: parsedFixed ?? lateFeeConfig.fixedCents,
    percentBps: Number.isFinite(parsedPercent)
      ? percentToBps(parsedPercent)
      : lateFeeConfig.percentBps,
  };
  const exampleCents = 12000;
  const exampleDue =
    exampleCents + lateFeePerMonthCents(exampleCents, draft);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === "fixed" && (parsedFixed === null || parsedFixed < 0)) {
      setError("Informe um valor fixo válido (ex.: 20,00).");
      return;
    }
    if (
      mode === "percent" &&
      (!Number.isFinite(parsedPercent) || parsedPercent < 0 || parsedPercent > 100)
    ) {
      setError("Informe um percentual entre 0 e 100 (ex.: 2).");
      return;
    }
    setError(null);
    setIsSaving(true);
    const result = await updateLateFeeConfig(draft);
    setIsSaving(false);
    if (result.error) {
      toast.error(result.error);
      return;
    }
    toast.success("Multa por atraso atualizada.");
    onClose();
  };

  return (
    <Modal titleId="late-fee-modal-title" onClose={onClose}>
      {/* Header */}
      <div className="flex items-center justify-between p-6 border-b border-slate-100">
        <div>
          <h2 id="late-fee-modal-title" className="text-base font-bold text-slate-800">
            Multa por atraso
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Regra aplicada às mensalidades em aberto
          </p>
        </div>
        <button
          onClick={onClose}
          aria-label="Fechar"
          className="flex items-center justify-center min-w-11 min-h-11 hover:bg-slate-100 rounded-lg transition-colors"
        >
          <X className="w-5 h-5 text-slate-500" aria-hidden="true" />
        </button>
      </div>

      <form onSubmit={handleSubmit} className="flex flex-col" noValidate>
        <div className="p-6 space-y-5">
          <p className="text-sm text-slate-600">
            A multa é somada à mensalidade por mês corrido em atraso e
            vale para os valores em aberto. Pagamentos já registrados
            não mudam.
          </p>

          <fieldset className="space-y-3">
            <legend className="text-sm font-semibold text-slate-700">
              Tipo de multa
            </legend>
            <label className="flex items-center gap-3 min-h-11 cursor-pointer">
              <input
                type="radio"
                name="late-fee-mode"
                checked={mode === "fixed"}
                onChange={() => setMode("fixed")}
                className="w-4 h-4 accent-blue-600"
              />
              <span className="text-sm text-slate-700">
                Valor fixo por mês de atraso
              </span>
            </label>
            <label className="flex items-center gap-3 min-h-11 cursor-pointer">
              <input
                type="radio"
                name="late-fee-mode"
                checked={mode === "percent"}
                onChange={() => setMode("percent")}
                className="w-4 h-4 accent-blue-600"
              />
              <span className="text-sm text-slate-700">
                Percentual da mensalidade por mês de atraso
              </span>
            </label>
          </fieldset>

          {mode === "fixed" ? (
            <FormField name="lateFeeFixed" label="Valor fixo (R$)" error={error ?? undefined}>
              <input
                type="text"
                inputMode="decimal"
                value={fixedInput}
                onChange={(e) => { setFixedInput(e.target.value); setError(null); }}
                className={inputClassName(Boolean(error), "text-slate-800 text-sm")}
                disabled={isSaving}
              />
            </FormField>
          ) : (
            <FormField name="lateFeePercent" label="Percentual (%)" error={error ?? undefined}>
              <input
                type="text"
                inputMode="decimal"
                value={percentInput}
                onChange={(e) => { setPercentInput(e.target.value); setError(null); }}
                className={inputClassName(Boolean(error), "text-slate-800 text-sm")}
                disabled={isSaving}
              />
            </FormField>
          )}

          <div className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-3">
            <p className="text-sm text-slate-600">
              Exemplo: mensalidade de {currency(exampleCents)} com 1 mês
              de atraso fica em{" "}
              <strong className="text-slate-800">{currency(exampleDue)}</strong>.
            </p>
          </div>
        </div>

        <div className="flex gap-3 p-6 pt-0">
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            className="flex-1 min-h-11 py-2.5 border border-slate-500 rounded-xl text-slate-700 text-sm font-medium hover:bg-slate-50 disabled:opacity-50"
          >
            Cancelar
          </button>
          <SubmitButton
            type="submit"
            loading={isSaving}
            loadingLabel="Salvando…"
            className="flex-1"
          >
            Salvar
          </SubmitButton>
        </div>
      </form>
    </Modal>
  );
}

// ─── linha da tabela ─────────────────────────────────────────────────────────

function PaymentRow({
  item,
  month,
  year,
  onRegister,
  onEdit,
}: {
  item: StudentPaymentView;
  month: number;
  year: number;
  onRegister: () => void;
  onEdit: () => void;
}) {
  const {
    student,
    payment,
    computedStatus,
    dueDate,
    expectedValueCents,
    daysLate,
    amountDueCents,
    onTimeDiscountCents,
    isSettlementCharge,
  } = item;
  const cfg = STATUS_CONFIG[computedStatus];
  const whatsappMessage =
    computedStatus === "overdue"
      ? overdueWhatsAppMessage({
          guardianName: student.guardianName,
          studentName: student.name,
          month,
          year,
          amountDueCents,
        })
      : guardianGreetingMessage({
          guardianName: student.guardianName,
          studentName: student.name,
        });

  return (
    <div className="flex items-center gap-4 p-4 rounded-xl hover:bg-slate-50 transition-colors group">
      {/* Avatar */}
      <div className="w-9 h-9 rounded-xl bg-blue-100 flex items-center justify-center shrink-0">
        <span className="text-xs font-bold text-blue-700" aria-hidden="true">
          {student.name.split(" ").slice(0, 2).map((n) => n[0]).join("")}
        </span>
      </div>

      {/* Nome + série */}
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold text-slate-800 truncate">{student.name}</p>
        <p className="text-xs text-slate-500 truncate">
          {isSettlementCharge ? "Acerto de rescisão" : student.grade}
        </p>
      </div>

      {/* Vencimento */}
      <div className="hidden sm:block text-center w-20 shrink-0">
        <p className="text-xs text-slate-500">Vencimento</p>
        <p className="text-sm font-medium text-slate-700">
          {formatCivilDateBR(dueDate, { day: "2-digit", month: "short" })}
        </p>
      </div>

      {/* Valores */}
      <div className="hidden md:block text-right w-28 shrink-0">
        <p className="text-xs text-slate-500">Esperado</p>
        <p className="text-sm font-medium text-slate-700">{currency(expectedValueCents)}</p>
        {payment?.paidValueCents !== undefined && payment.paidValueCents !== expectedValueCents && (
          <p className={`text-xs font-semibold ${payment.paidValueCents > expectedValueCents ? "text-amber-700" : "text-green-700"}`}>
            Pago: {currency(payment.paidValueCents)}
          </p>
        )}
        {computedStatus === "pending" && onTimeDiscountCents > 0 && (
          <p className="text-xs font-semibold text-green-700">
            {currency(amountDueCents)} com desconto até o vencimento
          </p>
        )}
        {computedStatus === "paid" && (payment?.discountCents ?? 0) > 0 && (
          <p className="text-xs font-semibold text-green-700">
            Desconto de pontualidade: {currency(payment?.discountCents ?? 0)}
          </p>
        )}
        {computedStatus === "overdue" && (
          <p className="text-xs font-semibold text-red-700">
            {daysLate}d atraso · {currency(amountDueCents)}
          </p>
        )}
      </div>

      {/* Badge status */}
      <span
        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold ${cfg.bg} ${cfg.text} shrink-0`}
      >
        {cfg.icon}
        {cfg.label}
      </span>

      {/* Ações */}
      <div className="flex items-center gap-1 shrink-0">
        <WhatsAppButton
          phone={student.phone}
          message={whatsappMessage}
          studentName={student.name}
        />
        {computedStatus === "paid" ? (
          <button
            onClick={onEdit}
            aria-label={`Editar pagamento de ${student.name}`}
            title="Editar pagamento"
            className="flex items-center justify-center min-w-11 min-h-11 rounded-lg hover:bg-slate-100 text-slate-500 hover:text-slate-700 transition-colors"
          >
            <Pencil className="w-4 h-4" aria-hidden="true" />
          </button>
        ) : computedStatus === "pending" || computedStatus === "overdue" ? (
          <button
            onClick={onRegister}
            className="flex items-center gap-1.5 min-h-11 px-3 py-1.5 bg-blue-600 text-white text-xs font-medium rounded-lg hover:bg-blue-700 transition-colors"
          >
            <DollarSign className="w-3.5 h-3.5" aria-hidden="true" />
            Registrar
          </button>
        ) : null}
      </div>
    </div>
  );
}

// ─── página principal ────────────────────────────────────────────────────────

type FilterStatus = "all" | ComputedStatus;

export default function FinancePage() {
  const {
    viewMonth,
    viewYear,
    goToPrevMonth,
    goToNextMonth,
    monthView,
    notStartedStudents,
    isLoading: paymentsLoading,
    loadError: paymentsError,
    reload: reloadPayments,
    overdueCount,
    lateFeeConfig,
  } = useMonthlyPayment();
  const {
    students,
    isLoading: studentsLoading,
    loadError: studentsError,
    refresh: refreshStudents,
  } = useStudent();

  const [filter, setFilter] = useState<FilterStatus>("all");
  const [modalItem, setModalItem] = useState<StudentPaymentView | null>(null);
  const [isLateFeeOpen, setIsLateFeeOpen] = useState(false);
  const [isRetrying, setIsRetrying] = useState(false);

  const isLoading = paymentsLoading || studentsLoading;
  const loadError = paymentsError || studentsError;

  // Encerra o estado "tentando novamente" quando o carregamento termina
  // (ajuste durante a renderização, sem setState em efeito).
  const [prevLoading, setPrevLoading] = useState(isLoading);
  if (isLoading !== prevLoading) {
    setPrevLoading(isLoading);
    if (!isLoading) setIsRetrying(false);
  }

  const handleRetry = () => {
    setIsRetrying(true);
    void refreshStudents();
    void reloadPayments();
  };

  // ── stats ────────────────────────────────────────────────────────────────
  // A cobrança é baseada no contrato: os totais consideram só as
  // competências dentro do período do contrato de cada aluno.
  const inContractView = monthView.filter((v) => v.inContract);
  const outsideContractView = monthView.filter((v) => !v.inContract);
  const totalEsperado = inContractView.reduce((s, v) => s + v.expectedValueCents, 0);
  const totalRecebido = inContractView
    .filter((v) => v.computedStatus === "paid")
    .reduce((s, v) => s + (v.payment?.paidValueCents ?? v.expectedValueCents), 0);
  // Pendente em dia já considera o desconto de pontualidade.
  const totalPendente = inContractView
    .filter((v) => v.computedStatus === "pending")
    .reduce((s, v) => s + v.amountDueCents, 0);
  const totalAtrasado = inContractView
    .filter((v) => v.computedStatus === "overdue")
    .reduce((s, v) => s + v.amountDueCents, 0);

  // Contratos vencendo em até 30 dias ou já vencidos sem renovação.
  const contractsNeedingAttention = students.filter(
    (s) => s.contractInfo().needsAttention
  );

  const pctRecebido =
    totalEsperado > 0
      ? Math.min(Math.round((totalRecebido / totalEsperado) * 100), 100)
      : 0;

  // ── filtro ───────────────────────────────────────────────────────────────
  const filtered =
    filter === "all"
      ? inContractView
      : inContractView.filter((v) => v.computedStatus === filter);

  const FILTERS: { key: FilterStatus; label: string; count: number }[] = [
    { key: "all",     label: "Todos",     count: inContractView.length },
    { key: "paid",    label: "Pagos",     count: inContractView.filter((v) => v.computedStatus === "paid").length },
    { key: "pending", label: "Pendentes", count: inContractView.filter((v) => v.computedStatus === "pending").length },
    { key: "overdue", label: "Atrasados", count: inContractView.filter((v) => v.computedStatus === "overdue").length },
  ];

  return (
    <>
      {/* Modal */}
      {modalItem && (
        <PaymentModal item={modalItem} onClose={() => setModalItem(null)} />
      )}
      {isLateFeeOpen && (
        <LateFeeModal onClose={() => setIsLateFeeOpen(false)} />
      )}

      <div className="p-6 max-w-5xl mx-auto space-y-6">
        {/* ── Header + navegação de mês ── */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-slate-800">Financeiro</h2>
            <p className="text-sm text-slate-500">
              Controle de mensalidades por aluno
            </p>
            <p className="text-sm text-slate-500 mt-1">
              Multa por atraso: {lateFeeSummary(lateFeeConfig)}{" "}
              <button
                type="button"
                onClick={() => setIsLateFeeOpen(true)}
                className="inline-flex items-center gap-1 min-h-11 px-2 -my-2 text-blue-700 font-medium hover:underline"
              >
                <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                Alterar
              </button>
            </p>
          </div>

          <div className="flex items-center gap-1 bg-white border border-slate-200 rounded-xl p-1">
            <button
              onClick={goToPrevMonth}
              aria-label="Mês anterior"
              className="flex items-center justify-center min-w-11 min-h-11 hover:bg-slate-100 rounded-lg transition-colors"
            >
              <ChevronLeft className="w-4 h-4 text-slate-600" aria-hidden="true" />
            </button>
            <span
              className="px-4 text-sm font-semibold text-slate-800 min-w-[140px] text-center"
              aria-live="polite"
            >
              {MONTHS[viewMonth - 1]} {viewYear}
            </span>
            <button
              onClick={goToNextMonth}
              aria-label="Mês seguinte"
              className="flex items-center justify-center min-w-11 min-h-11 hover:bg-slate-100 rounded-lg transition-colors"
            >
              <ChevronRight className="w-4 h-4 text-slate-600" aria-hidden="true" />
            </button>
          </div>
        </div>

        {loadError && !isLoading ? (
          <ErrorState
            title="Não foi possível carregar o financeiro"
            message={loadError}
            onRetry={handleRetry}
            retrying={isRetrying}
          />
        ) : (
          <>
            {/* ── Alerta de contratos ── */}
            {contractsNeedingAttention.length > 0 && (
              <div className="flex items-start gap-3 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3">
                <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
                <div className="text-sm text-amber-800">
                  <p className="font-medium">
                    {contractsNeedingAttention.length === 1
                      ? "1 contrato precisa de atenção"
                      : `${contractsNeedingAttention.length} contratos precisam de atenção`}
                    :{" "}
                    {contractsNeedingAttention
                      .map((s) => {
                        const info = s.contractInfo();
                        return info.status === "vencido"
                          ? `${s.name} (vencido em ${formatCivilDateBR(info.endDate!)})`
                          : `${s.name} (vence em ${info.daysToEnd} dia${info.daysToEnd === 1 ? "" : "s"})`;
                      })
                      .join("; ")}
                    .
                  </p>
                  <p className="mt-0.5">
                    Contrato vencido não gera cobrança.{" "}
                    <Link href="/dashboard/student" className="font-semibold underline hover:text-amber-900">
                      Renovar no cadastro do aluno
                    </Link>
                    .
                  </p>
                </div>
              </div>
            )}

            {/* ── Alerta de atrasados ── */}
            {overdueCount > 0 && (
              <div className="flex items-center gap-3 bg-red-50 border border-red-200 rounded-xl px-4 py-3">
                <AlertCircle className="w-5 h-5 text-red-500 shrink-0" aria-hidden="true" />
                <p className="text-sm text-red-700 font-medium">
                  {overdueCount} {overdueCount === 1 ? "aluno está" : "alunos estão"} com pagamento em atraso.
                </p>
              </div>
            )}

            {/* ── Cards de resumo ── */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                { label: "Total esperado", value: totalEsperado, color: "text-slate-800", bg: "bg-white", border: "border-slate-200" },
                { label: "Recebido",       value: totalRecebido, color: "text-green-700", bg: "bg-green-50",  border: "border-green-100" },
                { label: "Pendente",       value: totalPendente, color: "text-amber-700", bg: "bg-amber-50",  border: "border-amber-100" },
                { label: "Atrasado",       value: totalAtrasado, color: "text-red-700",   bg: "bg-red-50",    border: "border-red-100"   },
              ].map((card) => (
                <div
                  key={card.label}
                  className={`${card.bg} border ${card.border} rounded-2xl p-4`}
                >
                  <p className="text-xs text-slate-600 font-medium mb-1">{card.label}</p>
                  <p className={`text-xl font-bold ${card.color}`}>
                    {currency(card.value)}
                  </p>
                </div>
              ))}
            </div>

            {/* ── Barra de progresso ── */}
            {totalEsperado > 0 && (
              <div className="bg-white border border-slate-200 rounded-2xl p-5">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <TrendingUp className="w-4 h-4 text-blue-600" aria-hidden="true" />
                    <span className="text-sm font-semibold text-slate-700">
                      Progresso do mês
                    </span>
                  </div>
                  <span className="text-sm font-bold text-slate-800">
                    {pctRecebido}%
                  </span>
                </div>
                <div
                  role="progressbar"
                  aria-label="Progresso de recebimento do mês"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={pctRecebido}
                  className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden"
                >
                  <div
                    className="h-full rounded-full bg-linear-to-r from-blue-500 to-green-500 transition-all duration-700"
                    style={{ width: `${pctRecebido}%` }}
                  />
                </div>
                <div className="flex justify-between mt-2 text-xs text-slate-600">
                  <span>{currency(totalRecebido)} recebido</span>
                  <span>{currency(totalEsperado)} esperado</span>
                </div>
              </div>
            )}

            {/* ── Alunos que ainda não haviam começado ── */}
            {notStartedStudents.length > 0 && monthView.length > 0 && (
              <div className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-3">
                <p className="text-sm text-slate-600">
                  Não aparecem neste mês:{" "}
                  {notStartedStudents.map(startDescription).join(", ")}.
                </p>
              </div>
            )}

            {/* ── Lista de alunos ── */}
            <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
              {/* Filtros */}
              <div
                className="flex items-center gap-1 p-4 border-b border-slate-100 overflow-x-auto"
                role="group"
                aria-label="Filtrar por status"
              >
                {FILTERS.map((f) => (
                  <button
                    key={f.key}
                    onClick={() => setFilter(f.key)}
                    aria-pressed={filter === f.key}
                    className={`flex items-center gap-1.5 min-h-11 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                      filter === f.key
                        ? "bg-blue-600 text-white"
                        : "text-slate-600 hover:bg-slate-100"
                    }`}
                  >
                    {f.label}
                    <span
                      className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                        filter === f.key ? "bg-blue-500 text-white" : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {f.count}
                    </span>
                  </button>
                ))}
              </div>

              {/* Linhas */}
              {isLoading ? (
                <div className="p-4">
                  <RowsSkeleton />
                </div>
              ) : students.length === 0 ? (
                <div className="p-6">
                  <EmptyState
                    icon={Users}
                    title="Nenhum aluno cadastrado"
                    description="Cadastre o primeiro aluno para começar a controlar as mensalidades."
                    action={{
                      label: "Cadastrar aluno",
                      href: "/dashboard/student/new-student",
                    }}
                  />
                </div>
              ) : monthView.length === 0 && notStartedStudents.length > 0 ? (
                <div className="p-6">
                  <EmptyState
                    icon={Users}
                    title="Nenhuma mensalidade neste mês"
                    description={
                      notStartedStudents.length === 1
                        ? notStartedStudents[0].isPreEnrollment()
                          ? `${notStartedStudents[0].name} inicia em ${startMonthLabel(notStartedStudents[0].supportStartDate)} (pré-matrícula) — as cobranças começam no mês de início.`
                          : `${notStartedStudents[0].name} começou em ${startMonthLabel(notStartedStudents[0].supportStartDate)} — não há mensalidades antes disso.`
                        : `Os alunos cadastrados começam a partir de ${startMonthLabel(
                            notStartedStudents
                              .map((s) => s.supportStartDate)
                              .sort()[0]
                          )} — não há mensalidades antes disso.`
                    }
                  />
                </div>
              ) : filtered.length === 0 ? (
                <div className="p-6">
                  <EmptyState
                    icon={CheckCircle}
                    title="Nenhum aluno nesta categoria"
                    description="Nenhuma mensalidade corresponde ao filtro selecionado neste mês."
                    action={{
                      label: "Mostrar todos",
                      onClick: () => setFilter("all"),
                    }}
                  />
                </div>
              ) : (
                <div className="divide-y divide-slate-50 px-2 py-2">
                  {filtered.map((item) => (
                    <PaymentRow
                      key={item.student.id}
                      item={item}
                      month={viewMonth}
                      year={viewYear}
                      onRegister={() => setModalItem(item)}
                      onEdit={() => setModalItem(item)}
                    />
                  ))}
                </div>
              )}

              {/* ── Fora do período do contrato ── */}
              {!isLoading && outsideContractView.length > 0 && (
                <div className="border-t border-slate-100 px-4 py-4">
                  <p className="text-sm font-semibold text-slate-700">
                    Fora do período do contrato
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5 mb-3">
                    Sem cobrança neste mês: a mensalidade só existe dentro
                    do período do contrato. Renove o contrato no cadastro
                    do aluno para voltar a cobrar.
                  </p>
                  <div className="divide-y divide-slate-50">
                    {outsideContractView.map((item) => (
                      <PaymentRow
                        key={item.student.id}
                        item={item}
                        month={viewMonth}
                        year={viewYear}
                        onRegister={() => setModalItem(item)}
                        onEdit={() => setModalItem(item)}
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </>
  );
}
