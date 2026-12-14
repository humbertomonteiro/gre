"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  FileText,
  Megaphone,
  Receipt,
  Wallet,
} from "lucide-react";
import { formatCents } from "@/core/application/money/money";
import type {
  PortalPaymentView,
  PortalStudentDetail,
} from "@/core/application/portal/portalTypes";
import {
  competenceLabel,
  formatDateBR,
  formatDateTimeBR,
} from "../../lib";
import { usePortalData } from "../../usePortalData";

function StatusBadge({ payment }: { payment: PortalPaymentView }) {
  const classes =
    payment.status === "paid"
      ? "bg-emerald-100 text-emerald-800"
      : payment.status === "overdue"
        ? "bg-red-100 text-red-800"
        : payment.status === "scheduled"
          ? "bg-slate-100 text-slate-600"
          : "bg-amber-100 text-amber-800";
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium ${classes}`}
    >
      {payment.statusLabel}
      {payment.status === "overdue" && payment.daysLate > 0
        ? ` · ${payment.daysLate} ${payment.daysLate === 1 ? "dia" : "dias"}`
        : ""}
    </span>
  );
}

/** Página do aluno no portal: resumo, pagamentos, relatórios e documentos. */
export default function PortalAlunoPage() {
  const { id } = useParams<{ id: string }>();
  const {
    data: detail,
    error: loadError,
    forbidden,
    reload: load,
  } = usePortalData<PortalStudentDetail>(`/api/portal/students/${id}`);
  const error = forbidden
    ? "Este aluno não está vinculado ao seu acesso."
    : loadError;

  if (error) {
    return (
      <div>
        <Link
          href="/portal/inicio"
          className="inline-flex items-center gap-2 min-h-11 px-2 text-sm text-slate-600 hover:text-slate-800"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          Voltar
        </Link>
        <div className="mt-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-5 text-red-800">
          <p className="font-medium">Não foi possível abrir este aluno.</p>
          <p className="mt-1 text-sm">{error}</p>
          <button
            type="button"
            onClick={load}
            className="mt-3 min-h-11 px-3 text-sm underline"
          >
            Tentar novamente
          </button>
        </div>
      </div>
    );
  }

  if (!detail) {
    return <p className="text-slate-600">Carregando informações do aluno...</p>;
  }

  const { student, contract, payments, publications, totals } = detail;
  const comunicados = publications.filter((p) => p.kind === "comunicado");
  const relatorios = publications.filter((p) => p.kind === "relatorio");

  return (
    <div>
      <Link
        href="/portal/inicio"
        className="inline-flex items-center gap-2 min-h-11 px-2 text-sm text-slate-600 hover:text-slate-800"
      >
        <ArrowLeft className="w-4 h-4" aria-hidden="true" />
        Todos os alunos
      </Link>

      <h1 className="mt-2 text-2xl font-semibold text-slate-900">
        {student.name}
      </h1>
      <p className="mt-1 text-sm text-slate-600">
        {student.grade}
        {student.className ? ` · Turma ${student.className}` : ""}
        {student.classTime ? ` · ${student.classTime}` : ""}
      </p>
      <p className="text-sm text-slate-600">
        Responsável: {detail.guardianName} · Escola: {detail.schoolName}
      </p>

      {contract.notStarted && (
        <p className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Pré-matrícula: o atendimento inicia em{" "}
          {formatDateBR(contract.startDate)}. As parcelas abaixo são o
          cronograma previsto — nenhuma cobrança vence antes do início.
        </p>
      )}

      {/* Resumo financeiro */}
      <section aria-labelledby="resumo" className="mt-6">
        <h2 id="resumo" className="text-lg font-medium text-slate-900">
          Resumo
        </h2>
        <div className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="rounded-2xl border border-slate-200 bg-white px-4 py-4">
            <p className="text-sm text-slate-600">Em aberto</p>
            <p className="mt-1 text-xl font-semibold text-slate-900">
              {formatCents(totals.openCents)}
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white px-4 py-4">
            <p className="text-sm text-slate-600">Atrasado (valor atualizado)</p>
            <p className="mt-1 text-xl font-semibold text-red-700">
              {formatCents(totals.overdueCents)}
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white px-4 py-4">
            <p className="text-sm text-slate-600">Total já pago</p>
            <p className="mt-1 text-xl font-semibold text-emerald-700">
              {formatCents(totals.paidCents)}
            </p>
          </div>
        </div>
        <div className="mt-3 rounded-2xl border border-slate-200 bg-white px-4 py-4 text-sm text-slate-700">
          <p>
            <span className="font-medium text-slate-900">Contrato:</span>{" "}
            {contract.statusLabel} · início em {formatDateBR(contract.startDate)}
            {contract.endDate
              ? ` · término em ${formatDateBR(contract.endDate)}`
              : ""}
          </p>
          <p className="mt-1">
            {contract.isInstallments
              ? `${contract.installments} ${contract.installments === 1 ? "parcela" : "parcelas"} de ${formatCents(contract.monthlyPaymentCents)}, com vencimento todo dia ${contract.paymentDay} (a primeira parcela do aluno entrante vence no primeiro dia de aula).`
              : `Mensalidade de ${formatCents(contract.monthlyPaymentCents)} com vencimento todo dia ${contract.paymentDay}.`}
          </p>
          {contract.isInstallments && contract.semester && (
            <p className="mt-1">
              {contract.semester.name}: aulas de{" "}
              {formatDateBR(contract.semester.startDate)} a{" "}
              {formatDateBR(contract.semester.endDate)}.
              {contract.semester.note ? ` ${contract.semester.note}` : ""}
            </p>
          )}
          {contract.promoDiscounts.length > 0 && (
            <div className="mt-2">
              <p className="font-medium text-slate-900">
                Descontos concedidos:
              </p>
              <ul className="mt-1 list-disc pl-5">
                {contract.promoDiscounts.map((discount, index) => (
                  <li key={index}>
                    {discount.description} — {discount.valueLabel} (
                    {discount.scopeLabel})
                  </li>
                ))}
              </ul>
            </div>
          )}
          <Link
            href={`/portal/aluno/${student.id}/documentos`}
            className="mt-2 inline-flex items-center gap-2 min-h-11 px-2 text-blue-700 hover:underline"
          >
            <FileText className="w-4 h-4" aria-hidden="true" />
            Ver contrato e cronograma de parcelas
          </Link>
        </div>
      </section>

      {/* Comunicados */}
      <section aria-labelledby="comunicados" className="mt-8">
        <h2
          id="comunicados"
          className="flex items-center gap-2 text-lg font-medium text-slate-900"
        >
          <Megaphone className="w-5 h-5" aria-hidden="true" />
          Comunicados
        </h2>
        {comunicados.length === 0 ? (
          <p className="mt-3 rounded-2xl border border-slate-200 bg-white px-4 py-4 text-sm text-slate-600">
            Nenhum comunicado publicado ainda. Quando a escola publicar um
            aviso para este aluno ou para a turma, ele aparece aqui.
          </p>
        ) : (
          <ul className="mt-3 space-y-3">
            {comunicados.map((pub) => (
              <li
                key={pub.id}
                className="rounded-2xl border border-slate-200 bg-white px-4 py-4"
              >
                <p className="font-medium text-slate-900">{pub.title}</p>
                <p className="mt-0.5 text-xs text-slate-500">
                  {formatDateTimeBR(pub.publishedAt)} · {pub.scopeLabel}
                </p>
                <p className="mt-2 whitespace-pre-line text-sm text-slate-700">
                  {pub.body}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Pagamentos */}
      <section aria-labelledby="pagamentos" className="mt-8">
        <h2
          id="pagamentos"
          className="flex items-center gap-2 text-lg font-medium text-slate-900"
        >
          <Wallet className="w-5 h-5" aria-hidden="true" />
          Pagamentos
        </h2>
        {payments.length === 0 ? (
          <p className="mt-3 rounded-2xl border border-slate-200 bg-white px-4 py-4 text-sm text-slate-600">
            Ainda não há{" "}
            {contract.isInstallments ? "parcelas" : "mensalidades"} registradas
            para este aluno.
          </p>
        ) : (
          <ul className="mt-3 space-y-3">
            {payments.map((payment) => (
              <li
                key={payment.id}
                className="rounded-2xl border border-slate-200 bg-white px-4 py-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-medium text-slate-900">
                    {payment.isSettlementCharge
                      ? (payment.label ?? "Acerto de rescisão")
                      : payment.installmentLabel
                        ? `${payment.installmentLabel} — ${competenceLabel(payment.month, payment.year)}`
                        : competenceLabel(payment.month, payment.year)}
                  </p>
                  <StatusBadge payment={payment} />
                </div>
                {payment.promoDiscounts.length > 0 && (
                  <p className="mt-1 text-sm text-emerald-700">
                    {payment.promoDiscounts
                      .map(
                        (line) =>
                          `${line.description}: − ${formatCents(line.amountCents)}`
                      )
                      .join(" · ")}
                  </p>
                )}
                <p className="mt-1 text-sm text-slate-600">
                  Vencimento em {formatDateBR(payment.dueDate)} · valor{" "}
                  {payment.promoDiscountCents > 0
                    ? formatCents(payment.netValueCents)
                    : formatCents(payment.expectedValueCents)}
                  {payment.status === "overdue"
                    ? ` · atualizado ${formatCents(payment.amountDueCents)}`
                    : (payment.status === "pending" ||
                          payment.status === "scheduled") &&
                        payment.onTimeDiscountCents > 0
                      ? ` · ${formatCents(payment.amountDueCents)} com desconto de pontualidade até o vencimento`
                      : ""}
                </p>
                {payment.status === "paid" && (
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-slate-600">
                    <span>
                      Pago em {formatDateBR(payment.paidAtDate)} ·{" "}
                      {formatCents(
                        payment.paidValueCents ?? payment.expectedValueCents
                      )}
                      {payment.discountCents > 0
                        ? ` (desconto de pontualidade de ${formatCents(payment.discountCents)})`
                        : ""}
                    </span>
                    <Link
                      href={`/portal/aluno/${student.id}/recibo/${payment.id}`}
                      className="inline-flex items-center gap-1.5 min-h-11 px-2 text-blue-700 hover:underline"
                    >
                      <Receipt className="w-4 h-4" aria-hidden="true" />
                      Recibo
                    </Link>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Relatórios */}
      <section aria-labelledby="relatorios" className="mt-8">
        <h2 id="relatorios" className="text-lg font-medium text-slate-900">
          Relatórios
        </h2>
        {relatorios.length === 0 ? (
          <p className="mt-3 rounded-2xl border border-slate-200 bg-white px-4 py-4 text-sm text-slate-600">
            Nenhum relatório publicado ainda. Os relatórios de acompanhamento
            publicados pela escola aparecerão aqui.
          </p>
        ) : (
          <ul className="mt-3 space-y-3">
            {relatorios.map((pub) => (
              <li
                key={pub.id}
                className="rounded-2xl border border-slate-200 bg-white px-4 py-4"
              >
                <p className="font-medium text-slate-900">{pub.title}</p>
                <p className="mt-0.5 text-xs text-slate-500">
                  {formatDateTimeBR(pub.publishedAt)} · {pub.scopeLabel}
                </p>
                <p className="mt-2 whitespace-pre-line text-sm text-slate-700">
                  {pub.body}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
