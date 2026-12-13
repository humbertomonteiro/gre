"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Printer, Settings2 } from "lucide-react";
import { useStudent } from "@/app/contexts/StudentsContext";
import { useClasse } from "@/app/contexts/ClassesContext";
import { useSchoolSettings } from "@/app/contexts/SchoolSettingsContext";
import { usePricingSettings } from "@/app/contexts/PricingSettingsContext";
import { ListSkeleton } from "@/app/components/feedback/Skeleton";
import ErrorState from "@/app/components/feedback/ErrorState";
import DocumentView from "@/app/components/documents/DocumentView";
import FormField, { inputClassName } from "@/app/components/ui/FormField";
import {
  DOCUMENT_CATALOG,
  DocumentId,
} from "@/core/application/documents/documentTypes";
import {
  buildDocument,
  receiptPayments,
  DocumentOptions,
} from "@/core/application/documents/buildDocuments";
import { todayCivil } from "@/core/application/dates/civilDate";
import {
  lateFeeRuleFromConfig,
  LateFeeRule,
} from "@/core/application/money/lateFee";
import { FirebaseFinanceSettingsRepository } from "@/core/infra/firebase/repositories/FirebaseFinanceSettingsRepository";
import { FirebaseMonthlyPaymentRepository } from "@/core/infra/firebase/repositories/FirebaseMonthlyPaymentRepository";
import { MonthlyPaymentProps } from "@/core/types/entities";
import { missingSchoolSettingsFields } from "@/core/types/entities/schoolSettingsTypes";

const DOCUMENT_IDS = DOCUMENT_CATALOG.map((d) => d.id);

function DocumentosContent() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const searchParams = useSearchParams();
  const docParam = searchParams.get("doc") ?? "contrato";
  const docId: DocumentId = DOCUMENT_IDS.includes(docParam as DocumentId)
    ? (docParam as DocumentId)
    : "contrato";
  const paymentParam = searchParams.get("payment") ?? undefined;

  const {
    students,
    isLoading: studentsLoading,
    loadError: studentsError,
    refresh: refreshStudents,
  } = useStudent();
  const { classes } = useClasse();
  const { settings: schoolSettings } = useSchoolSettings();
  const { settings: pricingSettings } = usePricingSettings();

  const student = students.find((s) => s.id === id);
  const studentClass = classes.find((c) => c.id === student?.classId);

  const [payments, setPayments] = useState<MonthlyPaymentProps[]>([]);
  const [paymentsError, setPaymentsError] = useState<string | null>(null);
  // Regra de multa configurada no financeiro (financeSettings);
  // null enquanto carrega — o documento usa a lacuna até a leitura.
  const [lateFeeRule, setLateFeeRule] = useState<LateFeeRule | null>(null);

  // Ajustes pontuais do documento (estado local, sem gravar no banco).
  const [authorizedPersonsText, setAuthorizedPersonsText] = useState("");
  const [pickupValidity, setPickupValidity] = useState("");
  const [noticeDeadlineDays, setNoticeDeadlineDays] = useState("10");
  const [terminationDate, setTerminationDate] = useState("");
  const [terminationReason, setTerminationReason] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("");

  useEffect(() => {
    if (!student) return;
    let cancelled = false;
    (async () => {
      try {
        const records = await new FirebaseMonthlyPaymentRepository().findByStudent(
          student.id,
          student.userId
        );
        if (!cancelled) {
          setPayments(records.map((p) => p.toDTO()));
          setPaymentsError(null);
        }
      } catch {
        if (!cancelled)
          setPaymentsError("Não foi possível carregar as mensalidades do aluno.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [student]);

  useEffect(() => {
    if (!student) return;
    let cancelled = false;
    (async () => {
      try {
        const config =
          await new FirebaseFinanceSettingsRepository().findLateFeeConfig(
            student.userId
          );
        if (!cancelled) setLateFeeRule(lateFeeRuleFromConfig(config));
      } catch {
        // Sem leitura da configuração, o documento mostra a
        // lacuna da multa em vez de um valor inventado.
        if (!cancelled) setLateFeeRule(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [student]);

  const options: DocumentOptions = useMemo(
    () => ({
      authorizedPersons: authorizedPersonsText
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean),
      pickupValidity: pickupValidity.trim() || undefined,
      noticeDeadlineDays: Number.parseInt(noticeDeadlineDays) || undefined,
      terminationDate: terminationDate || undefined,
      terminationReason: terminationReason.trim() || undefined,
      paymentMethod: paymentMethod.trim() || undefined,
      receiptPaymentId: paymentParam,
    }),
    [
      authorizedPersonsText,
      pickupValidity,
      noticeDeadlineDays,
      terminationDate,
      terminationReason,
      paymentMethod,
      paymentParam,
    ]
  );

  if (studentsLoading) {
    return (
      <div className="p-8 max-w-3xl mx-auto">
        <ListSkeleton />
      </div>
    );
  }

  if (studentsError) {
    return (
      <div className="p-8 max-w-3xl mx-auto">
        <ErrorState
          title="Não foi possível carregar o aluno"
          message={studentsError}
          onRetry={() => void refreshStudents()}
        />
      </div>
    );
  }

  if (!student) {
    return (
      <div className="p-8 text-center text-slate-600">
        <p>Aluno não encontrado.</p>
        <button
          onClick={() => router.back()}
          className="mt-4 inline-flex items-center min-h-11 px-3 text-blue-700 hover:underline text-sm"
        >
          Voltar
        </button>
      </div>
    );
  }

  const document = buildDocument(
    docId,
    {
      student: student.toDTO(),
      className: studentClass?.name ?? null,
      school: schoolSettings,
      payments,
      // Multa configurada no financeiro (percentual ou fixo),
      // lida de financeSettings e traduzida para a regra dos
      // documentos. Sem leitura, vira lacuna no texto.
      lateFeeRule,
      pricing: pricingSettings,
      today: todayCivil(),
    },
    options
  );

  const missingSchool = missingSchoolSettingsFields(schoolSettings);
  const receipts = receiptPayments(payments);

  return (
    <>
      {/* Barra de ações — não aparece na impressão */}
      <div className="print:hidden flex items-center justify-between p-4 border-b border-slate-200 bg-white sticky top-0 z-10">
        <button
          onClick={() => router.back()}
          className="flex items-center gap-2 min-h-11 px-2 text-slate-600 hover:text-slate-800 text-sm"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          Voltar
        </button>
        <button
          onClick={() => window.print()}
          className="flex items-center gap-2 min-h-11 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 text-sm"
        >
          <Printer className="w-4 h-4" aria-hidden="true" />
          Imprimir / Salvar PDF
        </button>
      </div>

      <div className="print:hidden max-w-3xl mx-auto px-4 pt-4 space-y-4">
        {/* Seletor de documento */}
        <nav aria-label="Documentos do aluno" className="flex flex-wrap gap-2">
          {DOCUMENT_CATALOG.map((entry) => (
            <Link
              key={entry.id}
              href={`/dashboard/student/${student.id}/documentos?doc=${entry.id}`}
              aria-current={entry.id === docId ? "page" : undefined}
              className={`min-h-11 px-3 py-2 rounded-lg text-sm font-medium border transition-colors ${
                entry.id === docId
                  ? "bg-blue-600 text-white border-blue-600"
                  : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"
              }`}
            >
              {entry.title}
            </Link>
          ))}
        </nav>

        {missingSchool.length > 0 && (
          <div className="flex items-start gap-3 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3">
            <Settings2 className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
            <p className="text-sm text-amber-800">
              Faltam dados da escola ({missingSchool.join(", ")}): os campos
              aparecem como lacunas para preenchimento manual.{" "}
              <Link href="/dashboard/escola" className="font-semibold underline">
                Preencher dados da escola
              </Link>
              .
            </p>
          </div>
        )}

        {paymentsError && (
          <ErrorState
            title="Mensalidades não carregadas"
            message={paymentsError}
            onRetry={() => router.refresh()}
          />
        )}

        {/* Ajustes pontuais por documento */}
        {docId === "permissao-saida" && (
          <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-4">
            <FormField
              name="authorizedPersons"
              label="Pessoas autorizadas a retirar o aluno (uma por linha)"
              hint="Se vazio, entra apenas o responsável cadastrado."
            >
              <textarea
                rows={3}
                value={authorizedPersonsText}
                onChange={(e) => setAuthorizedPersonsText(e.target.value)}
                placeholder={"Ex.:\nMaria Silva (avó)\nJoão Silva (tio)"}
                className={inputClassName(false, "text-sm resize-none")}
              />
            </FormField>
            <FormField name="pickupValidity" label="Validade da autorização">
              <input
                type="text"
                value={pickupValidity}
                onChange={(e) => setPickupValidity(e.target.value)}
                placeholder="Ex.: durante o ano letivo de 2027"
                className={inputClassName(false, "text-sm")}
              />
            </FormField>
          </div>
        )}

        {docId === "notificacao-inadimplencia" && (
          <div className="bg-white border border-slate-200 rounded-2xl p-4">
            <FormField
              name="noticeDeadlineDays"
              label="Prazo para regularização (dias)"
            >
              <input
                type="number"
                min={1}
                max={90}
                value={noticeDeadlineDays}
                onChange={(e) => setNoticeDeadlineDays(e.target.value)}
                className={inputClassName(false, "text-sm")}
              />
            </FormField>
          </div>
        )}

        {docId === "rescisao" && (
          <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-4">
            <FormField name="terminationDate" label="Data da rescisão">
              <input
                type="date"
                value={terminationDate}
                onChange={(e) => setTerminationDate(e.target.value)}
                className={inputClassName(false, "text-sm")}
              />
            </FormField>
            <FormField name="terminationReason" label="Motivo (opcional)">
              <input
                type="text"
                value={terminationReason}
                onChange={(e) => setTerminationReason(e.target.value)}
                placeholder="Ex.: mudança de cidade da família"
                className={inputClassName(false, "text-sm")}
              />
            </FormField>
            <p className="text-xs text-slate-500">
              Para encerrar a cobrança, registre também a rescisão na aba
              Contrato do aluno.
            </p>
          </div>
        )}

        {docId === "recibo" && (
          <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-4">
            {receipts.length > 0 ? (
              <FormField name="receiptPayment" label="Mensalidade paga">
                <select
                  value={paymentParam ?? receipts[0].id}
                  onChange={(e) =>
                    router.replace(
                      `/dashboard/student/${student.id}/documentos?doc=recibo&payment=${e.target.value}`
                    )
                  }
                  className={inputClassName(false, "text-sm")}
                >
                  {receipts.map((payment) => (
                    <option key={payment.id} value={payment.id}>
                      {String(payment.month).padStart(2, "0")}/{payment.year}
                      {payment.paidAtDate ? ` — pago em ${payment.paidAtDate.split("-").reverse().join("/")}` : ""}
                    </option>
                  ))}
                </select>
              </FormField>
            ) : (
              <p className="text-sm text-slate-600">
                Nenhuma mensalidade paga registrada para este aluno.
              </p>
            )}
            <FormField name="paymentMethod" label="Forma de pagamento">
              <input
                type="text"
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
                placeholder="Ex.: Pix, dinheiro, transferência"
                className={inputClassName(false, "text-sm")}
              />
            </FormField>
          </div>
        )}
      </div>

      {/* Documento */}
      <div className="max-w-3xl mx-auto p-4 sm:p-8 print:p-0 print:max-w-none">
        <DocumentView document={document} schoolName={schoolSettings?.schoolName} />
      </div>

      <style jsx global>{`
        @media print {
          body * {
            visibility: hidden;
          }
          .print\\:p-0,
          .print\\:p-0 * {
            visibility: visible;
          }
          @page {
            margin: 2cm;
          }
        }
      `}</style>
    </>
  );
}

export default function DocumentosPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 max-w-3xl mx-auto">
          <ListSkeleton />
        </div>
      }
    >
      <DocumentosContent />
    </Suspense>
  );
}
