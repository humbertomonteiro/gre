"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ShieldCheck,
  Download,
  Trash2,
  AlertTriangle,
  FileText,
  Users,
} from "lucide-react";
import { useUser } from "@/app/contexts/UserContext";
import { useStudent } from "@/app/contexts/StudentsContext";
import { PRIVACY_POLICY_VERSION } from "@/core/application/privacy/privacyPolicy";
import {
  buildAccountExport,
  exportFileName,
} from "@/core/application/privacy/exportData";
import { FirebaseStudentRepository } from "@/core/infra/firebase/repositories/FirebaseStudentRepository";
import { FirebaseClassRepository } from "@/core/infra/firebase/repositories/FirebaseClassRepository";
import { FirebaseTransactionRepository } from "@/core/infra/firebase/repositories/FirebaseTransactionRepository";
import { FirebaseNoteRepository } from "@/core/infra/firebase/repositories/FirebaseNoteRepository";
import { FirebaseMonthlyPaymentRepository } from "@/core/infra/firebase/repositories/FirebaseMonthlyPaymentRepository";
import { FirebaseUserRepository } from "@/core/infra/firebase/repositories/FirebaseUserRepository";
import { FirebaseSchoolSettingsRepository } from "@/core/infra/firebase/repositories/FirebaseSchoolSettingsRepository";
import { FirebasePricingSettingsRepository } from "@/core/infra/firebase/repositories/FirebasePricingSettingsRepository";
import { FirebaseFinanceSettingsRepository } from "@/core/infra/firebase/repositories/FirebaseFinanceSettingsRepository";
import { makeAuthProvider } from "@/core/main/factories/auth/makeAuthProvider";
import { downloadJson } from "@/app/lib/downloadJson";
import FormField, { inputClassName } from "@/app/components/ui/FormField";
import SubmitButton from "@/app/components/ui/SubmitButton";
import { useToast } from "@/app/components/feedback/Toast";
import {
  DELETE_ACCOUNT_FORM_ORDER,
  FieldErrors,
  focusFirstFieldError,
  validateDeleteAccountForm,
} from "@/app/lib/fieldErrors";
import { friendlyErrorMessage } from "@/app/lib/friendlyError";

export default function PrivacidadeContaPage() {
  const router = useRouter();
  const toast = useToast();
  const { user, signOut } = useUser();
  const { students, isLoading: studentsLoading, loadError: studentsError } =
    useStudent();

  const [isExporting, setIsExporting] = useState(false);

  const [confirmText, setConfirmText] = useState("");
  const [password, setPassword] = useState("");
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const deleteFormRef = useRef<HTMLFormElement>(null);

  const pendingStudents = students.filter((s) => s.isDataConsentPending());
  const revokedStudents = students.filter(
    (s) => s.dataConsentStatus() === "revoked"
  );

  const handleExportAccount = async () => {
    if (!user) return;
    setIsExporting(true);
    try {
      const studentRepo = new FirebaseStudentRepository();
      const noteRepo = new FirebaseNoteRepository();
      const paymentRepo = new FirebaseMonthlyPaymentRepository();

      const [profile, schoolSettings, pricingSettings, financeSettings, allStudents, classes, transactions, payments] =
        await Promise.all([
          new FirebaseUserRepository().findByUid(user.id),
          new FirebaseSchoolSettingsRepository().get(user.id),
          new FirebasePricingSettingsRepository().get(user.id),
          new FirebaseFinanceSettingsRepository().findFinanceSettings(user.id),
          studentRepo.findByUserId(user.id),
          new FirebaseClassRepository().findByUserId(user.id),
          new FirebaseTransactionRepository().findByUserId(user.id),
          paymentRepo.findAllByUser(user.id),
        ]);

      const notesPerStudent = await Promise.all(
        allStudents.map((s) => noteRepo.findByStudentId(s.id, user.id))
      );

      const data = buildAccountExport({
        profile: profile.toDTO(),
        schoolSettings,
        pricingSettings,
        financeSettings,
        students: allStudents.map((s) => s.toDTO()),
        classes: classes.map((c) => c.toDTO()),
        transactions: transactions.map((t) => t.toDTO()),
        notes: notesPerStudent.flat().map((n) => n.toDTO()),
        payments: payments.map((p) => p.toDTO()),
      });
      downloadJson(exportFileName("meus-dados-gre"), data);
      toast.success("Arquivo com todos os seus dados gerado.");
    } catch {
      toast.error("Não foi possível exportar. Tente novamente.");
    } finally {
      setIsExporting(false);
    }
  };

  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isDeleting) return;

    const errors = validateDeleteAccountForm({ confirmText, password });
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      focusFirstFieldError(
        errors,
        DELETE_ACCOUNT_FORM_ORDER,
        deleteFormRef.current ?? document
      );
      return;
    }

    setIsDeleting(true);
    setDeleteError("");
    try {
      const auth = makeAuthProvider();
      // Reautenticação: confirma que quem pede a exclusão é o dono.
      await auth.reauthenticate(password);
      const idToken = await auth.getIdToken();
      if (!idToken) {
        setDeleteError("Sessão expirada. Faça login novamente.");
        return;
      }
      const response = await fetch("/api/account/delete", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${idToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({}),
      });
      const data = (await response.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!response.ok) {
        setDeleteError(data?.error ?? "Não foi possível excluir a conta.");
        return;
      }
      await signOut().catch(() => undefined);
      router.replace("/login");
    } catch (error) {
      // Nunca exibir a mensagem crua do Firebase (códigos em inglês).
      setDeleteError(
        friendlyErrorMessage(error, "Não foi possível excluir a conta.")
      );
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="p-6 max-w-3xl mx-auto space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
          <ShieldCheck className="w-6 h-6 text-blue-600" aria-hidden="true" />
          Privacidade e dados
        </h2>
        <p className="text-slate-500 text-sm mt-1">
          Consentimentos dos alunos, exportação e exclusão dos seus dados
          (LGPD).
        </p>
      </div>

      {/* Política */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-2">
        <p className="text-sm font-semibold text-slate-700 flex items-center gap-2">
          <FileText className="w-4 h-4 text-slate-500" />
          Política de Privacidade
        </p>
        <p className="text-sm text-slate-500">
          Versão vigente: {PRIVACY_POLICY_VERSION}. Compartilhe a página
          pública com os responsáveis ao coletar o consentimento.
        </p>
        <Link
          href="/privacidade"
          target="_blank"
          className="inline-flex items-center min-h-11 text-sm text-blue-700 font-medium hover:underline"
        >
          Abrir a Política de Privacidade
        </Link>
      </div>

      {/* Consentimentos pendentes */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
        <p className="text-sm font-semibold text-slate-700 flex items-center gap-2">
          <Users className="w-4 h-4 text-slate-500" />
          Consentimentos dos alunos
        </p>
        {studentsLoading ? (
          <p role="status" className="text-sm text-slate-500">
            Carregando consentimentos…
          </p>
        ) : studentsError ? (
          <p role="alert" className="text-sm text-red-700">
            {studentsError}
          </p>
        ) : pendingStudents.length === 0 && revokedStudents.length === 0 ? (
          <p className="text-sm text-slate-500">
            Todos os alunos estão com o consentimento de tratamento em dia.
          </p>
        ) : (
          <div className="space-y-3">
            {pendingStudents.length > 0 && (
              <div>
                <p className="text-sm text-amber-700 font-medium mb-1.5">
                  Pendentes ({pendingStudents.length}) — coletar a
                  autorização do responsável na edição do aluno:
                </p>
                <ul className="text-sm text-slate-600 space-y-1">
                  {pendingStudents.map((s) => (
                    <li key={s.id}>
                      <Link
                        href="/dashboard/student"
                        className="inline-flex items-center min-h-11 text-blue-700 hover:underline"
                      >
                        {s.name}
                      </Link>
                      {s.dataConsentStatus() === "outdated" &&
                        " (política atualizada)"}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {revokedStudents.length > 0 && (
              <div>
                <p className="text-sm text-red-700 font-medium mb-1.5">
                  Revogados ({revokedStudents.length}) — dados de saúde já
                  apagados:
                </p>
                <ul className="text-sm text-slate-600 space-y-1">
                  {revokedStudents.map((s) => (
                    <li key={s.id}>{s.name}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Exportar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
        <p className="text-sm font-semibold text-slate-700 flex items-center gap-2">
          <Download className="w-4 h-4 text-slate-500" />
          Exportar meus dados
        </p>
        <p className="text-sm text-slate-500">
          Gera um arquivo JSON com seu perfil, alunos, turmas, transações,
          anotações e mensalidades. Para exportar os dados de um único aluno
          (para entregar ao responsável), use o botão “Exportar dados” no
          cartão do aluno.
        </p>
        <SubmitButton
          onClick={handleExportAccount}
          loading={isExporting}
          loadingLabel="Gerando..."
          className="text-sm"
        >
          <Download className="w-4 h-4" aria-hidden="true" />
          Exportar todos os meus dados
        </SubmitButton>
      </div>

      {/* Excluir conta */}
      <div className="bg-white rounded-2xl border border-red-200 p-5 space-y-3">
        <p className="text-sm font-semibold text-red-700 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4" />
          Excluir minha conta
        </p>
        <p className="text-sm text-slate-500">
          Apaga permanentemente sua conta e <strong>todos</strong> os dados:
          alunos, turmas, anotações, mensalidades e transações. Esta ação
          não pode ser desfeita. Recomendamos exportar seus dados antes.
        </p>
        <form
          ref={deleteFormRef}
          onSubmit={handleDeleteAccount}
          noValidate
          className="space-y-3"
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField
              name="confirmText"
              label="Digite EXCLUIR para confirmar"
              required
              error={fieldErrors.confirmText}
            >
              <input
                type="text"
                value={confirmText}
                onChange={(e) => {
                  setConfirmText(e.target.value);
                  setFieldErrors((prev) => ({ ...prev, confirmText: "" }));
                }}
                placeholder="EXCLUIR"
                autoComplete="off"
                className={inputClassName(Boolean(fieldErrors.confirmText))}
                disabled={isDeleting}
              />
            </FormField>
            <FormField
              name="password"
              label="Sua senha atual"
              required
              error={fieldErrors.password}
            >
              <input
                type="password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setFieldErrors((prev) => ({ ...prev, password: "" }));
                }}
                placeholder="Senha"
                autoComplete="current-password"
                className={inputClassName(Boolean(fieldErrors.password))}
                disabled={isDeleting}
              />
            </FormField>
          </div>
          {deleteError && (
            <p
              role="alert"
              className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg p-3"
            >
              {deleteError}
            </p>
          )}
          <SubmitButton
            type="submit"
            variant="danger"
            loading={isDeleting}
            loadingLabel="Excluindo..."
            className="text-sm"
          >
            <Trash2 className="w-4 h-4" aria-hidden="true" />
            Excluir minha conta
          </SubmitButton>
        </form>
      </div>
    </div>
  );
}
