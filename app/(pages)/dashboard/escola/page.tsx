"use client";

import { useRef, useState } from "react";
import { AlertTriangle, School } from "lucide-react";
import { useUser } from "@/app/contexts/UserContext";
import { useSchoolSettings } from "@/app/contexts/SchoolSettingsContext";
import FormField, { inputClassName } from "@/app/components/ui/FormField";
import SubmitButton from "@/app/components/ui/SubmitButton";
import PricingSettingsEditor from "@/app/components/PricingSettingsEditor";
import { useToast } from "@/app/components/feedback/Toast";
import {
  FieldErrors,
  focusFirstFieldError,
} from "@/app/lib/fieldErrors";
import { Student } from "@/core/domain/entities";
import {
  EMPTY_SCHOOL_SETTINGS,
  missingSchoolSettingsFields,
  normalizeSchoolSettings,
  SchoolSettings,
} from "@/core/types/entities/schoolSettingsTypes";

type SchoolFormValues = Omit<SchoolSettings, "userId" | "updatedAt">;

const FIELD_ORDER = [
  "schoolName",
  "legalResponsible",
  "documentId",
  "address",
  "phone",
  "email",
  "city",
  "state",
] as const;

function toFormValues(settings: SchoolSettings): SchoolFormValues {
  return {
    schoolName: settings.schoolName,
    legalResponsible: settings.legalResponsible,
    documentId: settings.documentId,
    address: settings.address,
    phone: settings.phone,
    email: settings.email,
    city: settings.city,
    state: settings.state,
  };
}

function validate(values: SchoolFormValues): FieldErrors {
  const errors: FieldErrors = {};
  if (values.email.trim() && !Student.isValidEmail(values.email)) {
    errors.email = "Informe um e-mail válido ou deixe o campo vazio.";
  }
  if (values.state.trim() && !/^[A-Za-z]{2}$/.test(values.state.trim())) {
    errors.state = "Informe a UF com 2 letras (ex.: CE).";
  }
  return errors;
}

function LoadingSkeleton() {
  return (
    <div
      className="p-6 max-w-3xl mx-auto space-y-6"
      role="status"
      aria-live="polite"
    >
      <p className="sr-only">Carregando dados da escola…</p>
      <div className="animate-pulse motion-reduce:animate-none space-y-6" aria-hidden="true">
        <div className="space-y-2">
          <div className="h-8 w-56 rounded-lg bg-slate-200" />
          <div className="h-4 w-96 max-w-full rounded bg-slate-200" />
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
          <div className="h-11 rounded-lg bg-slate-100" />
          <div className="h-11 rounded-lg bg-slate-100" />
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="h-11 rounded-lg bg-slate-100" />
            <div className="h-11 rounded-lg bg-slate-100" />
          </div>
          <div className="h-11 w-36 rounded-lg bg-slate-200" />
        </div>
      </div>
    </div>
  );
}

export default function EscolaPage() {
  const toast = useToast();
  const { user } = useUser();
  const { settings, isLoading, loadError, refresh, save } =
    useSchoolSettings();

  const [values, setValues] = useState<SchoolFormValues>({
    ...EMPTY_SCHOOL_SETTINGS,
  });
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [isSaving, setIsSaving] = useState(false);
  const [isDirty, setIsDirty] = useState(false);
  const [syncedSettings, setSyncedSettings] =
    useState<SchoolSettings | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  // Preenche o formulário com o que está salvo quando a configuração
  // muda (ajuste de estado na renderização, sem apagar o que a pessoa
  // já digitou nesta tela).
  if (settings !== syncedSettings) {
    setSyncedSettings(settings);
    if (settings && !isDirty) setValues(toFormValues(settings));
  }

  const updateField = (field: keyof SchoolFormValues, value: string) => {
    setIsDirty(true);
    setValues((prev) => ({ ...prev, [field]: value }));
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  const missing = missingSchoolSettingsFields(
    normalizeSchoolSettings(values, user?.id ?? "")
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving || !user) return;

    const errors = validate(values);
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      focusFirstFieldError(
        errors,
        [...FIELD_ORDER],
        formRef.current ?? document
      );
      return;
    }

    setIsSaving(true);
    const result = await save(
      normalizeSchoolSettings(values, user.id)
    );
    setIsSaving(false);

    if (result.error) {
      toast.error(result.error);
      return;
    }
    setIsDirty(false);
    toast.success("Dados da escola salvos.");
  };

  if (isLoading) return <LoadingSkeleton />;

  return (
    <div className="p-6 max-w-3xl mx-auto space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
          <School className="w-6 h-6 text-blue-600" aria-hidden="true" />
          Dados da Escola
        </h2>
        <p className="text-slate-500 text-sm mt-1">
          Estes dados aparecem nos documentos do aluno (contrato, recibos e
          notificações). Campos deixados vazios viram lacunas sublinhadas
          nos documentos, para preenchimento manual — o sistema nunca
          inventa esses dados.
        </p>
      </div>

      {loadError ? (
        <div
          role="alert"
          className="rounded-2xl border border-red-300 bg-red-50 p-5 space-y-3"
        >
          <p className="text-sm font-medium text-red-800">{loadError}</p>
          <SubmitButton
            type="button"
            variant="secondary"
            onClick={() => void refresh()}
          >
            Tentar novamente
          </SubmitButton>
        </div>
      ) : (
        <>
          {missing.length > 0 && (
            <div className="flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4">
              <AlertTriangle
                className="w-5 h-5 text-amber-600 shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <p className="text-sm text-amber-800">
                Faltam dados principais para os documentos saírem completos:{" "}
                <strong>{missing.join(", ")}</strong>. Sem eles, os
                documentos terão lacunas para preencher à mão.
              </p>
            </div>
          )}

          <form
            ref={formRef}
            onSubmit={handleSubmit}
            noValidate
            className="rounded-2xl border border-slate-200 bg-white p-5 space-y-5"
          >
            <FormField name="schoolName" label="Nome da escola">
              <input
                type="text"
                value={values.schoolName}
                onChange={(e) => updateField("schoolName", e.target.value)}
                placeholder="Ex.: Reforço Escolar Formando Futuros"
                autoComplete="organization"
                className={inputClassName()}
              />
            </FormField>

            <FormField name="legalResponsible" label="Responsável legal">
              <input
                type="text"
                value={values.legalResponsible}
                onChange={(e) =>
                  updateField("legalResponsible", e.target.value)
                }
                placeholder="Nome de quem responde pela escola"
                autoComplete="name"
                className={inputClassName()}
              />
            </FormField>

            <div className="grid gap-5 sm:grid-cols-2">
              <FormField name="documentId" label="CPF ou CNPJ">
                <input
                  type="text"
                  value={values.documentId}
                  onChange={(e) => updateField("documentId", e.target.value)}
                  placeholder="000.000.000-00"
                  inputMode="numeric"
                  className={inputClassName()}
                />
              </FormField>

              <FormField name="phone" label="Telefone">
                <input
                  type="tel"
                  value={values.phone}
                  onChange={(e) => updateField("phone", e.target.value)}
                  placeholder="(00) 00000-0000"
                  autoComplete="tel"
                  className={inputClassName()}
                />
              </FormField>
            </div>

            <FormField name="address" label="Endereço">
              <input
                type="text"
                value={values.address}
                onChange={(e) => updateField("address", e.target.value)}
                placeholder="Rua, número, bairro"
                autoComplete="street-address"
                className={inputClassName()}
              />
            </FormField>

            <FormField
              name="email"
              label="E-mail"
              error={fieldErrors.email}
            >
              <input
                type="email"
                value={values.email}
                onChange={(e) => updateField("email", e.target.value)}
                placeholder="contato@escola.com.br"
                autoComplete="email"
                className={inputClassName(Boolean(fieldErrors.email))}
              />
            </FormField>

            <div className="grid gap-5 sm:grid-cols-[1fr_8rem]">
              <FormField
                name="city"
                label="Cidade"
                hint="Usada no local de assinatura e no foro do contrato."
              >
                <input
                  type="text"
                  value={values.city}
                  onChange={(e) => updateField("city", e.target.value)}
                  placeholder="Ex.: Fortaleza"
                  autoComplete="address-level2"
                  className={inputClassName()}
                />
              </FormField>

              <FormField name="state" label="UF" error={fieldErrors.state}>
                <input
                  type="text"
                  value={values.state}
                  onChange={(e) =>
                    updateField(
                      "state",
                      e.target.value.toUpperCase().slice(0, 2)
                    )
                  }
                  placeholder="CE"
                  maxLength={2}
                  autoComplete="address-level1"
                  className={inputClassName(Boolean(fieldErrors.state))}
                />
              </FormField>
            </div>

            <SubmitButton type="submit" loading={isSaving}>
              Salvar dados da escola
            </SubmitButton>
          </form>

          <PricingSettingsEditor />
        </>
      )}
    </div>
  );
}
