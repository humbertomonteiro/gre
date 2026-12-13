// app/(pages)/classes/new-class/page.tsx
"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Save, Clock, Users } from "lucide-react";
import { useUser } from "@/app/contexts/UserContext";
import { useClasse } from "@/app/contexts/ClassesContext";
import { makeCreateClassUseCase } from "@/core/main/factories/class/makeCreateClassUseCase";
import FormField, { inputWithIconClassName } from "@/app/components/ui/FormField";
import SubmitButton from "@/app/components/ui/SubmitButton";
import { useToast } from "@/app/components/feedback/Toast";
import {
  CLASS_FORM_ORDER,
  FieldErrors,
  focusFirstFieldError,
  validateClassForm,
} from "@/app/lib/fieldErrors";
import { friendlyErrorMessage } from "@/app/lib/friendlyError";

export default function NewClassPage() {
  const router = useRouter();
  const toast = useToast();
  const { user } = useUser();
  const { addClass } = useClasse();
  const formRef = useRef<HTMLFormElement>(null);

  const [formData, setFormData] = useState({
    name: "",
    time: "",
    isActive: true,
  });
  const [isLoading, setIsLoading] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading) return;

    const errors = validateClassForm(formData);
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      focusFirstFieldError(errors, CLASS_FORM_ORDER, formRef.current ?? document);
      return;
    }

    if (!user) {
      toast.error("Sua sessão expirou. Faça login novamente.");
      return;
    }

    setIsLoading(true);

    try {
      const createClassUseCase = makeCreateClassUseCase();
      const result = await createClassUseCase.execute({
        id: crypto.randomUUID(),
        userId: user.id,
        name: formData.name,
        time: formData.time,
        isActive: formData.isActive,
      });

      if (result.error) {
        toast.error(
          friendlyErrorMessage(result.error, "Erro ao criar turma. Tente novamente.")
        );
        return;
      }

      if (result.value) {
        addClass(result.value.toDTO());
        toast.success("Turma criada com sucesso.");
        router.push("/dashboard/classes");
      }
    } catch (err) {
      toast.error(
        friendlyErrorMessage(err, "Erro ao criar turma. Tente novamente.")
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleChange = (field: string, value: string | boolean) => {
    setFormData((prev) => ({
      ...prev,
      [field]: value,
    }));
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  return (
    <div className="p-6">
      {/* Header */}
      <div className="flex items-center gap-4 mb-8">
        <button
          onClick={() => router.back()}
          aria-label="Voltar"
          className="flex items-center justify-center min-w-11 min-h-11 rounded-lg text-gray-700 hover:bg-slate-100 transition-colors"
        >
          <ArrowLeft className="w-5 h-5" aria-hidden="true" />
        </button>
        <div>
          <h1 className="text-2xl font-bold text-slate-800">Nova Turma</h1>
          <p className="text-slate-600 mt-1">
            Preencha os dados para criar uma nova turma
          </p>
        </div>
      </div>

      <div className="max-w-2xl">
        <form ref={formRef} onSubmit={handleSubmit} noValidate className="space-y-6">
          {/* Card do formulário */}
          <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
            <h2 className="text-lg font-semibold text-slate-800 mb-6">
              Informações da Turma
            </h2>

            <div className="space-y-6">
              {/* Nome da turma */}
              <FormField
                name="name"
                label="Nome da Turma"
                required
                error={fieldErrors.name}
              >
                <div className="relative">
                  <Users
                    className="w-5 h-5 text-slate-500 absolute left-3 top-1/2 transform -translate-y-1/2"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={formData.name}
                    onChange={(e) => handleChange("name", e.target.value)}
                    placeholder="Ex: Matemática Básica, Português Intermediário"
                    className={inputWithIconClassName(Boolean(fieldErrors.name))}
                    disabled={isLoading}
                  />
                </div>
              </FormField>

              {/* Horário */}
              <FormField
                name="time"
                label="Horário da Aula"
                required
                error={fieldErrors.time}
                hint="Descreva o horário de forma clara para os alunos"
              >
                <div className="relative">
                  <Clock
                    className="w-5 h-5 text-slate-500 absolute left-3 top-1/2 transform -translate-y-1/2"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={formData.time}
                    onChange={(e) => handleChange("time", e.target.value)}
                    placeholder="Ex: 14:00 - 15:30, Segunda e Quarta 09:00"
                    className={inputWithIconClassName(Boolean(fieldErrors.time))}
                    disabled={isLoading}
                  />
                </div>
              </FormField>

              {/* Status */}
              <fieldset>
                <legend className="block text-sm font-medium text-slate-700 mb-2">
                  Status da Turma
                </legend>
                <div className="flex gap-4">
                  <label
                    htmlFor="class-status-active"
                    className="flex items-center min-h-11 cursor-pointer"
                  >
                    <input
                      id="class-status-active"
                      type="radio"
                      name="status"
                      checked={formData.isActive}
                      onChange={() => handleChange("isActive", true)}
                      className="w-5 h-5 text-blue-600 focus:ring-blue-600"
                      disabled={isLoading}
                    />
                    <span className="ml-2 text-slate-700">Ativa</span>
                  </label>
                  <label
                    htmlFor="class-status-inactive"
                    className="flex items-center min-h-11 cursor-pointer"
                  >
                    <input
                      id="class-status-inactive"
                      type="radio"
                      name="status"
                      checked={!formData.isActive}
                      onChange={() => handleChange("isActive", false)}
                      className="w-5 h-5 text-blue-600 focus:ring-blue-600"
                      disabled={isLoading}
                    />
                    <span className="ml-2 text-slate-700">Inativa</span>
                  </label>
                </div>
              </fieldset>
            </div>
          </div>

          {/* Ações */}
          <div className="flex gap-3 justify-end">
            <button
              type="button"
              onClick={() => router.back()}
              disabled={isLoading}
              className="min-h-11 px-6 py-3 border border-slate-500 text-slate-700 rounded-lg hover:bg-slate-50 transition-colors disabled:opacity-50"
            >
              Cancelar
            </button>
            <SubmitButton
              type="submit"
              loading={isLoading}
              loadingLabel="Criando..."
              className="px-6 py-3"
            >
              <Save className="w-4 h-4" aria-hidden="true" />
              Criar Turma
            </SubmitButton>
          </div>
        </form>
      </div>
    </div>
  );
}
