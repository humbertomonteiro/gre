// app/(pages)/students/new-student/page.tsx
"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Save,
  User,
  Calendar,
  School,
  Phone,
  Mail,
  DollarSign,
  MapPin,
} from "lucide-react";
import { useUser } from "@/app/contexts/UserContext";
import { useClasse } from "@/app/contexts/ClassesContext";
import { useStudent } from "@/app/contexts/StudentsContext";
import { makeCreateStudentUseCase } from "@/core/main/factories/student/makeCreateStudentUseCase";
import { GRADES, Grade } from "@/core/types/entities";
import { PRIVACY_POLICY_VERSION } from "@/core/application/privacy/privacyPolicy";
import Link from "next/link";
import FormField, {
  CheckboxField,
  inputClassName,
  inputWithIconClassName,
} from "@/app/components/ui/FormField";
import SubmitButton from "@/app/components/ui/SubmitButton";
import { useToast } from "@/app/components/feedback/Toast";
import {
  FieldErrors,
  STUDENT_FORM_ORDER,
  focusFirstFieldError,
  studentFieldError,
  validateStudentForm,
} from "@/app/lib/fieldErrors";
import { friendlyErrorMessage } from "@/app/lib/friendlyError";
import {
  formatCents,
  formatCentsInput,
  parseMoneyInput,
} from "@/core/application/money/money";
import {
  RegistrationDiscountKind,
  RegistrationDiscountScope,
  buildRegistrationDiscount,
  registrationDiscountPreview,
} from "@/app/lib/registrationDiscount";
import { usePricingSettings } from "@/app/contexts/PricingSettingsContext";
import PricingPlanFields, {
  installmentPlanSuggestion,
  parseDurationValue,
  planSuggestion,
  remainingInstallments,
  selectedSemester,
} from "@/app/components/PricingPlanFields";
import { buildPricingPlan } from "@/core/application/pricing/pricing";
import { ContractEntryKind } from "@/core/application/contract/contract";
import { compareCivilDates, parseCivilDate, startMonthShortLabel, todayCivil } from "@/core/application/dates/civilDate";

export default function NewStudentPage() {
  const router = useRouter();
  const toast = useToast();
  const { user } = useUser();
  const { addStudent } = useStudent();
  const { classes, loadError: classesLoadError, refresh: refreshClasses } =
    useClasse();
  const { settings: pricingSettings } = usePricingSettings();

  const formRef = useRef<HTMLFormElement>(null);

  const [formData, setFormData] = useState({
    name: "",
    birthDate: "",
    grade: "" as Grade,
    schoolName: "",
    guardianName: "",
    phone: "",
    guardianEmail: "",
    guardianEmailConsent: false,
    classId: "",
    monthlyPayment: "",
    paymentDay: "1",
    supportStartDate: todayCivil(),
    contractDurationMonths: "indefinido",
    educationLevel: "",
    contractSemester: "",
    contractEntryKind: "entrante" as ContractEntryKind,
    contractStartDate: todayCivil(),
    address: "",
    cognitiveDifficulty: "",
    discountKind: "none" as RegistrationDiscountKind,
    discountValue: "",
    discountDescription: "",
    discountScope: "all" as RegistrationDiscountScope,
  });

  const [whatsappConsent, setWhatsappConsent] = useState(false);
  const [dataConsent, setDataConsent] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  const clearFieldError = (field: string) => {
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  const isInstallments = pricingSettings.billingMode === "parcelas-semestre";

  /** Início do período letivo: entrada do aluno ou início das aulas. */
  const periodStartFor = (entryDate: string, semesterName: string) => {
    const semester = selectedSemester(pricingSettings, semesterName, entryDate);
    if (!semester || !parseCivilDate(entryDate)) return entryDate;
    return compareCivilDates(entryDate, semester.startDate) > 0
      ? entryDate
      : semester.startDate;
  };

  // Ao escolher nível + duração/parcelas, o valor da tabela é
  // aplicado automaticamente; o campo continua editável.
  const applyPlanSuggestion = (
    level: string,
    durationValue: string,
    startDate: string,
    semesterName = formData.contractSemester
  ) => {
    const suggestion = isInstallments
      ? installmentPlanSuggestion(
          pricingSettings,
          formData.supportStartDate,
          level,
          semesterName,
          durationValue
        )
      : planSuggestion(pricingSettings, startDate, level, durationValue);
    if (suggestion) {
      setFormData((prev) => ({
        ...prev,
        monthlyPayment: formatCentsInput(suggestion.monthlyCents),
      }));
    }
  };

  /**
   * Modo parcelas: ao mudar entrada/semestre, recalcula o nº de
   * parcelas restantes, o início do contrato e (entrante) o dia
   * de vencimento padrão = dia do início do período.
   */
  const syncInstallmentDefaults = (
    entryDate: string,
    semesterName: string,
    entryKind: ContractEntryKind,
    level: string
  ) => {
    const remaining = remainingInstallments(
      pricingSettings,
      semesterName,
      entryDate
    );
    const periodStart = periodStartFor(entryDate, semesterName);
    const semester = selectedSemester(pricingSettings, semesterName, entryDate);
    setFormData((prev) => ({
      ...prev,
      contractSemester: semester?.name ?? semesterName,
      contractStartDate: periodStart,
      contractDurationMonths:
        remaining > 0 ? String(remaining) : prev.contractDurationMonths,
      paymentDay:
        entryKind === "entrante"
          ? String(parseCivilDate(periodStart)?.day ?? prev.paymentDay)
          : prev.paymentDay,
    }));
    if (remaining > 0) {
      applyPlanSuggestion(level, String(remaining), periodStart, semester?.name ?? semesterName);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading) return;

    const errors = validateStudentForm({
      ...formData,
      dataConsent,
      discount: {
        discountKind: formData.discountKind,
        discountValue: formData.discountValue,
        discountDescription: formData.discountDescription,
        discountScope: formData.discountScope,
      },
    });
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      focusFirstFieldError(errors, STUDENT_FORM_ORDER, formRef.current ?? document);
      return;
    }

    if (!user) {
      toast.error("Sua sessão expirou. Faça login novamente.");
      return;
    }

    setIsLoading(true);

    try {
      const monthlyPaymentCents = parseMoneyInput(formData.monthlyPayment);
      if (monthlyPaymentCents === null) {
        // validateStudentForm já apontou o campo; nada a enviar.
        return;
      }

      const createStudentUseCase = makeCreateStudentUseCase();
      const result = await createStudentUseCase.execute({
        id: crypto.randomUUID(),
        userId: user.id,
        classId: formData.classId,
        name: formData.name,
        birthDate: formData.birthDate,
        grade: formData.grade as Grade,
        schoolName: formData.schoolName,
        guardianName: formData.guardianName,
        phone: formData.phone,
        guardianEmail: formData.guardianEmail.trim() || null,
        guardianEmailConsent: formData.guardianEmailConsent
          ? { granted: true, at: new Date(), source: "cadastro" }
          : { granted: false },
        guardianWhatsappConsent: whatsappConsent
          ? {
              granted: true,
              at: new Date().toISOString(),
              source: "cadastro",
            }
          : { granted: false },
        guardianDataConsent: {
          granted: true,
          at: new Date().toISOString(),
          source: "cadastro",
          policyVersion: PRIVACY_POLICY_VERSION,
        },
        monthlyPaymentCents,
        paymentDay: Number.parseInt(formData.paymentDay),
        supportStartDate: formData.supportStartDate,
        contractDurationMonths: parseDurationValue(
          formData.contractDurationMonths
        ),
        ...(isInstallments
          ? (() => {
              const semester = selectedSemester(
                pricingSettings,
                formData.contractSemester,
                formData.supportStartDate
              );
              const installments = parseDurationValue(
                formData.contractDurationMonths
              );
              return semester && installments
                ? {
                    contractBillingMode: "parcelas-semestre" as const,
                    contractSemester: {
                      name: semester.name,
                      startDate: semester.startDate,
                      endDate: semester.endDate,
                      note: semester.note,
                    },
                    contractInstallments: installments,
                    contractEntryKind: formData.contractEntryKind,
                  }
                : {};
            })()
          : {}),
        educationLevel: formData.educationLevel || null,
        pricingPlan: (() => {
          const suggestion = isInstallments
            ? installmentPlanSuggestion(
                pricingSettings,
                formData.supportStartDate,
                formData.educationLevel,
                formData.contractSemester,
                formData.contractDurationMonths
              )
            : planSuggestion(
                pricingSettings,
                formData.contractStartDate || formData.supportStartDate,
                formData.educationLevel,
                formData.contractDurationMonths
              );
          return suggestion && monthlyPaymentCents > 0
            ? buildPricingPlan(suggestion, monthlyPaymentCents)
            : null;
        })(),
        contractStartDate: isInstallments
          ? periodStartFor(formData.supportStartDate, formData.contractSemester)
          : formData.contractStartDate || formData.supportStartDate,
        address: formData.address || null,
        cognitiveDifficulty: formData.cognitiveDifficulty || null,
        promotionalDiscounts: (() => {
          const firstDate = parseCivilDate(
            isInstallments
              ? periodStartFor(
                  formData.supportStartDate,
                  formData.contractSemester
                )
              : formData.contractStartDate || formData.supportStartDate
          );
          const discount = buildRegistrationDiscount(
            {
              discountKind: formData.discountKind,
              discountValue: formData.discountValue,
              discountDescription: formData.discountDescription,
              discountScope: formData.discountScope,
            },
            crypto.randomUUID(),
            firstDate
              ? { month: firstDate.month, year: firstDate.year }
              : { month: 1, year: 2000 }
          );
          return discount ? [discount] : [];
        })(),
      });

      if (result.error) {
        const fieldError = studentFieldError(result.error);
        if (fieldError) {
          const next = { [fieldError.field]: fieldError.message };
          setFieldErrors(next);
          focusFirstFieldError(next, STUDENT_FORM_ORDER, formRef.current ?? document);
        } else {
          toast.error(
            friendlyErrorMessage(result.error, "Erro ao criar estudante. Tente novamente.")
          );
        }
        return;
      }

      if (result.value) {
        addStudent(result.value.toDTO());
        toast.success("Estudante cadastrado com sucesso.");
        router.push("/dashboard/student");
      }
    } catch (err) {
      toast.error(
        friendlyErrorMessage(err, "Erro ao criar estudante. Tente novamente.")
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleChange = (field: string, value: string) => {
    setFormData((prev) => ({
      ...prev,
      [field]: value,
    }));
    clearFieldError(field);
  };

  const handleConsentChange = (checked: boolean) => {
    setFormData((prev) => ({ ...prev, guardianEmailConsent: checked }));
  };

  const discountPreview = registrationDiscountPreview(
    {
      discountKind: formData.discountKind,
      discountValue: formData.discountValue,
      discountDescription: formData.discountDescription,
      discountScope: formData.discountScope,
    },
    parseMoneyInput(formData.monthlyPayment)
  );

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
          <h1 className="text-2xl font-bold text-slate-800">Novo Estudante</h1>
          <p className="text-slate-600 mt-1">
            Preencha os dados para cadastrar um novo estudante
          </p>
        </div>
      </div>

      <div className="max-w-4xl">
        <form
          ref={formRef}
          onSubmit={handleSubmit}
          noValidate
          className="space-y-6"
        >
          {/* Informações Pessoais */}
          <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
            <h2 className="text-lg font-semibold text-slate-800 mb-6">
              Informações Pessoais
            </h2>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Nome */}
              <FormField
                name="name"
                label="Nome Completo"
                required
                error={fieldErrors.name}
              >
                <div className="relative">
                  <User
                    className="w-5 h-5 text-slate-500 absolute left-3 top-1/2 transform -translate-y-1/2"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={formData.name}
                    onChange={(e) => handleChange("name", e.target.value)}
                    placeholder="Nome do estudante"
                    autoComplete="off"
                    className={inputWithIconClassName(Boolean(fieldErrors.name))}
                    disabled={isLoading}
                  />
                </div>
              </FormField>

              {/* Data de Nascimento */}
              <FormField
                name="birthDate"
                label="Data de Nascimento"
                required
                error={fieldErrors.birthDate}
              >
                <div className="relative">
                  <Calendar
                    className="w-5 h-5 text-slate-500 absolute left-3 top-1/2 transform -translate-y-1/2"
                    aria-hidden="true"
                  />
                  <input
                    type="date"
                    value={formData.birthDate}
                    onChange={(e) => handleChange("birthDate", e.target.value)}
                    className={inputWithIconClassName(
                      Boolean(fieldErrors.birthDate)
                    )}
                    disabled={isLoading}
                  />
                </div>
              </FormField>

              {/* Série */}
              <FormField
                name="grade"
                label="Série/Ano"
                required
                error={fieldErrors.grade}
              >
                <select
                  value={formData.grade}
                  onChange={(e) => handleChange("grade", e.target.value)}
                  className={inputClassName(Boolean(fieldErrors.grade))}
                  disabled={isLoading}
                >
                  <option value="">Selecione a série</option>
                  {GRADES.map((grade) => (
                    <option key={grade} value={grade}>
                      {grade}
                    </option>
                  ))}
                </select>
              </FormField>

              {/* Telefone */}
              <FormField
                name="phone"
                label="Telefone"
                required
                error={fieldErrors.phone}
              >
                <div className="relative">
                  <Phone
                    className="w-5 h-5 text-slate-500 absolute left-3 top-1/2 transform -translate-y-1/2"
                    aria-hidden="true"
                  />
                  <input
                    type="tel"
                    value={formData.phone}
                    onChange={(e) => handleChange("phone", e.target.value)}
                    placeholder="(11) 99999-9999"
                    autoComplete="tel"
                    className={inputWithIconClassName(Boolean(fieldErrors.phone))}
                    disabled={isLoading}
                  />
                </div>
              </FormField>

              {/* Consentimento de WhatsApp (LGPD) */}
              <div className="md:col-span-2">
                <CheckboxField name="whatsappConsent">
                  <input
                    id="field-whatsappConsent"
                    type="checkbox"
                    checked={whatsappConsent}
                    onChange={(e) => setWhatsappConsent(e.target.checked)}
                    disabled={isLoading}
                    className="mt-1 w-5 h-5 shrink-0 rounded border-slate-500 text-blue-600 focus:ring-blue-600"
                  />
                  <span className="text-sm text-slate-700">
                    Responsável autorizou receber lembretes por WhatsApp
                    <span className="block text-xs text-slate-500 mt-0.5">
                      Sem essa autorização, o sistema não envia lembretes de
                      mensalidade para o responsável (LGPD).
                    </span>
                  </span>
                </CheckboxField>
              </div>
            </div>
          </div>

          {/* Informações Escolares */}
          <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
            <h2 className="text-lg font-semibold text-slate-800 mb-6">
              Informações Escolares
            </h2>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Nome da Escola */}
              <div className="md:col-span-2">
                <FormField
                  name="schoolName"
                  label="Nome da Escola"
                  required
                  error={fieldErrors.schoolName}
                >
                  <div className="relative">
                    <School
                      className="w-5 h-5 text-slate-500 absolute left-3 top-1/2 transform -translate-y-1/2"
                      aria-hidden="true"
                    />
                    <input
                      type="text"
                      value={formData.schoolName}
                      onChange={(e) =>
                        handleChange("schoolName", e.target.value)
                      }
                      placeholder="Nome da escola"
                      className={inputWithIconClassName(
                        Boolean(fieldErrors.schoolName)
                      )}
                      disabled={isLoading}
                    />
                  </div>
                </FormField>
              </div>

              {/* Responsável */}
              <FormField
                name="guardianName"
                label="Nome do Responsável"
                required
                error={fieldErrors.guardianName}
              >
                <div className="relative">
                  <User
                    className="w-5 h-5 text-slate-500 absolute left-3 top-1/2 transform -translate-y-1/2"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={formData.guardianName}
                    onChange={(e) =>
                      handleChange("guardianName", e.target.value)
                    }
                    placeholder="Nome do responsável"
                    className={inputWithIconClassName(
                      Boolean(fieldErrors.guardianName)
                    )}
                    disabled={isLoading}
                  />
                </div>
              </FormField>

              {/* E-mail do Responsável */}
              <div>
                <FormField
                  name="guardianEmail"
                  label="E-mail do Responsável"
                  error={fieldErrors.guardianEmail}
                >
                  <div className="relative">
                    <Mail
                      className="w-5 h-5 text-slate-500 absolute left-3 top-1/2 transform -translate-y-1/2"
                      aria-hidden="true"
                    />
                    <input
                      type="email"
                      value={formData.guardianEmail}
                      onChange={(e) =>
                        handleChange("guardianEmail", e.target.value)
                      }
                      placeholder="responsavel@exemplo.com"
                      autoComplete="email"
                      className={inputWithIconClassName(
                        Boolean(fieldErrors.guardianEmail)
                      )}
                      disabled={isLoading}
                    />
                  </div>
                </FormField>
                <CheckboxField name="guardianEmailConsent">
                  <input
                    id="field-guardianEmailConsent"
                    type="checkbox"
                    checked={formData.guardianEmailConsent}
                    onChange={(e) => handleConsentChange(e.target.checked)}
                    disabled={isLoading || !formData.guardianEmail.trim()}
                    className="mt-0.5 w-5 h-5 shrink-0 rounded border-slate-500 text-blue-600 focus:ring-blue-600"
                  />
                  <span className="text-sm text-slate-700">
                    Responsável autorizou receber avisos e cobranças por
                    e-mail
                  </span>
                </CheckboxField>
              </div>

              {/* Endereço */}
              <FormField name="address" label="Endereço">
                <div className="relative">
                  <MapPin
                    className="w-5 h-5 text-slate-500 absolute left-3 top-1/2 transform -translate-y-1/2"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={formData.address}
                    onChange={(e) => handleChange("address", e.target.value)}
                    placeholder="Endereço completo"
                    autoComplete="street-address"
                    className={inputWithIconClassName()}
                    disabled={isLoading}
                  />
                </div>
              </FormField>
            </div>
          </div>

          {/* Informações do Atendimento */}
          <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
            <h2 className="text-lg font-semibold text-slate-800 mb-6">
              Informações do Atendimento
            </h2>

            {classesLoadError && (
              <div
                role="alert"
                className="flex flex-col sm:flex-row sm:items-center gap-3 bg-red-50 border border-red-200 rounded-xl px-4 py-3 mb-6"
              >
                <p className="text-sm text-red-700 flex-1">{classesLoadError}</p>
                <button
                  type="button"
                  onClick={() => refreshClasses()}
                  className="min-h-11 px-4 py-2 bg-white border border-red-300 text-red-700 rounded-lg text-sm font-medium hover:bg-red-100 transition-colors shrink-0"
                >
                  Tentar novamente
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {/* Turma */}
              <FormField
                name="classId"
                label="Turma"
                required
                error={fieldErrors.classId}
                hint={
                  !classesLoadError && classes.length === 0
                    ? "Nenhuma turma cadastrada ainda. Crie uma turma antes de cadastrar o aluno."
                    : undefined
                }
              >
                <select
                  value={formData.classId}
                  onChange={(e) => handleChange("classId", e.target.value)}
                  className={inputClassName(Boolean(fieldErrors.classId))}
                  disabled={isLoading}
                >
                  <option value="">Selecione uma turma</option>
                  {classes?.map((cls) => (
                    <option key={cls.id} value={cls.id}>
                      {cls.name}
                    </option>
                  ))}
                </select>
              </FormField>

              {/* Mensalidade */}
              <FormField
                name="monthlyPayment"
                label={isInstallments ? "Valor da parcela" : "Mensalidade"}
                required
                error={fieldErrors.monthlyPayment}
              >
                <div className="relative">
                  <DollarSign
                    className="w-5 h-5 text-slate-500 absolute left-3 top-1/2 transform -translate-y-1/2"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    inputMode="decimal"
                    value={formData.monthlyPayment}
                    onChange={(e) =>
                      handleChange("monthlyPayment", e.target.value)
                    }
                    placeholder="0,00"
                    className={inputWithIconClassName(
                      Boolean(fieldErrors.monthlyPayment)
                    )}
                    disabled={isLoading}
                  />
                </div>
              </FormField>

              {/* Dia de Pagamento */}
              <FormField
                name="paymentDay"
                label="Dia de Pagamento"
                required
                error={fieldErrors.paymentDay}
              >
                <select
                  value={formData.paymentDay}
                  onChange={(e) => handleChange("paymentDay", e.target.value)}
                  className={inputClassName(Boolean(fieldErrors.paymentDay))}
                  disabled={isLoading}
                >
                  {Array.from({ length: 31 }, (_, i) => i + 1).map((day) => (
                    <option key={day} value={day}>
                      {day}
                    </option>
                  ))}
                </select>
              </FormField>

              {/* Data de Início */}
              <div className="md:col-span-3">
                <FormField
                  name="supportStartDate"
                  label="Data de Início do Atendimento"
                  required
                  error={fieldErrors.supportStartDate}
                >
                  <div className="relative">
                    <Calendar
                      className="w-5 h-5 text-slate-500 absolute left-3 top-1/2 transform -translate-y-1/2"
                      aria-hidden="true"
                    />
                    <input
                      type="date"
                      value={formData.supportStartDate}
                      onChange={(e) => {
                        handleChange("supportStartDate", e.target.value);
                        if (isInstallments) {
                          syncInstallmentDefaults(
                            e.target.value,
                            formData.contractSemester,
                            formData.contractEntryKind,
                            formData.educationLevel
                          );
                        } else if (
                          formData.contractStartDate === formData.supportStartDate
                        ) {
                          // O contrato acompanha o início do atendimento
                          // até ser ajustado manualmente.
                          handleChange("contractStartDate", e.target.value);
                        }
                      }}
                      className={inputWithIconClassName(
                        Boolean(fieldErrors.supportStartDate)
                      )}
                      disabled={isLoading}
                    />
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    Pode ser uma data futura para cadastrar alunos do
                    próximo ano (pré-matrícula).
                  </p>
                  {formData.supportStartDate &&
                    compareCivilDates(formData.supportStartDate, todayCivil()) >
                      0 && (
                      <p className="mt-2 rounded-lg bg-amber-100 px-3 py-2 text-sm font-medium text-amber-900">
                        Pré-matrícula: o aluno inicia em{" "}
                        {startMonthShortLabel(formData.supportStartDate)} e as
                        cobranças começam no mês de início.
                      </p>
                    )}
                </FormField>
              </div>

              {/* Contrato e plano de preços */}
              <PricingPlanFields
                settings={pricingSettings}
                level={formData.educationLevel}
                onLevelChange={(level) => {
                  handleChange("educationLevel", level);
                  applyPlanSuggestion(
                    level,
                    formData.contractDurationMonths,
                    formData.contractStartDate || formData.supportStartDate
                  );
                }}
                durationValue={formData.contractDurationMonths}
                onDurationChange={(value) => {
                  handleChange("contractDurationMonths", value);
                  applyPlanSuggestion(
                    formData.educationLevel,
                    value,
                    formData.contractStartDate || formData.supportStartDate
                  );
                }}
                contractStartDate={
                  isInstallments
                    ? formData.supportStartDate
                    : formData.contractStartDate || formData.supportStartDate
                }
                monthlyCents={parseMoneyInput(formData.monthlyPayment)}
                onApplySuggestion={(suggestion) =>
                  handleChange(
                    "monthlyPayment",
                    formatCentsInput(suggestion.monthlyCents)
                  )
                }
                disabled={isLoading}
                semesterName={formData.contractSemester}
                onSemesterChange={(name) => {
                  handleChange("contractSemester", name);
                  syncInstallmentDefaults(
                    formData.supportStartDate,
                    name,
                    formData.contractEntryKind,
                    formData.educationLevel
                  );
                }}
                entryKind={formData.contractEntryKind}
                onEntryKindChange={(kind) => {
                  handleChange("contractEntryKind", kind);
                  syncInstallmentDefaults(
                    formData.supportStartDate,
                    formData.contractSemester,
                    kind,
                    formData.educationLevel
                  );
                }}
              />

              {/* Desconto opcional do cadastro */}
              <div className="md:col-span-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
                <h3 className="text-sm font-semibold text-slate-800">
                  Desconto (opcional)
                </h3>
                <p className="mt-1 text-xs text-slate-500">
                  Reduz a parcela antes do desconto de pontualidade.
                  Parcela já paga nunca é recalculada.
                </p>
                <div
                  className="mt-3 grid grid-cols-3 gap-2"
                  role="group"
                  aria-label="Tipo de desconto"
                >
                  {(
                    [
                      ["none", "Sem desconto"],
                      ["fixed", "Valor em R$"],
                      ["percent", "Percentual"],
                    ] as Array<[RegistrationDiscountKind, string]>
                  ).map(([kind, label]) => (
                    <button
                      key={kind}
                      type="button"
                      aria-pressed={formData.discountKind === kind}
                      disabled={isLoading}
                      onClick={() => {
                        setFormData((prev) => ({
                          ...prev,
                          discountKind: kind,
                          discountValue:
                            prev.discountKind === kind
                              ? prev.discountValue
                              : "",
                        }));
                        clearFieldError("discountValue");
                        clearFieldError("discountDescription");
                      }}
                      className={`min-h-11 rounded-lg border px-2 py-2 text-sm font-medium transition-colors disabled:opacity-50 ${
                        formData.discountKind === kind
                          ? "border-blue-600 bg-blue-600 text-white"
                          : "border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {formData.discountKind !== "none" && (
                  <div className="mt-4 grid grid-cols-1 md:grid-cols-3 gap-4">
                    <FormField
                      name="discountValue"
                      label={
                        formData.discountKind === "fixed"
                          ? "Desconto por parcela (R$ inteiro)"
                          : "Desconto por parcela (%)"
                      }
                      required
                      error={fieldErrors.discountValue}
                      hint={
                        formData.discountKind === "fixed"
                          ? "Ex.: 10 para descontar R$ 10,00 de cada parcela."
                          : "Ex.: 10 para descontar 10% de cada parcela."
                      }
                    >
                      <input
                        type="text"
                        inputMode={
                          formData.discountKind === "fixed"
                            ? "numeric"
                            : "decimal"
                        }
                        value={formData.discountValue}
                        onChange={(e) =>
                          handleChange("discountValue", e.target.value)
                        }
                        placeholder={
                          formData.discountKind === "fixed" ? "10" : "10"
                        }
                        className={inputClassName(
                          Boolean(fieldErrors.discountValue)
                        )}
                        disabled={isLoading}
                      />
                    </FormField>

                    <FormField
                      name="discountScope"
                      label="Aplicar em"
                      required
                    >
                      <select
                        value={formData.discountScope}
                        onChange={(e) =>
                          handleChange("discountScope", e.target.value)
                        }
                        className={inputClassName()}
                        disabled={isLoading}
                      >
                        <option value="all">Todas as parcelas</option>
                        <option value="first">Só a primeira parcela</option>
                      </select>
                    </FormField>

                    <FormField
                      name="discountDescription"
                      label="Descrição breve"
                      required
                      error={fieldErrors.discountDescription}
                      hint="Aparece no financeiro, no recibo e no contrato."
                    >
                      <input
                        type="text"
                        maxLength={80}
                        value={formData.discountDescription}
                        onChange={(e) =>
                          handleChange("discountDescription", e.target.value)
                        }
                        placeholder="Ex.: promoção de matrícula"
                        className={inputClassName(
                          Boolean(fieldErrors.discountDescription)
                        )}
                        disabled={isLoading}
                      />
                    </FormField>

                    {discountPreview &&
                      parseMoneyInput(formData.monthlyPayment) !== null && (
                        <p className="md:col-span-3 rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2 text-sm text-emerald-900">
                          {isInstallments ? "Parcela" : "Mensalidade"} de{" "}
                          <strong>
                            {formatCents(
                              parseMoneyInput(formData.monthlyPayment) ?? 0
                            )}
                          </strong>{" "}
                          − desconto de{" "}
                          <strong>
                            {formatCents(discountPreview.discountCents)}
                          </strong>{" "}
                          ={" "}
                          <strong>
                            {formatCents(discountPreview.netCents)}
                          </strong>
                          {formData.discountScope === "all"
                            ? " em cada parcela"
                            : " na primeira parcela"}
                          . A pontualidade entra depois, sobre esse valor.
                        </p>
                      )}
                  </div>
                )}
              </div>

              {!isInstallments && (
              <FormField
                name="contractStartDate"
                label="Início do Contrato"
              >
                <div className="relative">
                  <Calendar
                    className="w-5 h-5 text-slate-500 absolute left-3 top-1/2 transform -translate-y-1/2"
                    aria-hidden="true"
                  />
                  <input
                    type="date"
                    value={formData.contractStartDate}
                    onChange={(e) => {
                      handleChange("contractStartDate", e.target.value);
                      applyPlanSuggestion(
                        formData.educationLevel,
                        formData.contractDurationMonths,
                        e.target.value
                      );
                    }}
                    className={inputWithIconClassName()}
                    disabled={isLoading}
                  />
                </div>
              </FormField>
              )}

              {/* Dificuldade Cognitiva */}
              <div className="md:col-span-3">
                <FormField
                  name="cognitiveDifficulty"
                  label="Dificuldade Cognitiva (opcional)"
                >
                  <textarea
                    value={formData.cognitiveDifficulty}
                    onChange={(e) =>
                      handleChange("cognitiveDifficulty", e.target.value)
                    }
                    placeholder="Descreva alguma dificuldade cognitiva, se houver"
                    rows={3}
                    className={inputClassName()}
                    disabled={isLoading}
                  />
                </FormField>
              </div>
            </div>
          </div>

          {/* Consentimento de tratamento (LGPD) */}
          <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
            <CheckboxField name="dataConsent" error={fieldErrors.dataConsent}>
              <input
                id="field-dataConsent"
                type="checkbox"
                checked={dataConsent}
                onChange={(e) => {
                  setDataConsent(e.target.checked);
                  clearFieldError("dataConsent");
                }}
                disabled={isLoading}
                aria-invalid={fieldErrors.dataConsent ? true : undefined}
                aria-describedby={
                  fieldErrors.dataConsent ? "field-dataConsent-error" : undefined
                }
                className="mt-1 w-5 h-5 shrink-0 rounded border-slate-500 text-blue-600 focus:ring-blue-600"
              />
              <span className="text-sm text-slate-700">
                O responsável autorizou o tratamento dos dados do aluno,
                incluindo informações de saúde, conforme a{" "}
                <Link
                  href="/privacidade"
                  target="_blank"
                  className="text-blue-600 hover:underline"
                >
                  Política de Privacidade
                </Link>
                . *
                <span className="block text-xs text-slate-500 mt-0.5">
                  Obrigatório para cadastrar o aluno (LGPD). A autorização
                  pode ser revogada depois, na edição do aluno.
                </span>
              </span>
            </CheckboxField>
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
              loadingLabel="Cadastrando..."
              className="px-6 py-3"
            >
              <Save className="w-4 h-4" aria-hidden="true" />
              Cadastrar Estudante
            </SubmitButton>
          </div>
        </form>
      </div>
    </div>
  );
}
