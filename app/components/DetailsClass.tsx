"use client";

import { useRef, useState } from "react";
import { X, Save, Edit, Clock, Users, Calendar } from "lucide-react";
import { ClassEntity } from "@/core/domain/entities";
import { ClassProps } from "@/core/types/entities";
import { useStudent } from "@/app/contexts/StudentsContext";
import Modal from "./ui/Modal";
import FormField, { inputClassName } from "./ui/FormField";
import SubmitButton from "./ui/SubmitButton";
import {
  CLASS_FORM_ORDER,
  FieldErrors,
  focusFirstFieldError,
  validateClassForm,
} from "@/app/lib/fieldErrors";

interface ClassDetailsCardProps {
  classItem: ClassEntity;
  isOpen: boolean;
  onClose: () => void;
  onSave: (updatedClass: ClassEntity) => Promise<{ error?: string }>;
  mode?: "view" | "edit";
}

export default function ClassDetailsCard({
  classItem,
  isOpen,
  onClose,
  onSave,
  mode = "view",
}: ClassDetailsCardProps) {
  const { students } = useStudent();
  const [isEditing, setIsEditing] = useState(mode === "edit");
  const [editedClass, setEditedClass] = useState<ClassProps>(classItem.toDTO());
  const [isLoading, setIsLoading] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [saveError, setSaveError] = useState("");
  const formRef = useRef<HTMLFormElement>(null);

  // Reset do formulário quando a turma/modo muda (ajuste durante a
  // renderização, padrão recomendado pelo React em vez de useEffect).
  const [prevClassItem, setPrevClassItem] = useState(classItem);
  const [prevMode, setPrevMode] = useState(mode);
  if (classItem !== prevClassItem || mode !== prevMode) {
    setPrevClassItem(classItem);
    setPrevMode(mode);
    setEditedClass(classItem.toDTO());
    setIsEditing(mode === "edit");
    setFieldErrors({});
    setSaveError("");
  }

  if (!isOpen) return null;

  const classStudents =
    students?.filter((s) => s.classId === classItem.id) || [];

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading) return;

    const errors = validateClassForm(editedClass);
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      focusFirstFieldError(errors, CLASS_FORM_ORDER, formRef.current ?? document);
      return;
    }

    setIsLoading(true);
    setSaveError("");
    try {
      const result = ClassEntity.create(editedClass);
      if (!result.isSuccess || !result.value) {
        setSaveError(
          result.error?.message ?? "Não foi possível salvar a turma."
        );
        return;
      }
      const data = result.value.toDTO();
      const { error } = await onSave(data as ClassEntity);
      if (error) {
        setSaveError(error);
        return;
      }
      setIsEditing(false);
      onClose();
    } catch {
      setSaveError("Não foi possível salvar a turma. Tente novamente.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleCancel = () => {
    if (mode === "edit") {
      onClose();
    } else {
      setEditedClass(classItem.toDTO());
      setIsEditing(false);
      setFieldErrors({});
      setSaveError("");
    }
  };

  return (
    <Modal
      titleId="class-details-title"
      onClose={onClose}
      panelClassName="max-w-2xl max-h-[90vh] overflow-hidden flex flex-col"
    >
      {/* Header */}
      <div className="flex items-center justify-between p-6 border-b border-slate-200 shrink-0">
        <div>
          <h2 id="class-details-title" className="text-xl font-bold text-slate-800">
            {isEditing ? "Editar Turma" : "Detalhes da Turma"}
          </h2>
          <p className="text-slate-600 text-sm mt-1">
            {isEditing
              ? "Modifique os dados da turma"
              : "Informações completas da turma"}
          </p>
        </div>
        <button
          onClick={onClose}
          aria-label="Fechar"
          className="flex items-center justify-center min-w-11 min-h-11 hover:bg-slate-100 rounded-lg transition-colors"
        >
          <X className="w-5 h-5 text-slate-600" aria-hidden="true" />
        </button>
      </div>

      {isEditing ? (
        <form
          ref={formRef}
          onSubmit={handleSave}
          noValidate
          className="flex flex-col flex-1 overflow-hidden min-h-0"
        >
          {/* Content */}
          <div className="p-6 overflow-y-auto flex-1 min-h-0">
            <div className="space-y-6">
              <FormField
                name="name"
                label="Nome da Turma"
                required
                error={fieldErrors.name}
              >
                <input
                  type="text"
                  value={editedClass.name}
                  onChange={(e) => {
                    setEditedClass({ ...editedClass, name: e.target.value });
                    setFieldErrors((prev) => ({ ...prev, name: "" }));
                  }}
                  className={inputClassName(Boolean(fieldErrors.name))}
                  placeholder="Digite o nome da turma"
                  disabled={isLoading}
                />
              </FormField>

              <FormField
                name="time"
                label="Horário"
                required
                error={fieldErrors.time}
              >
                <input
                  type="text"
                  value={editedClass.time}
                  onChange={(e) => {
                    setEditedClass({ ...editedClass, time: e.target.value });
                    setFieldErrors((prev) => ({ ...prev, time: "" }));
                  }}
                  className={inputClassName(Boolean(fieldErrors.time))}
                  placeholder="Ex: Segunda e Quarta, 14:00-16:00"
                  disabled={isLoading}
                />
              </FormField>

              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id="isActive"
                  checked={editedClass.isActive}
                  onChange={(e) =>
                    setEditedClass({
                      ...editedClass,
                      isActive: e.target.checked,
                    })
                  }
                  disabled={isLoading}
                  className="w-5 h-5 text-blue-600 border-slate-500 rounded focus:ring-blue-600"
                />
                <label
                  htmlFor="isActive"
                  className="text-sm text-slate-700 min-h-11 flex items-center cursor-pointer"
                >
                  Turma ativa
                </label>
              </div>

              {saveError && (
                <p
                  role="alert"
                  className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg p-3"
                >
                  {saveError}
                </p>
              )}
            </div>
          </div>

          {/* Footer */}
          <div className="flex justify-end gap-3 p-6 border-t border-slate-200 bg-slate-50 shrink-0">
            <button
              type="button"
              onClick={handleCancel}
              disabled={isLoading}
              className="min-h-11 px-4 py-2 text-slate-700 border border-slate-500 rounded-lg hover:bg-slate-100 transition-colors disabled:opacity-50"
            >
              Cancelar
            </button>
            <SubmitButton type="submit" loading={isLoading}>
              <Save className="w-4 h-4" aria-hidden="true" />
              Salvar Alterações
            </SubmitButton>
          </div>
        </form>
      ) : (
        <>
          {/* Content */}
          <div className="p-6 overflow-y-auto flex-1 min-h-0">
            <div className="space-y-6">
              {/* View Mode */}
              <div className="grid grid-cols-1 gap-6">
                <div className="bg-slate-50 rounded-lg p-4">
                  <h3 className="font-medium text-slate-700 mb-2">
                    Informações Básicas
                  </h3>
                  <div className="space-y-3">
                    <div className="flex items-center gap-3">
                      <Clock className="w-4 h-4 text-slate-500" aria-hidden="true" />
                      <div>
                        <p className="text-sm text-slate-600">Horário</p>
                        <p className="font-medium text-slate-800">
                          {classItem.time}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      <Users className="w-4 h-4 text-slate-500" aria-hidden="true" />
                      <div>
                        <p className="text-sm text-slate-600">
                          Total de Alunos
                        </p>
                        <p className="font-medium text-slate-800">
                          {classStudents.length} aluno
                          {classStudents.length !== 1 ? "s" : ""}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      <Calendar className="w-4 h-4 text-slate-500" aria-hidden="true" />
                      <div>
                        <p className="text-sm text-slate-600">Status</p>
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${
                            classItem.isActive
                              ? "bg-green-100 text-green-700"
                              : "bg-slate-100 text-slate-600"
                          }`}
                        >
                          {classItem.isActive ? "Ativa" : "Inativa"}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Lista de Alunos */}
              {classStudents.length > 0 && (
                <div>
                  <h3 className="font-medium text-slate-700 mb-3">
                    Alunos Matriculados
                  </h3>
                  <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                    {classStudents.map((student) => (
                      <div
                        key={student.id}
                        className="p-3 border-b border-slate-100 last:border-b-0 hover:bg-slate-50"
                      >
                        <p className="font-medium text-slate-800">
                          {student.name}
                        </p>
                        <p className="text-sm text-slate-600">
                          {student.guardianName}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Footer */}
          <div className="flex justify-end gap-3 p-6 border-t border-slate-200 bg-slate-50 shrink-0">
            <button
              onClick={onClose}
              className="min-h-11 px-4 py-2 text-slate-700 border border-slate-500 rounded-lg hover:bg-slate-100 transition-colors"
            >
              Fechar
            </button>
            <button
              onClick={() => setIsEditing(true)}
              className="flex items-center gap-2 min-h-11 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
            >
              <Edit className="w-4 h-4" aria-hidden="true" />
              Editar Turma
            </button>
          </div>
        </>
      )}
    </Modal>
  );
}
