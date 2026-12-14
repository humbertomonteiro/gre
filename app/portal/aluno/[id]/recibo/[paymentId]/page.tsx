"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Printer } from "lucide-react";
import { formatDateBR } from "../../../../lib";
import { formatCents } from "@/core/application/money/money";
import { usePortalData } from "../../../../usePortalData";

interface ReceiptView {
  studentName: string;
  guardianName: string;
  schoolName: string;
  competenceLabel: string;
  amountCents: number;
  amountLabel: string;
  paidAtDate: string;
  dueDate: string;
  expectedValueCents: number;
  discountCents: number;
  isSettlementCharge: boolean;
  installmentLabel: string | null;
  promoDiscountCents: number;
  promoDiscounts: Array<{ description: string; amountCents: number }>;
}

/** Recibo imprimível de uma mensalidade paga. */
export default function PortalReciboPage() {
  const { id, paymentId } = useParams<{ id: string; paymentId: string }>();
  const { data: receipt, error } = usePortalData<ReceiptView>(
    `/api/portal/students/${id}/receipt/${paymentId}`
  );

  if (error) {
    return (
      <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-5 text-red-800">
        <p className="font-medium">Recibo indisponível.</p>
        <p className="mt-1 text-sm">{error}</p>
      </div>
    );
  }

  if (!receipt) {
    return <p className="text-slate-600">Carregando recibo...</p>;
  }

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
          Recibo de pagamento
        </h1>
        <p className="mt-1 text-sm text-slate-600">{receipt.schoolName}</p>

        <dl className="mt-6 space-y-3 text-slate-800">
          <div>
            <dt className="text-sm text-slate-500">Aluno</dt>
            <dd className="font-medium">{receipt.studentName}</dd>
          </div>
          <div>
            <dt className="text-sm text-slate-500">Responsável</dt>
            <dd className="font-medium">{receipt.guardianName}</dd>
          </div>
          <div>
            <dt className="text-sm text-slate-500">Competência</dt>
            <dd className="font-medium">
              {receipt.installmentLabel
                ? `${receipt.installmentLabel} — ${receipt.competenceLabel}`
                : receipt.competenceLabel}
            </dd>
          </div>
          <div>
            <dt className="text-sm text-slate-500">Vencimento</dt>
            <dd className="font-medium">{formatDateBR(receipt.dueDate)}</dd>
          </div>
          <div>
            <dt className="text-sm text-slate-500">Data do pagamento</dt>
            <dd className="font-medium">{formatDateBR(receipt.paidAtDate)}</dd>
          </div>
          {!receipt.isSettlementCharge &&
            (receipt.discountCents > 0 || receipt.promoDiscountCents > 0) && (
              <>
                <div>
                  <dt className="text-sm text-slate-500">
                    {receipt.installmentLabel
                      ? "Valor da parcela"
                      : "Mensalidade"}
                  </dt>
                  <dd className="font-medium">
                    {formatCents(receipt.expectedValueCents)}
                  </dd>
                </div>
                {receipt.promoDiscounts.map((line, index) => (
                  <div key={index}>
                    <dt className="text-sm text-slate-500">
                      {line.description}
                    </dt>
                    <dd className="font-medium">
                      − {formatCents(line.amountCents)}
                    </dd>
                  </div>
                ))}
                {receipt.promoDiscountCents > 0 && (
                  <div>
                    <dt className="text-sm text-slate-500">Valor líquido</dt>
                    <dd className="font-medium">
                      {formatCents(
                        receipt.expectedValueCents - receipt.promoDiscountCents
                      )}
                    </dd>
                  </div>
                )}
                {receipt.discountCents > 0 && (
                  <div>
                    <dt className="text-sm text-slate-500">
                      Desconto de pontualidade
                    </dt>
                    <dd className="font-medium">
                      − {formatCents(receipt.discountCents)}
                    </dd>
                  </div>
                )}
              </>
            )}
          <div>
            <dt className="text-sm text-slate-500">Valor recebido</dt>
            <dd className="text-lg font-semibold">{receipt.amountLabel}</dd>
          </div>
        </dl>

        <p className="mt-8 text-sm text-slate-600">
          Recebemos de {receipt.guardianName} o valor de {receipt.amountLabel}{" "}
          referente{" "}
          {receipt.isSettlementCharge
            ? "ao acerto de rescisão"
            : receipt.installmentLabel
              ? `à ${receipt.installmentLabel.toLowerCase()} (${receipt.competenceLabel})`
              : `à mensalidade de ${receipt.competenceLabel}`}{" "}
          do aluno{" "}
          {receipt.studentName}.
        </p>

        <div className="mt-10">
          <div className="border-t border-slate-300 w-64" />
          <p className="mt-2 text-sm text-slate-600">{receipt.schoolName}</p>
        </div>
      </article>
    </div>
  );
}
