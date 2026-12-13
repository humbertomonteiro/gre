"use client";

import { useState } from "react";
import { Clock, Users, Eye, Pencil, Trash2, AlertTriangle } from "lucide-react";
import { useStudent } from "../contexts/StudentsContext";
import { useClasse } from "../contexts/ClassesContext";
import { ClassEntity } from "@/core/domain/entities";
import ClassDetailsCard from "./DetailsClass";
import OptionsMenu from "./ui/OptionsMenu";
import Modal from "./ui/Modal";
import SubmitButton from "./ui/SubmitButton";
import { makeUpdateClassUseCase } from "@/core/main/factories/class/makeUpdateClassUseCase";
import { makeDeleteClassUseCase } from "@/core/main/factories/class/makeDeleteClassUseCase";
import { UpdateClassProps } from "@/core/types/entities";
import { useToast } from "./feedback/Toast";
import { friendlyErrorMessage } from "@/app/lib/friendlyError";

// ─── Modal de confirmação ─────────────────────────────────────────────────────

function DeleteConfirmModal({
  classItem,
  studentCount,
  onConfirm,
  onCancel,
  isLoading,
}: {
  classItem: ClassEntity;
  studentCount: number;
  onConfirm: () => void;
  onCancel: () => void;
  isLoading: boolean;
}) {
  return (
    <Modal titleId="delete-class-title" onClose={onCancel} panelClassName="max-w-sm">
      <div className="p-6">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-10 h-10 bg-red-100 rounded-xl flex items-center justify-center shrink-0">
            <AlertTriangle className="w-5 h-5 text-red-700" aria-hidden="true" />
          </div>
          <div>
            <h3 id="delete-class-title" className="text-base font-bold text-slate-800">
              Apagar turma
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">Esta ação não pode ser desfeita</p>
          </div>
        </div>

        <p className="text-sm text-slate-600 mb-2">
          Tem certeza que deseja apagar a turma{" "}
          <span className="font-semibold text-slate-800">{classItem.name}</span>?
        </p>

        {studentCount > 0 && (
          <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 mb-4">
            Esta turma possui <strong>{studentCount} {studentCount === 1 ? "aluno" : "alunos"}</strong> vinculado{studentCount === 1 ? "" : "s"}. Os alunos não serão apagados, mas ficarão sem turma.
          </p>
        )}

        <div className="flex gap-3 mt-4">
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

interface ClassCardProps {
  index: number;
  classItem: ClassEntity;
}

export default function ClassCard({ index, classItem }: ClassCardProps) {
  const { students } = useStudent();
  const { updateClass, deleteClass } = useClasse();
  const toast = useToast();

  const [isDetailsOpen, setIsDetailsOpen] = useState(false);
  const [detailsMode, setDetailsMode] = useState<"view" | "edit">("view");
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const studentCount = students?.filter((s) => s.classId === classItem.id).length ?? 0;

  const handleViewDetails = () => {
    setDetailsMode("view");
    setIsDetailsOpen(true);
  };

  const handleEdit = () => {
    setDetailsMode("edit");
    setIsDetailsOpen(true);
  };

  const handleSaveClass = async (
    updatedClass: UpdateClassProps
  ): Promise<{ error?: string }> => {
    const updateClasse = makeUpdateClassUseCase();
    const result = await updateClasse.execute(classItem.id, updatedClass);
    if (result.isSuccess && result.value) {
      updateClass(result.value);
      toast.success("Turma atualizada com sucesso.");
      return {};
    }
    return {
      error: friendlyErrorMessage(result.error, "Não foi possível salvar a turma."),
    };
  };

  const handleDeleteConfirm = async () => {
    if (isDeleting) return;
    setIsDeleting(true);
    try {
      const uc = makeDeleteClassUseCase();
      const result = await uc.execute(classItem.id);
      if (result.isSuccess) {
        deleteClass(classItem.id);
        toast.success(`Turma ${classItem.name} apagada.`);
        setShowDeleteModal(false);
      } else {
        toast.error(
          friendlyErrorMessage(result.error, "Não foi possível apagar a turma.")
        );
      }
    } catch (error) {
      toast.error(
        friendlyErrorMessage(error, "Não foi possível apagar a turma.")
      );
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <>
      {showDeleteModal && (
        <DeleteConfirmModal
          classItem={classItem}
          studentCount={studentCount}
          onConfirm={handleDeleteConfirm}
          onCancel={() => setShowDeleteModal(false)}
          isLoading={isDeleting}
        />
      )}

      <div
        key={index}
        className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6 hover:shadow-md transition-shadow group"
      >
        <div className="flex items-start justify-between mb-4">
          <div className="flex-1 min-w-0">
            <h3 className="text-base font-semibold text-slate-800 truncate mb-1">
              {classItem.name}
            </h3>
            <div className="flex items-center gap-2 text-sm text-slate-600">
              <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{classItem.time}</span>
            </div>
          </div>

          <OptionsMenu
            label={`Opções de ${classItem.name}`}
            items={[
              {
                label: "Ver detalhes",
                icon: <Eye className="w-4 h-4 text-slate-500" aria-hidden="true" />,
                onClick: handleViewDetails,
              },
              {
                label: "Editar",
                icon: <Pencil className="w-4 h-4 text-slate-500" aria-hidden="true" />,
                onClick: handleEdit,
              },
              {
                label: "Apagar turma",
                icon: <Trash2 className="w-4 h-4" aria-hidden="true" />,
                onClick: () => setShowDeleteModal(true),
                danger: true,
              },
            ]}
          />
        </div>

        <div className="flex items-center justify-between mb-4">
          <span
            className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${
              classItem.isActive
                ? "bg-green-100 text-green-700"
                : "bg-slate-100 text-slate-600"
            }`}
          >
            {classItem.isActive ? "Ativa" : "Inativa"}
          </span>

          <span className="flex items-center gap-1.5 text-sm text-slate-600">
            <Users className="w-3.5 h-3.5" aria-hidden="true" />
            {studentCount} {studentCount === 1 ? "aluno" : "alunos"}
          </span>
        </div>

        <div className="flex gap-2 pt-4 border-t border-slate-100">
          <button
            onClick={handleViewDetails}
            className="flex-1 min-h-11 py-2 text-sm text-blue-700 hover:bg-blue-50 rounded-lg transition-colors font-medium"
          >
            Ver detalhes
          </button>
          <button
            onClick={handleEdit}
            className="flex-1 min-h-11 py-2 text-sm text-slate-700 hover:bg-slate-50 rounded-lg transition-colors font-medium"
          >
            Editar
          </button>
        </div>
      </div>

      <ClassDetailsCard
        classItem={classItem}
        isOpen={isDetailsOpen}
        onClose={() => setIsDetailsOpen(false)}
        onSave={handleSaveClass}
        mode={detailsMode}
      />
    </>
  );
}
