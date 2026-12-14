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
  Search,
} from "lucide-react";
import { useMonthlyPayment, StudentPaymentView } from "@/app/contexts/MonthlyPaymentContext";
import { useStudent } from "@/app/contexts/StudentsContext";
import { usePricingSettings } from "@/app/contexts/PricingSettingsContext";
import { useClasse } from "@/app/contexts/ClassesContext";
import FinanceDetailModal from "@/app/components/finance/FinanceDetailModal";
import {
  FinanceSort,
  FinanceStatusFilter,
  NO_CLASS_FILTER,
  filterFinanceViews,
  financeStatusCounts,
  summarizeFinanceMonth,
} from "@/app/contexts/financeListView";
import { PAYMENT_METHOD_LABELS, PaymentMethod } from "@/core/types/entities";
import type { Student } from "@/core/domain/entities";
import { STATUS_CONFIG } from "@/app/components/paymentStatusConfig";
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
  CancellationFeeConfig,
  CancellationFeeMode,
  LateFeeConfig,
  LateFeeMode,
  bpsToPercent,
  lateFeePerMonthCents,
  percentToBps,
} from "@/core/application/finance/financeSettings";
import { CANCELLATION_RULE_LABELS } from "@/core/application/finance/cancellationFee";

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
    promoDiscountCents,
    promoDiscounts,
    netValueCents,
    installmentLabel,
  } = item;
  const isInstallments = installmentLabel !== null;
  // O desconto configurado vale pela data do pagamento informada,
  // mesmo se hoje a mensalidade já está vencida (pagamento
  // retroativo em dia).
  const onTimeDiscountCents = configuredDiscountCents;

  const isEdit = !!payment;

  const [paidAt, setPaidAt] = useState(payment?.paidAtDate ?? todayCivil());
  // Pagamento até o vencimento já vem com o desconto de
  // pontualidade aplicado sobre o líquido (após o promocional),
  // exceto no acerto de rescisão.
  const discountedFor = (date: string) =>
    !isSettlementCharge && date <= dueDate
      ? Math.max(0, netValueCents - onTimeDiscountCents)
      : computedStatus === "overdue"
        ? amountDueCents
        : netValueCents;
  const [paidValue, setPaidValue] = useState(
    formatCentsInput(
      payment?.paidValueCents ? payment.paidValueCents : discountedFor(paidAt)
    )
  );
  const [paidValueTouched, setPaidValueTouched] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod | "">(
    payment?.paymentMethod ?? ""
  );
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
        paymentMethod: paymentMethod || undefined,
        notes: notes || undefined,
        status: "paid",
      });
    } else {
      result = await registerPayment(
        student,
        paidValueCents,
        paidAt,
        notes || undefined,
        paymentMethod || undefined
      );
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
    parsedPaidCents === null ? 0 : parsedPaidCents - netValueCents;
  const hasDiff = parsedPaidCents !== null && diffCents !== 0;
  // Valor devido para a data informada (com desconto em dia ou
  // multa em atraso). Pagamento parcial com saldo em aberto não
  // é suportado pelo modelo atual (um registro por cobrança):
  // salvar um valor menor quita a cobrança por esse valor.
  const dueForDateCents = discountedFor(paidAt);
  const isPartial =
    parsedPaidCents !== null && parsedPaidCents < dueForDateCents;

  return (
    <Modal titleId="payment-modal-title" onClose={onClose}>
      {/* Header */}
      <div className="flex items-center justify-between p-6 border-b border-slate-100">
        <div>
          <h2 id="payment-modal-title" className="text-base font-bold text-slate-800">
            {isEdit ? "Editar Pagamento" : "Registrar Pagamento"}
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            {student.name}
            {installmentLabel && <> · {installmentLabel}</>}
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

      <form ref={formRef} onSubmit={handleSave} noValidate>
        {/* Body */}
        <div className="p-6 space-y-4">
          {/* Info read-only */}
          <div className="flex gap-3">
            <div className="flex-1 bg-slate-50 rounded-xl p-3">
              <p className="text-xs text-slate-500">
                {isInstallments ? "Valor da parcela" : "Mensalidade"}
              </p>
              <p className="text-sm font-semibold text-slate-800 mt-0.5">
                {currency(expectedValueCents)}
              </p>
              {promoDiscounts.map((line, index) => (
                <p key={index} className="text-xs text-green-700 mt-0.5">
                  {line.description}: − {currency(line.amountCents)}
                </p>
              ))}
              {promoDiscountCents > 0 && (
                <p className="text-xs text-slate-600 mt-0.5">
                  Valor líquido: {currency(netValueCents)}
                </p>
              )}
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
                aplicado: {currency(Math.max(0, netValueCents - onTimeDiscountCents))}{" "}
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
                  ? `+ ${currency(diffCents)} acima do valor líquido (juros/multa)`
                  : !isSettlementCharge &&
                      paidAt <= dueDate &&
                      Math.abs(diffCents) <= onTimeDiscountCents
                    ? `${currency(Math.abs(diffCents))} de desconto de pontualidade`
                    : `${currency(Math.abs(diffCents))} abaixo do valor líquido`}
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

          {isPartial && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
              <p className="text-xs font-medium text-amber-800">
                Valor menor que o devido ({currency(dueForDateCents)}).
                Pagamento parcial com saldo em aberto ainda não é
                suportado: ao confirmar, a cobrança será marcada como
                paga por {currency(parsedPaidCents ?? 0)}. Para manter
                o restante em aberto, registre o valor total quando
                ele for pago.
              </p>
            </div>
          )}

          {/* Forma de pagamento */}
          <FormField name="paymentMethod" label="Forma de pagamento (opcional)">
            <select
              value={paymentMethod}
              onChange={(e) =>
                setPaymentMethod(e.target.value as PaymentMethod | "")
              }
              className={inputClassName(false, "text-gray-700")}
              disabled={isLoading}
            >
              <option value="">Não informar</option>
              {(
                Object.entries(PAYMENT_METHOD_LABELS) as [
                  PaymentMethod,
                  string,
                ][]
              ).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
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
            {isEdit ? "Salvar" : "Confirmar pagamento"}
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

// ─── modal da taxa de cancelamento ───────────────────────────────────────────

function cancellationSummary(config: CancellationFeeConfig): string {
  switch (config.mode) {
    case "tabela":
      return "recálculo pela tabela do contrato";
    case "fixa":
      return `taxa fixa de ${currency(config.fixedCents)}`;
    case "percentual-restante":
      return `${bpsToPercent(config.percentBps).toLocaleString("pt-BR", { maximumFractionDigits: 2 })}% do valor restante do contrato`;
    case "sem-taxa":
      return "sem taxa";
  }
}

function CancellationFeeModal({ onClose }: { onClose: () => void }) {
  const toast = useToast();
  const { cancellationFeeConfig, updateCancellationFeeConfig } =
    useMonthlyPayment();
  const [mode, setMode] = useState<CancellationFeeMode>(
    cancellationFeeConfig.mode
  );
  const [fixedInput, setFixedInput] = useState(
    formatCentsInput(cancellationFeeConfig.fixedCents)
  );
  const [percentInput, setPercentInput] = useState(
    bpsToPercent(cancellationFeeConfig.percentBps).toLocaleString("pt-BR", {
      maximumFractionDigits: 2,
    })
  );
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const parsedFixed = parseMoneyInput(fixedInput);
  const parsedPercent = Number(
    percentInput.replace(/\./g, "").replace(",", ".")
  );

  // Exemplo: contrato de 7 meses a R$ 140, rescindido com 3 meses
  // usados (restam 4 × R$ 140 = R$ 560).
  const exampleRemainingCents = 4 * 14000;
  const exampleFeeCents =
    mode === "fixa"
      ? (parsedFixed ?? 0)
      : mode === "percentual-restante" && Number.isFinite(parsedPercent)
        ? Math.round((exampleRemainingCents * percentToBps(parsedPercent)) / 10000)
        : mode === "tabela"
          ? 12000
          : 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === "fixa" && (parsedFixed === null || parsedFixed < 0)) {
      setError("Informe um valor fixo válido (ex.: 100,00).");
      return;
    }
    if (
      mode === "percentual-restante" &&
      (!Number.isFinite(parsedPercent) ||
        parsedPercent < 0 ||
        parsedPercent > 100)
    ) {
      setError("Informe um percentual entre 0 e 100 (ex.: 10).");
      return;
    }
    setError(null);
    setIsSaving(true);
    const result = await updateCancellationFeeConfig({
      mode,
      fixedCents: parsedFixed ?? cancellationFeeConfig.fixedCents,
      percentBps: Number.isFinite(parsedPercent)
        ? percentToBps(parsedPercent)
        : cancellationFeeConfig.percentBps,
    });
    setIsSaving(false);
    if (result.error) {
      toast.error(result.error);
      return;
    }
    toast.success("Regra de cancelamento atualizada.");
    onClose();
  };

  const MODES: { value: CancellationFeeMode; hint: string }[] = [
    {
      value: "tabela",
      hint: "Recalcula o período utilizado pela tabela do plano e cobra a diferença.",
    },
    {
      value: "fixa",
      hint: "Um valor fixo cobrado no cancelamento antecipado.",
    },
    {
      value: "percentual-restante",
      hint: "Percentual sobre os meses restantes do contrato × mensalidade.",
    },
    { value: "sem-taxa", hint: "O cancelamento não gera taxa." },
  ];

  return (
    <Modal titleId="cancellation-fee-modal-title" onClose={onClose}>
      <div className="flex items-center justify-between p-6 border-b border-slate-100">
        <div>
          <h2
            id="cancellation-fee-modal-title"
            className="text-base font-bold text-slate-800"
          >
            Taxa de cancelamento
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Regra padrão para rescisão antecipada do contrato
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
            Esta é a regra padrão. Na hora de rescindir um contrato, ela
            pode ser trocada — inclusive por um valor manual — sempre
            com a prévia do cálculo. A taxa vira cobrança no financeiro
            e fica registrada no termo de rescisão.
          </p>

          <fieldset className="space-y-3">
            <legend className="text-sm font-semibold text-slate-700">
              Regra padrão
            </legend>
            {MODES.map((option) => (
              <label
                key={option.value}
                className="flex items-start gap-3 min-h-11 cursor-pointer"
              >
                <input
                  type="radio"
                  name="cancellation-mode"
                  checked={mode === option.value}
                  onChange={() => setMode(option.value)}
                  className="w-4 h-4 mt-1 accent-blue-600"
                />
                <span>
                  <span className="block text-sm font-medium text-slate-800">
                    {CANCELLATION_RULE_LABELS[option.value]}
                  </span>
                  <span className="block text-xs text-slate-500">
                    {option.hint}
                  </span>
                </span>
              </label>
            ))}
          </fieldset>

          {mode === "fixa" && (
            <FormField
              name="cancellationFixed"
              label="Valor fixo (R$)"
              error={error ?? undefined}
            >
              <input
                type="text"
                inputMode="decimal"
                value={fixedInput}
                onChange={(e) => {
                  setFixedInput(e.target.value);
                  setError(null);
                }}
                className={inputClassName(Boolean(error), "text-slate-800 text-sm")}
                disabled={isSaving}
              />
            </FormField>
          )}

          {mode === "percentual-restante" && (
            <FormField
              name="cancellationPercent"
              label="Percentual sobre o valor restante (%)"
              error={error ?? undefined}
            >
              <input
                type="text"
                inputMode="decimal"
                value={percentInput}
                onChange={(e) => {
                  setPercentInput(e.target.value);
                  setError(null);
                }}
                className={inputClassName(Boolean(error), "text-slate-800 text-sm")}
                disabled={isSaving}
              />
            </FormField>
          )}

          <div className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-3">
            <p className="text-sm text-slate-600">
              Exemplo: contrato de 7 meses a {currency(14000)}/mês,
              rescindido com 3 meses utilizados → taxa de{" "}
              <strong className="text-slate-800">
                {currency(exampleFeeCents)}
              </strong>
              {mode === "tabela"
                ? " (pela tabela, 3 meses custam R$ 180/mês: diferença de R$ 40 × 3)."
                : mode === "percentual-restante"
                  ? ` (sobre os ${currency(exampleRemainingCents)} restantes).`
                  : "."}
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
  className,
  month,
  year,
  onRegister,
  onOpenDetail,
}: {
  item: StudentPaymentView;
  className: string | null;
  month: number;
  year: number;
  onRegister: () => void;
  onOpenDetail: () => void;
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
    installmentLabel,
    promoDiscounts,
    promoDiscountCents,
    netValueCents,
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

  const subtitle = isSettlementCharge
    ? (payment?.label ?? "Acerto de rescisão")
    : [
        installmentLabel,
        className ? `${student.grade} · ${className}` : student.grade,
      ]
        .filter(Boolean)
        .join(" · ");

  const valueLine =
    computedStatus === "paid"
      ? `Pago: ${currency(payment?.paidValueCents ?? expectedValueCents)}`
      : computedStatus === "overdue"
        ? `${currency(amountDueCents)} · ${daysLate} dia${daysLate === 1 ? "" : "s"} de atraso`
        : computedStatus === "pending" && onTimeDiscountCents > 0
          ? `${currency(amountDueCents)} com desconto até o vencimento`
          : currency(netValueCents);

  return (
    <div className="rounded-xl hover:bg-slate-50 transition-colors">
      <div className="flex items-start gap-3 p-4 pb-2">
        {/* Área principal: abre o detalhe da cobrança */}
        <button
          type="button"
          onClick={onOpenDetail}
          aria-label={
            isSettlementCharge
              ? `Ver detalhes da taxa de cancelamento de ${student.name}`
              : `Ver detalhes da cobrança de ${student.name}`
          }
          className="flex items-start gap-3 flex-1 min-w-0 min-h-11 text-left rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
        >
          <span className="w-10 h-10 rounded-xl bg-blue-100 flex items-center justify-center shrink-0">
            <span className="text-xs font-bold text-blue-700" aria-hidden="true">
              {student.name.split(" ").slice(0, 2).map((n) => n[0]).join("")}
            </span>
          </span>
          <span className="flex-1 min-w-0">
            <span className="block text-sm font-semibold text-slate-800">
              {student.name}
            </span>
            <span className="block text-xs text-slate-500">{subtitle}</span>
            <span className="block text-xs text-slate-500 mt-0.5">
              Vence em {formatCivilDateBR(dueDate)}
            </span>
          </span>
          <span className="text-right shrink-0">
            <span
              className={`block text-base font-bold ${
                computedStatus === "overdue"
                  ? "text-red-700"
                  : computedStatus === "paid"
                    ? "text-green-700"
                    : "text-slate-800"
              }`}
            >
              {currency(
                computedStatus === "paid"
                  ? (payment?.paidValueCents ?? expectedValueCents)
                  : amountDueCents
              )}
            </span>
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold mt-1 ${cfg.bg} ${cfg.text}`}
            >
              {cfg.icon}
              {cfg.label}
            </span>
          </span>
        </button>
      </div>

      <div className="flex items-center gap-2 px-4 pb-4">
        <p
          className={`flex-1 min-w-0 text-xs font-medium ${
            computedStatus === "overdue"
              ? "text-red-700"
              : computedStatus === "pending" && onTimeDiscountCents > 0
                ? "text-green-700"
                : "text-slate-500"
          }`}
        >
          {valueLine}
          {computedStatus === "paid" && (payment?.discountCents ?? 0) > 0
            ? ` · desconto de ${currency(payment?.discountCents ?? 0)}`
            : ""}
          {computedStatus !== "paid" && promoDiscountCents > 0 && (
            <span className="block text-green-700">
              {promoDiscounts
                .map(
                  (line) =>
                    `${line.description}: − ${currency(line.amountCents)}`
                )
                .join(" · ")}{" "}
              · líquido {currency(netValueCents)}
            </span>
          )}
        </p>
        <WhatsAppButton
          phone={student.phone}
          message={whatsappMessage}
          studentName={student.name}
        />
        {(computedStatus === "pending" || computedStatus === "overdue") && (
          <button
            type="button"
            onClick={onRegister}
            className="inline-flex items-center gap-1.5 min-h-11 px-3 py-1.5 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 transition-colors"
          >
            <DollarSign className="w-4 h-4" aria-hidden="true" />
            Registrar pagamento
          </button>
        )}
        {computedStatus === "paid" && (
          <button
            type="button"
            onClick={onRegister}
            className="inline-flex items-center gap-1.5 min-h-11 px-3 py-1.5 border border-slate-300 text-slate-700 text-sm font-medium rounded-lg hover:bg-slate-100 transition-colors"
          >
            <Pencil className="w-4 h-4" aria-hidden="true" />
            Editar
          </button>
        )}
      </div>
    </div>
  );
}

// ─── página principal ────────────────────────────────────────────────────────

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
    cancellationFeeConfig,
  } = useMonthlyPayment();
  const {
    students,
    isLoading: studentsLoading,
    loadError: studentsError,
    refresh: refreshStudents,
  } = useStudent();
  const { classes } = useClasse();
  const { settings: pricingSettings } = usePricingSettings();

  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<FinanceStatusFilter>("all");
  const [classFilter, setClassFilter] = useState<string | null>(null);
  const [sort, setSort] = useState<FinanceSort>("vencimento");
  const [modalItem, setModalItem] = useState<StudentPaymentView | null>(null);
  const [detailItem, setDetailItem] = useState<StudentPaymentView | null>(null);
  const [isLateFeeOpen, setIsLateFeeOpen] = useState(false);
  const [isCancellationOpen, setIsCancellationOpen] = useState(false);
  const [isRetrying, setIsRetrying] = useState(false);

  const classNameById = new Map(classes.map((c) => [c.id, c.name]));
  const classNameFor = (item: StudentPaymentView): string | null =>
    item.student.classId
      ? (classNameById.get(item.student.classId) ?? null)
      : null;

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
  const summary = summarizeFinanceMonth(monthView);
  const totalEsperado = summary.previstoCents;
  const totalRecebido = summary.recebidoCents;
  const totalPendente = summary.abertoCents;
  const totalAtrasado = summary.atrasadoCents;
  const totalDescontos = summary.descontosCents;

  // Contratos vencendo em até 30 dias ou já vencidos sem renovação.
  const contractsNeedingAttention = students.filter(
    (s) => s.contractInfo(undefined, pricingSettings).needsAttention
  );

  const pctRecebido =
    totalEsperado > 0
      ? Math.min(Math.round((totalRecebido / totalEsperado) * 100), 100)
      : 0;

  // ── busca, filtros e ordenação ───────────────────────────────────────────
  const filtered = filterFinanceViews(inContractView, {
    query,
    status: statusFilter,
    classId: classFilter,
    sort,
  });
  const filteredOutside = filterFinanceViews(outsideContractView, {
    query,
    status: "all",
    classId: classFilter,
    sort,
  });
  const counts = financeStatusCounts(monthView);

  const FILTERS: { key: FinanceStatusFilter; label: string; count: number }[] = [
    { key: "all",     label: "Todos",     count: counts.all },
    { key: "pending", label: "Pendentes", count: counts.pending },
    { key: "overdue", label: "Atrasados", count: counts.overdue },
    { key: "paid",    label: "Pagos",     count: counts.paid },
    { key: "future",  label: "Previstos", count: counts.future },
    { key: "acerto",  label: "Taxas de cancelamento", count: counts.acerto },
  ];

  const clearFilters = () => {
    setQuery("");
    setStatusFilter("all");
    setClassFilter(null);
  };

  return (
    <>
      {/* Modal */}
      {modalItem && (
        <PaymentModal item={modalItem} onClose={() => setModalItem(null)} />
      )}
      {detailItem && (
        <FinanceDetailModal
          item={detailItem}
          className={classNameFor(detailItem)}
          month={viewMonth}
          year={viewYear}
          onClose={() => setDetailItem(null)}
          onOpenPayment={() => {
            setModalItem(detailItem);
            setDetailItem(null);
          }}
        />
      )}
      {isLateFeeOpen && (
        <LateFeeModal onClose={() => setIsLateFeeOpen(false)} />
      )}
      {isCancellationOpen && (
        <CancellationFeeModal onClose={() => setIsCancellationOpen(false)} />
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
            <p className="text-sm text-slate-500 mt-1">
              Taxa de cancelamento: {cancellationSummary(cancellationFeeConfig)}{" "}
              <button
                type="button"
                onClick={() => setIsCancellationOpen(true)}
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
                        const info = s.contractInfo(undefined, pricingSettings);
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
            <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-4">
              {[
                { label: "Previsto no mês", value: totalEsperado, color: "text-slate-800", bg: "bg-white", border: "border-slate-200" },
                { label: "Recebido",       value: totalRecebido, color: "text-green-700", bg: "bg-green-50",  border: "border-green-100" },
                { label: "Em aberto",      value: totalPendente, color: "text-amber-700", bg: "bg-amber-50",  border: "border-amber-100" },
                { label: "Atrasado",       value: totalAtrasado, color: "text-red-700",   bg: "bg-red-50",    border: "border-red-100"   },
                { label: "Descontos concedidos", value: totalDescontos, color: "text-green-700", bg: "bg-white", border: "border-slate-200" },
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
              {/* Busca, turma e ordenação */}
              <div className="p-4 border-b border-slate-100 space-y-3">
                <div className="flex flex-col sm:flex-row gap-3">
                  <div className="relative flex-1">
                    <Search
                      className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400"
                      aria-hidden="true"
                    />
                    <label htmlFor="finance-search" className="sr-only">
                      Pesquisar aluno pelo nome
                    </label>
                    <input
                      id="finance-search"
                      type="search"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="Pesquisar pelo nome do aluno…"
                      className="w-full min-h-11 pl-9 pr-3 py-2.5 border border-slate-300 rounded-xl text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                    />
                  </div>
                  <div className="flex gap-3">
                    <div className="flex-1 sm:flex-none">
                      <label htmlFor="finance-class" className="sr-only">
                        Filtrar por turma
                      </label>
                      <select
                        id="finance-class"
                        value={classFilter ?? ""}
                        onChange={(e) =>
                          setClassFilter(e.target.value || null)
                        }
                        className="w-full sm:w-auto min-h-11 px-3 py-2.5 border border-slate-300 rounded-xl text-sm text-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                      >
                        <option value="">Todas as turmas</option>
                        {classes.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                        <option value={NO_CLASS_FILTER}>Sem turma</option>
                      </select>
                    </div>
                    <div className="flex-1 sm:flex-none">
                      <label htmlFor="finance-sort" className="sr-only">
                        Ordenar lista
                      </label>
                      <select
                        id="finance-sort"
                        value={sort}
                        onChange={(e) => setSort(e.target.value as FinanceSort)}
                        className="w-full sm:w-auto min-h-11 px-3 py-2.5 border border-slate-300 rounded-xl text-sm text-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                      >
                        <option value="vencimento">Por vencimento</option>
                        <option value="nome">Por nome</option>
                        <option value="valor">Maior valor</option>
                      </select>
                    </div>
                  </div>
                </div>

                {/* Filtros de status */}
                <div
                  className="flex items-center gap-1 overflow-x-auto"
                  role="group"
                  aria-label="Filtrar por status"
                >
                  {FILTERS.map((f) => (
                    <button
                      key={f.key}
                      onClick={() => setStatusFilter(f.key)}
                      aria-pressed={statusFilter === f.key}
                      className={`flex items-center gap-1.5 min-h-11 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                        statusFilter === f.key
                          ? "bg-blue-600 text-white"
                          : "text-slate-600 hover:bg-slate-100"
                      }`}
                    >
                      {f.label}
                      <span
                        className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                          statusFilter === f.key ? "bg-blue-500 text-white" : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {f.count}
                      </span>
                    </button>
                  ))}
                </div>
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
                    icon={query.trim() ? Search : CheckCircle}
                    title={
                      query.trim()
                        ? `Nenhum aluno encontrado para “${query.trim()}”`
                        : "Nenhum aluno nesta categoria"
                    }
                    description={
                      query.trim()
                        ? "Confira a grafia do nome ou limpe a busca para ver todos os alunos do mês."
                        : "Nenhuma mensalidade corresponde aos filtros selecionados neste mês."
                    }
                    action={{
                      label: "Limpar busca e filtros",
                      onClick: clearFilters,
                    }}
                  />
                </div>
              ) : (
                <div className="divide-y divide-slate-50 px-2 py-2">
                  {filtered.map((item) => (
                    <PaymentRow
                      key={`${item.student.id}-${item.isSettlementCharge ? "acerto" : "mensalidade"}`}
                      item={item}
                      className={classNameFor(item)}
                      month={viewMonth}
                      year={viewYear}
                      onRegister={() => setModalItem(item)}
                      onOpenDetail={() => setDetailItem(item)}
                    />
                  ))}
                </div>
              )}

              {/* ── Fora do período do contrato ── */}
              {!isLoading && filteredOutside.length > 0 && (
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
                    {filteredOutside.map((item) => (
                      <PaymentRow
                        key={`${item.student.id}-${item.isSettlementCharge ? "acerto" : "mensalidade"}`}
                        item={item}
                        className={classNameFor(item)}
                        month={viewMonth}
                        year={viewYear}
                        onRegister={() => setModalItem(item)}
                        onOpenDetail={() => setDetailItem(item)}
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
