"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { DollarSign, Pencil, Undo2, X } from "lucide-react";
import Modal from "@/app/components/ui/Modal";
import { useToast } from "@/app/components/feedback/Toast";
import { STATUS_CONFIG } from "@/app/components/paymentStatusConfig";
import WhatsAppButton from "@/app/components/WhatsAppButton";
import { StudentPaymentView, useMonthlyPayment } from "@/app/contexts/MonthlyPaymentContext";
import { usePricingSettings } from "@/app/contexts/PricingSettingsContext";
import { usePaymentHistory } from "@/app/contexts/usePaymentHistory";
import { formatCents } from "@/core/application/money/money";
import {
  formatCivilDateBR,
  todayCivil,
} from "@/core/application/dates/civilDate";
import {
  guardianGreetingMessage,
  overdueWhatsAppMessage,
} from "@/core/application/whatsapp/whatsappLink";
import { PAYMENT_METHOD_LABELS } from "@/core/types/entities";
import {
  CANCELLATION_RULE_LABELS,
  isCancellationRule,
} from "@/core/application/finance/cancellationFee";
import { contractStatusLabel } from "@/core/application/contract/contract";

const MONTHS = [
  "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro",
];

function DetailRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-1.5">
      <dt className="text-sm text-slate-500 shrink-0">{label}</dt>
      <dd className="text-sm font-medium text-slate-800 text-right">{value}</dd>
    </div>
  );
}

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-3">
      <h3 className="text-sm font-bold text-slate-800 mb-1">{title}</h3>
      {children}
    </section>
  );
}

interface FinanceDetailModalProps {
  item: StudentPaymentView;
  /** Nome da turma do aluno (null = sem turma). */
  className: string | null;
  month: number;
  year: number;
  onClose: () => void;
  /** Abre o modal de registrar/editar pagamento para esta cobrança. */
  onOpenPayment: () => void;
}

/**
 * Detalhe da cobrança sem sair do Financeiro: aluno, contrato,
 * a cobrança selecionada (com demonstrativo quando é taxa de
 * cancelamento) e o histórico de pagamentos com recibos.
 */
export default function FinanceDetailModal({
  item,
  className,
  month,
  year,
  onClose,
  onOpenPayment,
}: FinanceDetailModalProps) {
  const toast = useToast();
  const { settings: pricingSettings } = usePricingSettings();
  const { updatePayment } = useMonthlyPayment();
  const { history, isLoading: historyLoading, loadHistory } = usePaymentHistory();
  const [confirmUndo, setConfirmUndo] = useState(false);
  const [isUndoing, setIsUndoing] = useState(false);

  const {
    student,
    payment,
    computedStatus,
    dueDate,
    expectedValueCents,
    amountDueCents,
    daysLate,
    onTimeDiscountCents,
    isSettlementCharge,
    promoDiscountCents,
    promoDiscounts,
    netValueCents,
    installmentLabel,
  } = item;
  const isInstallments = installmentLabel !== null;
  const cfg = STATUS_CONFIG[computedStatus];
  const contract = student.contractInfo(undefined, pricingSettings);
  const plan = student.pricingPlan;
  const terminationFee = student.contractTerminationFee;
  const settlement = payment?.settlement;

  useEffect(() => {
    void loadHistory(student.id, student.supportStartDate);
  }, [loadHistory, student.id, student.supportStartDate]);

  const sortedHistory = [...history].sort(
    (a, b) => b.year - a.year || b.month - a.month
  );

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

  const lateFeeCents =
    computedStatus === "overdue" ? amountDueCents - netValueCents : 0;

  const handleUndo = async () => {
    if (!payment || isUndoing) return;
    setIsUndoing(true);
    const result = await updatePayment(payment.id, {
      status: "pending",
      paidValueCents: 0,
      discountCents: 0,
    });
    setIsUndoing(false);
    if (result.error) {
      toast.error(result.error);
      return;
    }
    toast.success("Pagamento desfeito. A cobrança voltou a ficar em aberto.");
    onClose();
  };

  return (
    <Modal
      titleId="finance-detail-title"
      onClose={onClose}
      panelClassName="max-w-lg"
    >
      <div className="flex items-center justify-between p-6 border-b border-slate-100">
        <div className="min-w-0">
          <h2
            id="finance-detail-title"
            className="text-base font-bold text-slate-800"
          >
            {student.name}
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            {isSettlementCharge
              ? (payment?.label ?? "Acerto de rescisão")
              : installmentLabel
                ? `${installmentLabel} — ${MONTHS[month - 1]} de ${year}`
                : `Mensalidade de ${MONTHS[month - 1]} de ${year}`}
          </p>
        </div>
        <button
          onClick={onClose}
          aria-label="Fechar"
          className="flex items-center justify-center min-w-11 min-h-11 hover:bg-slate-100 rounded-lg transition-colors shrink-0"
        >
          <X className="w-5 h-5 text-slate-500" aria-hidden="true" />
        </button>
      </div>

      <div className="p-6 space-y-4 max-h-[70vh] overflow-y-auto">
        {/* ── Cobrança ── */}
        <Section title="Cobrança">
          <dl>
            <DetailRow
              label="Status"
              value={
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold ${cfg.bg} ${cfg.text}`}
                >
                  {cfg.icon}
                  {cfg.label}
                </span>
              }
            />
            <DetailRow label="Vencimento" value={formatCivilDateBR(dueDate)} />
            <DetailRow
              label={isInstallments ? "Valor da parcela" : "Valor"}
              value={formatCents(expectedValueCents)}
            />
            {promoDiscounts.map((line, index) => (
              <DetailRow
                key={index}
                label={line.description}
                value={
                  <span className="text-green-700">
                    − {formatCents(line.amountCents)}
                  </span>
                }
              />
            ))}
            {promoDiscountCents > 0 && (
              <DetailRow
                label="Valor líquido"
                value={formatCents(netValueCents)}
              />
            )}
            {computedStatus === "pending" && onTimeDiscountCents > 0 && (
              <DetailRow
                label="Com desconto até o vencimento"
                value={
                  <span className="text-green-700">
                    {formatCents(amountDueCents)} (−
                    {formatCents(onTimeDiscountCents)})
                  </span>
                }
              />
            )}
            {computedStatus === "overdue" && (
              <>
                <DetailRow
                  label="Atraso"
                  value={`${daysLate} dia${daysLate === 1 ? "" : "s"}`}
                />
                <DetailRow
                  label="Multa por atraso"
                  value={formatCents(lateFeeCents)}
                />
                <DetailRow
                  label="Valor atualizado"
                  value={
                    <span className="text-red-700">
                      {formatCents(amountDueCents)}
                    </span>
                  }
                />
              </>
            )}
            {computedStatus === "paid" && payment && (
              <>
                <DetailRow
                  label="Pago em"
                  value={
                    payment.paidAtDate
                      ? formatCivilDateBR(payment.paidAtDate)
                      : "—"
                  }
                />
                <DetailRow
                  label="Valor pago"
                  value={formatCents(
                    payment.paidValueCents ?? expectedValueCents
                  )}
                />
                {(payment.discountCents ?? 0) > 0 && (
                  <DetailRow
                    label="Desconto de pontualidade"
                    value={
                      <span className="text-green-700">
                        {formatCents(payment.discountCents ?? 0)}
                      </span>
                    }
                  />
                )}
                {payment.paymentMethod && (
                  <DetailRow
                    label="Forma de pagamento"
                    value={PAYMENT_METHOD_LABELS[payment.paymentMethod]}
                  />
                )}
                {payment.notes && (
                  <DetailRow label="Observação" value={payment.notes} />
                )}
              </>
            )}
          </dl>

          {isSettlementCharge && settlement && (
            <div className="mt-2 bg-white border border-amber-200 rounded-lg px-3 py-2">
              <p className="text-sm font-semibold text-slate-800">
                {isCancellationRule(settlement.rule)
                  ? CANCELLATION_RULE_LABELS[settlement.rule]
                  : "Recálculo pela tabela do contrato"}
              </p>
              <dl>
                <DetailRow
                  label="Rescisão em"
                  value={formatCivilDateBR(settlement.terminationDate)}
                />
                <DetailRow
                  label="Período utilizado"
                  value={`${settlement.usedMonths} de ${settlement.contractedMonths} meses`}
                />
                {settlement.rule === "percentual-restante" ? (
                  <>
                    <DetailRow
                      label="Valor restante do contrato"
                      value={formatCents(settlement.remainingValueCents ?? 0)}
                    />
                    <DetailRow
                      label="Percentual aplicado"
                      value={`${((settlement.percentBps ?? 0) / 100).toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`}
                    />
                  </>
                ) : settlement.rule === "fixa" ? (
                  <DetailRow
                    label="Taxa fixa"
                    value={formatCents(settlement.fixedCents ?? 0)}
                  />
                ) : settlement.rule === "manual" ? (
                  <DetailRow
                    label="Valor definido na rescisão"
                    value={formatCents(
                      settlement.amountCents ?? expectedValueCents
                    )}
                  />
                ) : (
                  <>
                    <DetailRow
                      label={
                        contract.billingMode === "parcelas-semestre"
                          ? "Parcela do período utilizado (tabela)"
                          : "Mensalidade do período utilizado (tabela)"
                      }
                      value={formatCents(settlement.usedMonthlyCents)}
                    />
                    <DetailRow
                      label={
                        contract.billingMode === "parcelas-semestre"
                          ? "Parcela cobrada"
                          : "Mensalidade cobrada"
                      }
                      value={formatCents(settlement.chargedMonthlyCents)}
                    />
                    <DetailRow
                      label={
                        contract.billingMode === "parcelas-semestre"
                          ? "Diferença × parcelas usadas"
                          : "Diferença × meses usados"
                      }
                      value={`${formatCents(settlement.monthlyDifferenceCents)} × ${settlement.usedMonths}`}
                    />
                  </>
                )}
                <DetailRow
                  label="Taxa de cancelamento"
                  value={formatCents(
                    settlement.amountCents ?? expectedValueCents
                  )}
                />
              </dl>
            </div>
          )}
        </Section>

        {/* ── Aluno ── */}
        <Section title="Aluno">
          <dl>
            <DetailRow label="Nome" value={student.name} />
            <DetailRow label="Série/ano" value={student.grade} />
            <DetailRow label="Turma" value={className ?? "Sem turma"} />
            <DetailRow label="Responsável" value={student.guardianName} />
            <DetailRow label="Telefone" value={student.phone} />
          </dl>
          <div className="flex items-center gap-2 mt-2">
            <WhatsAppButton
              phone={student.phone}
              message={whatsappMessage}
              studentName={student.name}
            />
            <span className="text-sm text-slate-600">
              {computedStatus === "overdue"
                ? "Cobrar pelo WhatsApp"
                : "Falar com o responsável"}
            </span>
          </div>
        </Section>

        {/* ── Contrato ── */}
        <Section title="Contrato">
          <dl>
            <DetailRow
              label="Situação"
              value={contractStatusLabel(contract.status)}
            />
            <DetailRow
              label="Período"
              value={`${formatCivilDateBR(contract.startDate)} a ${
                contract.endDate
                  ? formatCivilDateBR(contract.endDate)
                  : "indeterminado"
              }`}
            />
            <DetailRow
              label={
                contract.billingMode === "parcelas-semestre"
                  ? "Valor da parcela"
                  : "Mensalidade"
              }
              value={formatCents(student.monthlyPaymentCents)}
            />
            {contract.billingMode === "parcelas-semestre" &&
              contract.semester && (
                <DetailRow
                  label="Calendário letivo"
                  value={`${contract.semester.name} — aulas de ${formatCivilDateBR(contract.semester.startDate)} a ${formatCivilDateBR(contract.semester.endDate)}`}
                />
              )}
            {plan && (
              <DetailRow
                label="Plano contratado"
                value={
                  contract.billingMode === "parcelas-semestre"
                    ? `${plan.level} · ${plan.semesterName} · ${plan.months} ${plan.months === 1 ? "parcela" : "parcelas"} — ${formatCents(plan.tableMonthlyCents)}/parcela na tabela`
                    : `${plan.level} · ${plan.semesterName} · ${plan.months} ${plan.months === 1 ? "mês" : "meses"} — ${formatCents(plan.tableMonthlyCents)}/mês na tabela`
                }
              />
            )}
            {contract.status === "rescindido" && terminationFee && (
              <DetailRow
                label="Taxa de cancelamento"
                value={`${CANCELLATION_RULE_LABELS[terminationFee.rule]}: ${formatCents(terminationFee.amountCents)}`}
              />
            )}
          </dl>
        </Section>

        {/* ── Histórico ── */}
        <Section title="Histórico de pagamentos">
          {historyLoading ? (
            <p className="text-sm text-slate-500 py-2">Carregando…</p>
          ) : sortedHistory.length === 0 ? (
            <p className="text-sm text-slate-500 py-2">
              Nenhum pagamento registrado ainda.
            </p>
          ) : (
            <ul className="divide-y divide-slate-200">
              {sortedHistory.map((entry) => {
                const isPaid = entry.status === "paid";
                const isLate =
                  !isPaid && entry.dueDate < todayCivil();
                return (
                  <li
                    key={entry.id}
                    className="flex items-center justify-between gap-3 py-2"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-800">
                        {entry.kind === "acerto-rescisao"
                          ? (entry.label ?? "Acerto de rescisão")
                          : `${MONTHS[entry.month - 1]} de ${entry.year}`}
                      </p>
                      <p className="text-xs text-slate-500">
                        {isPaid
                          ? `Pago${entry.paidAtDate ? ` em ${formatCivilDateBR(entry.paidAtDate)}` : ""}${entry.paymentMethod ? ` · ${PAYMENT_METHOD_LABELS[entry.paymentMethod]}` : ""}`
                          : isLate
                            ? `Atrasado · venceu em ${formatCivilDateBR(entry.dueDate)}`
                            : `Em aberto · vence em ${formatCivilDateBR(entry.dueDate)}`}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-sm font-semibold text-slate-800">
                        {formatCents(
                          isPaid
                            ? (entry.paidValueCents ?? entry.expectedValueCents)
                            : entry.expectedValueCents
                        )}
                      </span>
                      {isPaid && (
                        <Link
                          href={`/dashboard/student/${student.id}/documentos?doc=recibo&payment=${entry.id}`}
                          className="inline-flex items-center min-h-11 px-2 text-sm font-medium text-blue-700 hover:underline"
                        >
                          Recibo
                        </Link>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          <Link
            href={`/dashboard/student/${student.id}/documentos`}
            className="inline-flex items-center min-h-11 text-sm font-medium text-blue-700 hover:underline mt-1"
          >
            Documentos do aluno (contrato, recibos, termo de rescisão)
          </Link>
        </Section>
      </div>

      {/* ── Ações ── */}
      <div className="p-6 pt-0 space-y-3">
        {confirmUndo ? (
          <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 space-y-3">
            <p className="text-sm text-red-800">
              Desfazer este pagamento? A cobrança volta a ficar em aberto.
            </p>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => setConfirmUndo(false)}
                disabled={isUndoing}
                className="flex-1 min-h-11 py-2.5 border border-slate-500 rounded-xl text-slate-700 text-sm font-medium hover:bg-slate-50 disabled:opacity-50"
              >
                Manter pagamento
              </button>
              <button
                type="button"
                onClick={() => void handleUndo()}
                disabled={isUndoing}
                className="flex-1 min-h-11 py-2.5 bg-red-600 text-white rounded-xl text-sm font-medium hover:bg-red-700 disabled:opacity-50"
              >
                {isUndoing ? "Desfazendo…" : "Desfazer"}
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap gap-3">
            {(computedStatus === "pending" ||
              computedStatus === "overdue") && (
              <button
                type="button"
                onClick={onOpenPayment}
                className="flex-1 min-w-44 min-h-11 py-2.5 bg-blue-600 text-white rounded-xl text-sm font-semibold hover:bg-blue-700 inline-flex items-center justify-center gap-2"
              >
                <DollarSign className="w-4 h-4" aria-hidden="true" />
                Registrar pagamento
              </button>
            )}
            {computedStatus === "paid" && (
              <>
                <button
                  type="button"
                  onClick={onOpenPayment}
                  className="flex-1 min-w-44 min-h-11 py-2.5 bg-blue-600 text-white rounded-xl text-sm font-semibold hover:bg-blue-700 inline-flex items-center justify-center gap-2"
                >
                  <Pencil className="w-4 h-4" aria-hidden="true" />
                  Editar pagamento
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmUndo(true)}
                  className="flex-1 min-w-44 min-h-11 py-2.5 border border-red-300 rounded-xl text-red-700 text-sm font-medium hover:bg-red-50 inline-flex items-center justify-center gap-2"
                >
                  <Undo2 className="w-4 h-4" aria-hidden="true" />
                  Desfazer pagamento
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              className="flex-1 min-w-32 min-h-11 py-2.5 border border-slate-500 rounded-xl text-slate-700 text-sm font-medium hover:bg-slate-50"
            >
              Fechar
            </button>
          </div>
        )}
      </div>
    </Modal>
  );
}
