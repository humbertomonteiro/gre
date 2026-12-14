"use client";

import { useState } from "react";
import { Student } from "@/core/domain/entities";
import { Phone, School, Users, Pencil, Trash2, Eye, AlertTriangle } from "lucide-react";
import StudentDetailsCard from "./StudentDetailsCard";
import OptionsMenu from "./ui/OptionsMenu";
import Modal from "./ui/Modal";
import SubmitButton from "./ui/SubmitButton";
import { useClasse } from "../contexts/ClassesContext";
import { useStudent } from "../contexts/StudentsContext";
import { usePricingSettings } from "../contexts/PricingSettingsContext";
import { makeDeleteStudentUseCase } from "@/core/main/factories/student/makeDeleteStudentUseCase";
import { useToast } from "./feedback/Toast";
import { friendlyErrorMessage } from "@/app/lib/friendlyError";
import { formatCents } from "@/core/application/money/money";
import { compareCivilDates, formatCivilDateBR, startMonthShortLabel, todayCivil } from "@/core/application/dates/civilDate";
import WhatsAppButton from "./WhatsAppButton";
import { guardianGreetingMessage } from "@/core/application/whatsapp/whatsappLink";

// ─── Modal de confirmação de exclusão ────────────────────────────────────────

function DeleteConfirmModal({
  student,
  onConfirm,
  onCancel,
  isLoading,
}: {
  student: Student;
  onConfirm: () => void;
  onCancel: () => void;
  isLoading: boolean;
}) {
  const [typedName, setTypedName] = useState("");
  const nameMatches =
    typedName.trim().toLowerCase() === student.name.trim().toLowerCase();

  return (
    <Modal titleId="delete-student-title" onClose={onCancel} panelClassName="max-w-sm">
      <div className="p-6">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-10 h-10 bg-red-100 rounded-xl flex items-center justify-center shrink-0">
            <AlertTriangle className="w-5 h-5 text-red-700" aria-hidden="true" />
          </div>
          <div>
            <h3 id="delete-student-title" className="text-base font-bold text-slate-800">
              Apagar aluno
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">Esta ação não pode ser desfeita</p>
          </div>
        </div>

        <p className="text-sm text-slate-600 mb-4">
          Tem certeza que deseja apagar{" "}
          <span className="font-semibold text-slate-800">{student.name}</span>?
          O cadastro, as anotações e as mensalidades deste aluno serão
          removidos permanentemente. Para confirmar, digite o nome do aluno:
        </p>

        <label htmlFor="delete-student-confirm" className="sr-only">
          Digite o nome do aluno para confirmar a exclusão
        </label>
        <input
          id="delete-student-confirm"
          type="text"
          value={typedName}
          onChange={(e) => setTypedName(e.target.value)}
          placeholder={student.name}
          autoComplete="off"
          className="w-full min-h-11 px-3 py-2.5 border border-slate-500 rounded-xl text-sm text-gray-700 mb-6 focus:outline-none focus:ring-2 focus:ring-red-600 focus:border-red-600"
          disabled={isLoading}
        />

        <div className="flex gap-3">
          <button
            onClick={onCancel}
            disabled={isLoading}
            data-autofocus
            className="flex-1 min-h-11 py-2.5 border border-slate-500 rounded-xl text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 transition-colors"
          >
            Cancelar
          </button>
          <SubmitButton
            onClick={onConfirm}
            disabled={!nameMatches}
            loading={isLoading}
            loadingLabel="Apagando…"
            variant="danger"
            className="flex-1"
          >
            Apagar
          </SubmitButton>
        </div>
      </div>
    </Modal>
  );
}

// ─── Card principal ───────────────────────────────────────────────────────────

export default function StudentCard({ student }: { student: Student }) {
  const { settings: pricingSettings } = usePricingSettings();
  const { classes } = useClasse();
  const { deleteStudent } = useStudent();
  const toast = useToast();

  const [isDetailsOpen, setIsDetailsOpen] = useState(false);
  const [mode, setMode] = useState<"view" | "edit">("view");
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const studentClass = classes?.find((cls) => cls.id === student.classId);

  const openDetails = () => {
    setMode("view");
    setIsDetailsOpen(true);
  };

  const openEdit = () => {
    setMode("edit");
    setIsDetailsOpen(true);
  };

  const handleDeleteConfirm = async () => {
    if (isDeleting) return;
    setIsDeleting(true);
    try {
      const uc = makeDeleteStudentUseCase();
      const result = await uc.execute(student.id);
      if (result.isSuccess) {
        deleteStudent(student.id);
        toast.success(`Aluno ${student.name} apagado.`);
        setShowDeleteModal(false);
      } else {
        toast.error(
          friendlyErrorMessage(result.error, "Não foi possível apagar o aluno.")
        );
      }
    } catch (error) {
      toast.error(
        friendlyErrorMessage(error, "Não foi possível apagar o aluno.")
      );
    } finally {
      setIsDeleting(false);
    }
  };

  const formatCurrency = (cents: number) => formatCents(cents);

  const formatDate = (date: string) => formatCivilDateBR(date);

  const isActive = compareCivilDates(student.supportStartDate, todayCivil()) <= 0;

  return (
    <>
      {showDeleteModal && (
        <DeleteConfirmModal
          student={student}
          onConfirm={handleDeleteConfirm}
          onCancel={() => setShowDeleteModal(false)}
          isLoading={isDeleting}
        />
      )}

      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6 hover:shadow-md transition-shadow group">
        {/* Header */}
        <div className="flex items-start justify-between mb-4">
          <div className="flex-1 min-w-0">
            <h3 className="text-base font-semibold text-slate-800 truncate">
              {student.name}
            </h3>
            <div className="mt-2 space-y-1.5">
              <div className="flex items-center gap-2 text-sm text-slate-600">
                <School className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">{student.grade} • {student.schoolName}</span>
              </div>
              <div className="flex items-center gap-2 text-sm text-slate-600">
                <Phone className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{student.phone}</span>
              </div>
              <div className="flex items-center gap-2 text-sm text-slate-600">
                <Users className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">{student.guardianName}</span>
              </div>
            </div>
          </div>

          <OptionsMenu
            label={`Opções de ${student.name}`}
            items={[
              {
                label: "Ver detalhes",
                icon: <Eye className="w-4 h-4 text-slate-500" aria-hidden="true" />,
                onClick: openDetails,
              },
              {
                label: "Editar",
                icon: <Pencil className="w-4 h-4 text-slate-500" aria-hidden="true" />,
                onClick: openEdit,
              },
              {
                label: "Apagar aluno",
                icon: <Trash2 className="w-4 h-4" aria-hidden="true" />,
                onClick: () => setShowDeleteModal(true),
                danger: true,
              },
            ]}
          />
        </div>

        {/* Status + valor */}
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span
              className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${
                isActive ? "bg-green-100 text-green-700" : "bg-yellow-100 text-yellow-800"
              }`}
            >
              {isActive
                ? "Ativo"
                : `Pré-matrícula · inicia em ${startMonthShortLabel(student.supportStartDate)}`}
            </span>
            {student.dataConsentStatus() === "revoked" ? (
              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-red-100 text-red-700">
                Consentimento revogado
              </span>
            ) : (
              student.isDataConsentPending() && (
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-amber-100 text-amber-700">
                  Consentimento pendente
                </span>
              )
            )}
            {(() => {
              const contract = student.contractInfo(undefined, pricingSettings);
              if (contract.status === "rescindido")
                return (
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-slate-200 text-slate-700">
                    Contrato rescindido
                  </span>
                );
              if (contract.status === "vencido")
                return (
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-red-100 text-red-700">
                    Contrato vencido
                  </span>
                );
              if (contract.needsAttention)
                return (
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-amber-100 text-amber-800">
                    Contrato vence em {contract.daysToEnd}{" "}
                    {contract.daysToEnd === 1 ? "dia" : "dias"}
                  </span>
                );
              return null;
            })()}
          </div>
          <span className="text-sm font-semibold text-slate-800">
            {formatCurrency(student.monthlyPaymentCents)}
          </span>
        </div>

        {/* Datas */}
        <div className="text-xs text-slate-500 space-y-0.5 mb-4">
          <p>Início: {formatDate(student.supportStartDate)}</p>
          <p>Turma: {studentClass?.name ?? "Não definida"}</p>
        </div>

        {/* Ações */}
        <div className="flex gap-2 pt-4 border-t border-slate-100">
          <WhatsAppButton
            phone={student.phone}
            message={guardianGreetingMessage({
              guardianName: student.guardianName,
              studentName: student.name,
            })}
            studentName={student.name}
          />
          <button
            onClick={openDetails}
            className="flex-1 min-h-11 py-2 text-sm text-blue-700 hover:bg-blue-50 rounded-lg transition-colors font-medium"
          >
            Ver detalhes
          </button>
          <button
            onClick={openEdit}
            className="flex-1 min-h-11 py-2 text-sm text-slate-700 hover:bg-slate-50 rounded-lg transition-colors font-medium"
          >
            Editar
          </button>
        </div>

        <StudentDetailsCard
          student={student}
          isOpen={isDetailsOpen}
          onClose={() => setIsDetailsOpen(false)}
          mode={mode}
        />
      </div>
    </>
  );
}
