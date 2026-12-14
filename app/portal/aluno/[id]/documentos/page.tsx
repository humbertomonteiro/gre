"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Printer } from "lucide-react";
import { formatCents } from "@/core/application/money/money";
import type { PortalStudentDetail } from "@/core/application/portal/portalTypes";
import { competenceLabel, formatDateBR } from "../../../lib";
import { usePortalData } from "../../../usePortalData";

/**
 * Documentos da família (somente leitura/impressão): resumo do
 * contrato e cronograma de parcelas gerado das mensalidades.
 */
export default function PortalDocumentosPage() {
  const { id } = useParams<{ id: string }>();
  const { data: detail, error } = usePortalData<PortalStudentDetail>(
    `/api/portal/students/${id}`
  );

  if (error) {
    return (
      <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-5 text-red-800">
        <p className="font-medium">Documentos indisponíveis.</p>
        <p className="mt-1 text-sm">{error}</p>
      </div>
    );
  }

  if (!detail) {
    return <p className="text-slate-600">Carregando documentos...</p>;
  }

  const { student, contract, payments } = detail;

  return (
    <div>
      <div className="print:hidden flex items-center justify-between gap-3">
        <Link
          href={`/portal/aluno/${id}`}
          className="inline-flex items-center gap-2 min-h-11 px-2 text-sm text-slate-600 hover:text-slate-800"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          Voltar
        </Link>
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-2 min-h-11 px-4 rounded-xl bg-blue-600 text-white text-sm hover:bg-blue-700"
        >
          <Printer className="w-4 h-4" aria-hidden="true" />
          Imprimir / Salvar PDF
        </button>
      </div>

      <article className="mt-4 rounded-2xl border border-slate-200 bg-white px-6 py-8 print:border-none print:px-0">
        <h1 className="text-xl font-semibold text-slate-900">
          Contrato e cronograma de parcelas
        </h1>
        <p className="mt-1 text-sm text-slate-600">{detail.schoolName}</p>

        <dl className="mt-6 space-y-3 text-slate-800">
          <div>
            <dt className="text-sm text-slate-500">Aluno</dt>
            <dd className="font-medium">{student.name}</dd>
          </div>
          <div>
            <dt className="text-sm text-slate-500">Responsável</dt>
            <dd className="font-medium">{detail.guardianName}</dd>
          </div>
          <div>
            <dt className="text-sm text-slate-500">Turma</dt>
            <dd className="font-medium">
              {student.className ?? "—"}
              {student.classTime ? ` · ${student.classTime}` : ""}
            </dd>
          </div>
          <div>
            <dt className="text-sm text-slate-500">Contrato</dt>
            <dd className="font-medium">
              {contract.statusLabel} · início em{" "}
              {formatDateBR(contract.startDate)}
              {contract.endDate
                ? ` · término em ${formatDateBR(contract.endDate)}`
                : ""}
            </dd>
          </div>
          <div>
            <dt className="text-sm text-slate-500">
              {contract.isInstallments ? "Valor da parcela" : "Mensalidade"}
            </dt>
            <dd className="font-medium">
              {contract.isInstallments
                ? `${contract.installments} ${contract.installments === 1 ? "parcela" : "parcelas"} de ${formatCents(contract.monthlyPaymentCents)}`
                : formatCents(contract.monthlyPaymentCents)}{" "}
              · vencimento todo dia {contract.paymentDay}
            </dd>
          </div>
          {contract.isInstallments && contract.semester && (
            <div>
              <dt className="text-sm text-slate-500">Calendário letivo</dt>
              <dd className="font-medium">
                {contract.semester.name}: aulas de{" "}
                {formatDateBR(contract.semester.startDate)} a{" "}
                {formatDateBR(contract.semester.endDate)}.
                {contract.semester.note ? ` ${contract.semester.note}` : ""}
              </dd>
            </div>
          )}
          {contract.promoDiscounts.length > 0 && (
            <div>
              <dt className="text-sm text-slate-500">Descontos concedidos</dt>
              <dd className="font-medium">
                {contract.promoDiscounts
                  .map(
                    (discount) =>
                      `${discount.description} — ${discount.valueLabel} (${discount.scopeLabel})`
                  )
                  .join("; ")}
              </dd>
            </div>
          )}
        </dl>

        <h2 className="mt-8 text-lg font-medium text-slate-900">
          Cronograma de parcelas
        </h2>
        {payments.length === 0 ? (
          <p className="mt-3 text-sm text-slate-600">
            Ainda não há parcelas registradas para este contrato.
          </p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-slate-500">
                  <th className="py-2 pr-3 font-medium">Competência</th>
                  <th className="py-2 pr-3 font-medium">Vencimento</th>
                  <th className="py-2 pr-3 font-medium">Valor</th>
                  <th className="py-2 pr-3 font-medium">
                    Desconto promocional
                  </th>
                  <th className="py-2 font-medium">Situação</th>
                </tr>
              </thead>
              <tbody>
                {payments.map((payment) => (
                  <tr
                    key={payment.id}
                    className="border-b border-slate-100 text-slate-800"
                  >
                    <td className="py-2 pr-3">
                      {payment.installmentLabel
                        ? `${payment.installmentLabel} — ${competenceLabel(payment.month, payment.year)}`
                        : competenceLabel(payment.month, payment.year)}
                    </td>
                    <td className="py-2 pr-3">
                      {formatDateBR(payment.dueDate)}
                    </td>
                    <td className="py-2 pr-3">
                      {formatCents(payment.netValueCents)}
                    </td>
                    <td className="py-2 pr-3">
                      {payment.promoDiscounts.length > 0
                        ? payment.promoDiscounts
                            .map(
                              (line) =>
                                `${line.description}: − ${formatCents(line.amountCents)}`
                            )
                            .join("; ")
                        : "—"}
                    </td>
                    <td className="py-2">{payment.statusLabel}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {contract.pricingPlan && (
          <>
            <h2 className="mt-8 text-lg font-medium text-slate-900">
              Tabela de preços do plano contratado
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              {contract.pricingPlan.semesterName} ·{" "}
              {contract.pricingPlan.level} — quanto maior o período
              contratado, menor{" "}
              {contract.isInstallments
                ? "o valor da parcela"
                : "a mensalidade"}
              . A faixa contratada está destacada.
            </p>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-slate-500">
                    <th className="py-2 pr-3 font-medium">
                      {contract.isInstallments ? "Parcelas" : "Duração"}
                    </th>
                    <th className="py-2 pr-3 font-medium">
                      {contract.isInstallments
                        ? "Valor da parcela"
                        : "Mensalidade"}
                    </th>
                    <th className="py-2 font-medium">Pagamento em dia</th>
                  </tr>
                </thead>
                <tbody>
                  {contract.pricingPlan.tiers.map((tier) => {
                    const contracted =
                      tier.months === contract.pricingPlan!.months;
                    return (
                      <tr
                        key={tier.months}
                        className={
                          contracted
                            ? "border-b border-slate-100 bg-amber-50 font-semibold text-slate-900"
                            : "border-b border-slate-100 text-slate-800"
                        }
                      >
                        <td className="py-2 pr-3">
                          {tier.months}{" "}
                          {contract.isInstallments
                            ? tier.months === 1
                              ? "parcela"
                              : "parcelas"
                            : tier.months === 1
                              ? "mês"
                              : "meses"}
                          {contracted ? " (contratado)" : ""}
                        </td>
                        <td className="py-2 pr-3">
                          {formatCents(tier.monthlyCents)}
                        </td>
                        <td className="py-2">
                          {formatCents(tier.onTimeCents)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-sm text-slate-600">
              O desconto de pontualidade de{" "}
              {formatCents(contract.pricingPlan.onTimeDiscountCents)} é
              concedido aos pagamentos realizados até a data de
              vencimento. No cancelamento antecipado, aplica-se a
              regra de cancelamento do contrato assinado — recálculo
              do período utilizado conforme esta tabela, taxa fixa,
              percentual sobre o valor restante ou a regra nele
              registrada — e o valor apurado é cobrado como taxa de
              cancelamento, demonstrado no termo de rescisão.
            </p>
          </>
        )}

        <p className="mt-8 text-xs text-slate-500">
          Documento de acompanhamento gerado pela Área do Responsável. Em
          caso de divergência, vale o contrato assinado com a escola.
        </p>
      </article>
    </div>
  );
}
