"use client";

import { useEffect, useRef, useState } from "react";
import {
  X,
  Save,
  Edit,
  School,
  Phone,
  Mail,
  Send,
  Users,
  Calendar,
  FileText,
  ClipboardList,
  Trash2,
  Plus,
  Printer,
  Wallet,
  Download,
  ShieldCheck,
} from "lucide-react";
import { Student } from "@/core/domain/entities";
import { StudentProps, GRADES, Grade } from "@/core/types/entities";
import { useClasse } from "@/app/contexts/ClassesContext";
import { useStudent } from "../contexts/StudentsContext";
import { useNotes } from "../contexts/NotesContext";
import { usePaymentHistory } from "../contexts/usePaymentHistory";
import { useMonthlyPayment } from "../contexts/MonthlyPaymentContext";
import { MonthlyPayment } from "@/core/domain/entities";
import { STATUS_CONFIG } from "./paymentStatusConfig";
import { makeUpdateStudentUseCase } from "@/core/main/factories/student/makeUpdateStudentUseCase";
import { makeAuthProvider } from "@/core/main/factories/auth/makeAuthProvider";
import { PRIVACY_POLICY_VERSION } from "@/core/application/privacy/privacyPolicy";
import {
  buildStudentExport,
  exportFileName,
} from "@/core/application/privacy/exportData";
import { FirebaseNoteRepository } from "@/core/infra/firebase/repositories/FirebaseNoteRepository";
import { FirebaseMonthlyPaymentRepository } from "@/core/infra/firebase/repositories/FirebaseMonthlyPaymentRepository";
import { downloadJson } from "@/app/lib/downloadJson";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Modal from "./ui/Modal";
import PortalAccessSection from "./PortalAccessSection";
import ContractSignatureSection from "./contractSignature/ContractSignatureSection";
import FormField, { inputClassName } from "./ui/FormField";
import SubmitButton from "./ui/SubmitButton";
import { ListSkeleton } from "./feedback/Skeleton";
import ErrorState from "./feedback/ErrorState";
import { useToast } from "./feedback/Toast";
import {
  FieldErrors,
  NOTICE_FORM_ORDER,
  STUDENT_EDIT_FORM_ORDER,
  focusFirstFieldError,
  studentFieldError,
  validateNoticeForm,
  validateStudentEditForm,
} from "@/app/lib/fieldErrors";
import { friendlyErrorMessage } from "@/app/lib/friendlyError";
import {
  formatCents,
  formatCentsInput,
  parseMoneyInput,
} from "@/core/application/money/money";
import {
  addDaysCivil,
  compareCivilDates,
  dueDateFor,
  formatCivilDateBR,
  monthIndex,
  parseCivilDate,
  startMonthShortLabel,
  todayCivil,
} from "@/core/application/dates/civilDate";
import { usePricingSettings } from "../contexts/PricingSettingsContext";
import PricingPlanFields, {
  durationToValue,
  installmentPlanSuggestion,
  parseDurationValue,
  planSuggestion,
  remainingInstallments,
  selectedSemester,
} from "./PricingPlanFields";
import { buildPricingPlan } from "@/core/application/pricing/pricing";
import {
  PromotionalDiscount,
  promoDiscountsForCompetence,
  promoScopeLabel,
  promoValueLabel,
} from "@/core/application/pricing/promotionalDiscounts";
import {
  CANCELLATION_RULE_LABELS,
  CancellationRule,
  calculateCancellationFee,
  defaultRuleForTermination,
  toTerminationFeeSnapshot,
} from "@/core/application/finance/cancellationFee";
import {
  bpsToPercent,
  percentToBps,
} from "@/core/application/finance/financeSettings";
import { makeUpsertMonthlyPaymentUseCase } from "@/core/main/factories/monthlyPayment/makeUpsertMonthlyPaymentUseCase";
import {
  CONTRACT_ENTRY_KIND_LABELS,
  ContractEntryKind,
  ContractInfo,
  contractDurationLabel,
  dueDateForInstallment,
  installmentsLabel,
  ContractDurationMonths,
} from "@/core/application/contract/contract";
import { DOCUMENT_CATALOG } from "@/core/application/documents/documentTypes";
import WhatsAppButton from "./WhatsAppButton";
import { guardianGreetingMessage } from "@/core/application/whatsapp/whatsappLink";

type Tab = "dados" | "contrato" | "documentos" | "anotacoes" | "pagamentos";

const TABS: { id: Tab; label: string; icon: React.ElementType }[] = [
  { id: "dados", label: "Dados", icon: Users },
  { id: "contrato", label: "Contrato", icon: FileText },
  { id: "documentos", label: "Documentos", icon: Printer },
  { id: "anotacoes", label: "Anotações", icon: ClipboardList },
  { id: "pagamentos", label: "Pagamentos", icon: Wallet },
];

const MONTHS_SHORT = [
  "Jan", "Fev", "Mar", "Abr", "Mai", "Jun",
  "Jul", "Ago", "Set", "Out", "Nov", "Dez",
];

interface StudentDetailsCardProps {
  student: Student;
  isOpen: boolean;
  onClose: () => void;
  mode?: "view" | "edit";
}

export default function StudentDetailsCard({
  student,
  isOpen,
  onClose,
  mode = "view",
}: StudentDetailsCardProps) {
  const router = useRouter();
  const toast = useToast();
  const { classes } = useClasse();
  const { updateStudent } = useStudent();
  const {
    notes,
    isLoading: notesLoading,
    loadError: notesError,
    loadNotes,
    addNote,
    removeNote,
  } = useNotes();
  const {
    history,
    isLoading: historyLoading,
    loadError: historyError,
    loadHistory,
  } = usePaymentHistory();
  const {
    lateFeeConfig,
    cancellationFeeConfig,
    reload: reloadPayments,
  } = useMonthlyPayment();
  const { settings: pricingSettings } = usePricingSettings();

  const [activeTab, setActiveTab] = useState<Tab>("dados");
  const [isEditing, setIsEditing] = useState(mode === "edit");
  const [editedStudent, setEditedStudent] = useState<StudentProps>(
    student.toDTO()
  );
  const [monthlyPaymentText, setMonthlyPaymentText] = useState(
    formatCentsInput(student.monthlyPaymentCents)
  );
  const [isLoading, setIsLoading] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const editFormRef = useRef<HTMLFormElement>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  // Painel da ação do contrato aberta (editar/converter, renovar
  // ou rescindir) e o título dele, para rolar até o painel e
  // mover o foco quando ele abre.
  const contractPanelRef = useRef<HTMLDivElement>(null);
  const contractPanelTitleRef = useRef<HTMLParagraphElement>(null);

  // Note form state
  const [noteContent, setNoteContent] = useState("");
  const [noteError, setNoteError] = useState("");
  const [isSavingNote, setIsSavingNote] = useState(false);
  const [deletingNoteId, setDeletingNoteId] = useState<string | null>(null);

  // Aviso por e-mail (envio manual)
  const [noticeSubject, setNoticeSubject] = useState("");
  const [noticeBody, setNoticeBody] = useState("");
  const [noticeErrors, setNoticeErrors] = useState<FieldErrors>({});
  const [isSendingNotice, setIsSendingNotice] = useState(false);
  const noticeFormRef = useRef<HTMLFormElement>(null);

  // Exportação de dados do aluno (LGPD)
  const [isExporting, setIsExporting] = useState(false);

  // Contrato: edição, renovação e rescisão
  const [contractAction, setContractAction] = useState<
    "none" | "edit" | "renew" | "terminate"
  >("none");
  const [contractDuration, setContractDuration] =
    useState<string>("indefinido");
  const [contractStart, setContractStart] = useState("");
  const [renewDuration, setRenewDuration] = useState<string>("6");
  const [contractLevel, setContractLevel] = useState("");
  const [contractMonthlyText, setContractMonthlyText] = useState("");
  const [renewLevel, setRenewLevel] = useState("");
  const [renewMonthlyText, setRenewMonthlyText] = useState("");
  // Conversão de contrato de mensalidades para parcelas (escola
  // no modo parcelas, contrato ainda no modo antigo).
  const [convertingContract, setConvertingContract] = useState(false);
  // Parcelas por semestre: semestre/entrada dos formulários.
  const [contractSemesterName, setContractSemesterName] = useState("");
  const [contractEntryKindState, setContractEntryKindState] =
    useState<ContractEntryKind>("entrante");
  const [renewSemesterName, setRenewSemesterName] = useState("");
  const [renewEntryKindState, setRenewEntryKindState] =
    useState<ContractEntryKind>("antigo");
  // Descontos promocionais (aba Contrato).
  const [promoDescription, setPromoDescription] = useState("");
  const [promoKind, setPromoKind] = useState<"fixed" | "percent">("fixed");
  const [promoValueText, setPromoValueText] = useState("");
  const [promoScope, setPromoScope] = useState<string>("all");
  const [isSavingPromo, setIsSavingPromo] = useState(false);
  const [terminationDate, setTerminationDate] = useState(todayCivil());
  const [settlementDueDate, setSettlementDueDate] = useState("");
  const [terminationReason, setTerminationReason] = useState("");
  // Taxa de cancelamento: regra escolhida na rescisão (padrão da
  // escola pré-selecionado, trocável na hora).
  const [feeRule, setFeeRule] = useState<CancellationRule>("tabela");
  const [feeFixedText, setFeeFixedText] = useState("");
  const [feePercentText, setFeePercentText] = useState("");
  const [feeManualText, setFeeManualText] = useState("");
  const [isSavingContract, setIsSavingContract] = useState(false);

  // Reset do formulário quando o aluno/modo muda (ajuste durante a
  // renderização, padrão recomendado pelo React em vez de useEffect).
  const [prevStudent, setPrevStudent] = useState(student);
  const [prevMode, setPrevMode] = useState(mode);
  // Compara pelo id: atualizar o mesmo aluno (ex.: renovar o
  // contrato) não deve resetar a aba nem o formulário.
  if (student.id !== prevStudent.id || mode !== prevMode) {
    setPrevStudent(student);
    setPrevMode(mode);
    setEditedStudent(student.toDTO());
    setMonthlyPaymentText(formatCentsInput(student.monthlyPaymentCents));
    setIsEditing(mode === "edit");
    setActiveTab("dados");
    setFieldErrors({});
    setNoticeSubject("");
    setNoticeBody("");
    setNoticeErrors({});
    setContractAction("none");
    setConvertingContract(false);
    setTerminationReason("");
  }

  useEffect(() => {
    if (isOpen && activeTab === "anotacoes") {
      loadNotes(student.id);
    }
    if (isOpen && (activeTab === "pagamentos" || activeTab === "documentos")) {
      loadHistory(student.id, student.supportStartDate);
    }
  }, [isOpen, activeTab, student.id, student.supportStartDate, loadNotes, loadHistory]);

  // Mantém a aba ativa visível na faixa rolável (mobile): sem isto,
  // "Pagamentos" pode ficar fora da área visível da barra.
  useEffect(() => {
    if (!isOpen || isEditing) return;
    const index = TABS.findIndex((t) => t.id === activeTab);
    tabRefs.current[index]?.scrollIntoView?.({
      block: "nearest",
      inline: "nearest",
    });
  }, [isOpen, isEditing, activeTab]);

  // Ao abrir uma ação do contrato (converter, editar, renovar ou
  // rescindir), o painel nasce abaixo de todo o conteúdo da aba;
  // no celular ele ficava fora da área visível e o toque parecia
  // não fazer nada. Rola o painel para dentro da tela e move o
  // foco para o título dele (sem prender o usuário no painel).
  useEffect(() => {
    if (contractAction === "none") return;
    const panel = contractPanelRef.current;
    if (!panel) return;
    const prefersReducedMotion =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    panel.scrollIntoView?.({
      block: "start",
      behavior: prefersReducedMotion ? "auto" : "smooth",
    });
    contractPanelTitleRef.current?.focus({ preventScroll: true });
  }, [contractAction]);

  if (!isOpen) return null;

  const studentClass = classes?.find((cls) => cls.id === student.classId);

  const clearFieldError = (field: string) => {
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading) return;

    const errors = validateStudentEditForm({
      name: editedStudent.name,
      phone: editedStudent.phone,
      guardianName: editedStudent.guardianName,
      guardianEmail: editedStudent.guardianEmail ?? "",
      schoolName: editedStudent.schoolName,
      grade: editedStudent.grade,
      classId: editedStudent.classId ?? "",
      monthlyPayment: monthlyPaymentText,
      paymentDay: editedStudent.paymentDay,
      supportStartDate: editedStudent.supportStartDate,
    });
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      focusFirstFieldError(
        errors,
        STUDENT_EDIT_FORM_ORDER,
        editFormRef.current ?? document
      );
      return;
    }

    const monthlyPaymentCents = parseMoneyInput(monthlyPaymentText);
    if (monthlyPaymentCents === null) return; // validateStudentEditForm já apontou

    setIsLoading(true);

    try {
      const updateStudentUsecase = makeUpdateStudentUseCase();
      const resultUpdate = await updateStudentUsecase.execute(student.id, {
        ...editedStudent,
        monthlyPaymentCents,
        educationLevel: editedStudent.educationLevel || null,
        pricingPlan: planSnapshotFor(
          editedStudent.educationLevel ?? "",
          durationToValue(editedStudent.contractDurationMonths),
          editedStudent.contractStartDate ?? editedStudent.supportStartDate,
          monthlyPaymentCents,
          schoolInstallments &&
            editedStudent.contractBillingMode === "parcelas-semestre"
            ? {
                installmentsMode: true,
                semesterName: editedStudent.contractSemester?.name ?? "",
              }
            : undefined
        ),
      });

      if (!resultUpdate.isSuccess || !resultUpdate.value) {
        const fieldError = studentFieldError(resultUpdate.error);
        if (fieldError) {
          const next = { [fieldError.field]: fieldError.message };
          setFieldErrors(next);
          focusFirstFieldError(
            next,
            STUDENT_EDIT_FORM_ORDER,
            editFormRef.current ?? document
          );
        } else {
          toast.error(
            friendlyErrorMessage(resultUpdate.error, "Erro ao salvar o aluno.")
          );
        }
        return;
      }

      updateStudent(resultUpdate.value);
      toast.success("Aluno atualizado com sucesso.");
      onClose();
    } catch (error) {
      toast.error(
        friendlyErrorMessage(error, "Erro inesperado ao salvar. Tente novamente.")
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleCancel = () => {
    if (mode === "edit") onClose();
    else {
      setEditedStudent(student.toDTO());
      setIsEditing(false);
      setFieldErrors({});
    }
  };

  const handleAddNote = async () => {
    if (!noteContent.trim()) {
      setNoteError("Escreva algo antes de salvar.");
      return;
    }
    if (isSavingNote) return;
    setIsSavingNote(true);
    setNoteError("");
    const { error } = await addNote(noteContent.trim(), student.id);
    if (error) {
      setNoteError(error);
      toast.error(error);
    } else {
      setNoteContent("");
      toast.success("Anotação salva.");
    }
    setIsSavingNote(false);
  };

  const handleRemoveNote = async (id: string) => {
    if (deletingNoteId) return;
    setDeletingNoteId(id);
    const { error } = await removeNote(id);
    if (error) {
      toast.error(error);
    } else {
      toast.success("Anotação apagada.");
    }
    setDeletingNoteId(null);
  };

  const handleSendNotice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSendingNotice) return;

    const errors = validateNoticeForm({
      subject: noticeSubject,
      body: noticeBody,
    });
    setNoticeErrors(errors);
    if (Object.keys(errors).length > 0) {
      focusFirstFieldError(
        errors,
        NOTICE_FORM_ORDER,
        noticeFormRef.current ?? document
      );
      return;
    }

    setIsSendingNotice(true);
    try {
      const idToken = await makeAuthProvider().getIdToken();
      if (!idToken) {
        toast.error("Sessão expirada. Faça login novamente.");
        return;
      }
      const response = await fetch(
        `/api/students/${student.id}/guardian-email`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${idToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            subject: noticeSubject.trim(),
            body: noticeBody.trim(),
          }),
        }
      );
      const data = (await response.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!response.ok) {
        toast.error(data?.error ?? "Não foi possível enviar o aviso.");
        return;
      }
      setNoticeSubject("");
      setNoticeBody("");
      toast.success("Aviso enviado por e-mail.");
    } catch {
      toast.error("Falha de conexão ao enviar o aviso.");
    } finally {
      setIsSendingNotice(false);
    }
  };

  const handleExportStudent = async () => {
    if (isExporting) return;
    setIsExporting(true);
    try {
      const [studentNotes, studentPayments] = await Promise.all([
        new FirebaseNoteRepository().findByStudentId(student.id, student.userId),
        new FirebaseMonthlyPaymentRepository().findByStudent(
          student.id,
          student.userId
        ),
      ]);
      const data = buildStudentExport({
        student: student.toDTO(),
        notes: studentNotes.map((n) => n.toDTO()),
        payments: studentPayments.map((p) => p.toDTO()),
      });
      downloadJson(exportFileName(`dados-${student.name}`), data);
      toast.success("Arquivo de exportação gerado.");
    } catch {
      toast.error("Não foi possível exportar os dados. Tente novamente.");
    } finally {
      setIsExporting(false);
    }
  };

  const parseDuration = (value: string): ContractDurationMonths =>
    parseDurationValue(value);

  /**
   * Plano a gravar a partir das seleções atuais: sugestão nova da
   * tabela quando houver; sem sugestão, mantém o plano vigente se
   * nível e duração forem os mesmos; sem nível, sem plano.
   */
  const schoolInstallments =
    pricingSettings.billingMode === "parcelas-semestre";
  const studentInstallments = student.contractBillingMode === "parcelas-semestre";

  /** Início do período letivo: entrada ou início das aulas. */
  const periodStartFor = (entryDate: string, semesterName: string) => {
    const semester = selectedSemester(pricingSettings, semesterName, entryDate);
    if (!semester || !parseCivilDate(entryDate)) return entryDate;
    return compareCivilDates(entryDate, semester.startDate) > 0
      ? entryDate
      : semester.startDate;
  };

  const planSnapshotFor = (
    level: string,
    durationValue: string,
    startDate: string,
    chargedMonthlyCents: number | null,
    options?: { installmentsMode?: boolean; semesterName?: string }
  ) => {
    if (!level) return null;
    const suggestion = options?.installmentsMode
      ? installmentPlanSuggestion(
          pricingSettings,
          startDate,
          level,
          options.semesterName ?? "",
          durationValue
        )
      : planSuggestion(pricingSettings, startDate, level, durationValue);
    if (suggestion && chargedMonthlyCents !== null && chargedMonthlyCents > 0) {
      return buildPricingPlan(suggestion, chargedMonthlyCents);
    }
    const current = student.pricingPlan;
    if (
      current &&
      current.level === level &&
      current.months === parseDurationValue(durationValue)
    ) {
      return current;
    }
    return null;
  };

  /** Aplica o valor da tabela ao campo de texto informado. */
  const applySuggestionTo = (
    level: string,
    durationValue: string,
    startDate: string,
    setText: (text: string) => void,
    options?: { installmentsMode?: boolean; semesterName?: string }
  ) => {
    const suggestion = options?.installmentsMode
      ? installmentPlanSuggestion(
          pricingSettings,
          startDate,
          level,
          options.semesterName ?? "",
          durationValue
        )
      : planSuggestion(pricingSettings, startDate, level, durationValue);
    if (suggestion) setText(formatCentsInput(suggestion.monthlyCents));
  };

  const saveContractUpdate = async (
    updates: Partial<StudentProps>,
    successMessage: string
  ) => {
    if (isSavingContract) return;
    setIsSavingContract(true);
    try {
      const result = await makeUpdateStudentUseCase().execute(
        student.id,
        updates
      );
      if (!result.isSuccess || !result.value) {
        toast.error(
          friendlyErrorMessage(result.error, "Não foi possível atualizar o contrato.")
        );
        return;
      }
      updateStudent(result.value);
      setContractAction("none");
      setConvertingContract(false);
      toast.success(successMessage);
    } catch (error) {
      toast.error(
        friendlyErrorMessage(error, "Erro inesperado ao atualizar o contrato.")
      );
    } finally {
      setIsSavingContract(false);
    }
  };

  const handleEditContract = () => {
    const monthlyCents = parseMoneyInput(contractMonthlyText);
    if (monthlyCents === null || monthlyCents <= 0) {
      toast.error(
        schoolInstallments
          ? "Informe um valor de parcela válido."
          : "Informe uma mensalidade válida."
      );
      return;
    }
    if (schoolInstallments) {
      const semester = selectedSemester(
        pricingSettings,
        contractSemesterName,
        contractStart || student.contractStartDate
      );
      const installments = parseDurationValue(contractDuration);
      if (!semester || !installments) {
        toast.error("Escolha o semestre letivo e o número de parcelas.");
        return;
      }
      const periodStart = periodStartFor(
        contractStart || student.contractStartDate,
        semester.name
      );
      void saveContractUpdate(
        {
          contractBillingMode: "parcelas-semestre",
          contractSemester: {
            name: semester.name,
            startDate: semester.startDate,
            endDate: semester.endDate,
            note: semester.note,
          },
          contractInstallments: installments,
          contractEntryKind: contractEntryKindState,
          contractDurationMonths: installments,
          contractStartDate: periodStart,
          paymentDay:
            contractEntryKindState === "entrante"
              ? (parseCivilDate(periodStart)?.day ?? student.paymentDay)
              : student.paymentDay,
          educationLevel: contractLevel || null,
          monthlyPaymentCents: monthlyCents,
          pricingPlan: planSnapshotFor(
            contractLevel,
            contractDuration,
            periodStart,
            monthlyCents,
            { installmentsMode: true, semesterName: semester.name }
          ),
        },
        convertingContract
          ? "Contrato convertido para parcelas do semestre."
          : "Contrato atualizado."
      );
      return;
    }
    void saveContractUpdate(
      {
        contractDurationMonths: parseDuration(contractDuration),
        contractStartDate: contractStart || student.contractStartDate,
        educationLevel: contractLevel || null,
        monthlyPaymentCents: monthlyCents,
        pricingPlan: planSnapshotFor(
          contractLevel,
          contractDuration,
          contractStart || student.contractStartDate,
          monthlyCents
        ),
      },
      "Contrato atualizado."
    );
  };

  /** Início do novo período na renovação (para a sugestão da tabela). */
  const renewalStartDate = (): string => {
    const contract = student.contractInfo(undefined, pricingSettings);
    if (contract.status === "vigente" && contract.endDate) {
      return addDaysCivil(contract.endDate, 1);
    }
    return todayCivil();
  };

  /** Início do período da renovação por parcelas (semestre escolhido). */
  const renewalPeriodStart = (semesterName: string): string => {
    const contract = student.contractInfo(undefined, pricingSettings);
    const semester = selectedSemester(
      pricingSettings,
      semesterName,
      renewalStartDate()
    );
    if (!semester) return renewalStartDate();
    const stillRunning =
      contract.status === "vigente" && contract.endDate !== null;
    return stillRunning
      ? semester.startDate
      : compareCivilDates(semester.startDate, todayCivil()) > 0
        ? semester.startDate
        : todayCivil();
  };

  const handleRenewContract = () => {
    const monthlyCents = parseMoneyInput(renewMonthlyText);
    if (monthlyCents === null || monthlyCents <= 0) {
      toast.error(
        schoolInstallments
          ? "Informe um valor de parcela válido."
          : "Informe uma mensalidade válida."
      );
      return;
    }
    if (schoolInstallments) {
      const semester = selectedSemester(
        pricingSettings,
        renewSemesterName,
        renewalStartDate()
      );
      const installments = parseDurationValue(renewDuration);
      if (!semester || !installments) {
        toast.error("Escolha o semestre letivo e o número de parcelas.");
        return;
      }
      const renewed = student.renewContract(
        installments,
        {
          semester: {
            name: semester.name,
            startDate: semester.startDate,
            endDate: semester.endDate,
            note: semester.note,
          },
          installments,
          entryKind: renewEntryKindState,
        },
        pricingSettings
      );
      if (!renewed.isSuccess || !renewed.value) {
        toast.error(
          friendlyErrorMessage(renewed.error, "Não foi possível renovar o contrato.")
        );
        return;
      }
      void saveContractUpdate(
        {
          ...renewed.value.toDTO(),
          paymentDay:
            renewEntryKindState === "entrante"
              ? (parseCivilDate(renewalPeriodStart(semester.name))?.day ??
                student.paymentDay)
              : student.paymentDay,
          educationLevel: renewLevel || null,
          monthlyPaymentCents: monthlyCents,
          pricingPlan: planSnapshotFor(
            renewLevel,
            renewDuration,
            renewalPeriodStart(semester.name),
            monthlyCents,
            { installmentsMode: true, semesterName: semester.name }
          ),
        },
        "Contrato renovado."
      );
      return;
    }
    const renewed = student.renewContract(
      parseDuration(renewDuration),
      undefined,
      pricingSettings
    );
    if (!renewed.isSuccess || !renewed.value) {
      toast.error(
        friendlyErrorMessage(renewed.error, "Não foi possível renovar o contrato.")
      );
      return;
    }
    void saveContractUpdate(
      {
        ...renewed.value.toDTO(),
        educationLevel: renewLevel || null,
        monthlyPaymentCents: monthlyCents,
        pricingPlan: planSnapshotFor(
          renewLevel,
          renewDuration,
          renewalStartDate(),
          monthlyCents
        ),
      },
      "Contrato renovado."
    );
  };

  /**
   * Taxa de cancelamento para a regra/data escolhidas, com o
   * demonstrativo completo para a prévia. A duração contratada
   * efetiva considera renovações (início → término).
   */
  const cancellationFee = () => {
    const info = student.contractInfo(undefined, pricingSettings);
    const parsedPercent = Number(
      feePercentText.replace(/\./g, "").replace(",", ".")
    );
    // Parcelas: o recálculo conta as parcelas utilizadas do
    // período vigente (valores de tabela — descontos promocionais
    // já concedidos não são desfeitos).
    if (info.billingMode === "parcelas-semestre") {
      const termParts = parseCivilDate(terminationDate);
      const currentPeriod =
        info.periods.find((period) =>
          termParts
            ? monthIndex(termParts.year, termParts.month) >=
                monthIndex(
                  parseCivilDate(period.startDate)!.year,
                  parseCivilDate(period.startDate)!.month
                ) &&
              monthIndex(termParts.year, termParts.month) <=
                monthIndex(
                  parseCivilDate(period.endDate)!.year,
                  parseCivilDate(period.endDate)!.month
                )
            : false
        ) ?? info.periods[info.periods.length - 1];
      return calculateCancellationFee({
        rule: feeRule,
        fixedCents: parseMoneyInput(feeFixedText) ?? 0,
        percentBps: Number.isFinite(parsedPercent)
          ? percentToBps(parsedPercent)
          : 0,
        manualCents: parseMoneyInput(feeManualText) ?? 0,
        plan: student.pricingPlan,
        contractStartDate: currentPeriod?.startDate ?? student.contractStartDate,
        contractEndDate: currentPeriod?.endDate ?? info.endDate,
        contractedMonths: currentPeriod?.installments ?? info.installments,
        terminatedAt: terminationDate,
        chargedMonthlyCents: student.monthlyPaymentCents,
      });
    }
    const startParts = parseCivilDate(student.contractStartDate);
    const endParts = info.endDate ? parseCivilDate(info.endDate) : null;
    const contractedMonths =
      startParts && endParts
        ? monthIndex(endParts.year, endParts.month) -
          monthIndex(startParts.year, startParts.month) +
          1
        : student.contractDurationMonths;
    return calculateCancellationFee({
      rule: feeRule,
      fixedCents: parseMoneyInput(feeFixedText) ?? 0,
      percentBps: Number.isFinite(parsedPercent)
        ? percentToBps(parsedPercent)
        : 0,
      manualCents: parseMoneyInput(feeManualText) ?? 0,
      plan: student.pricingPlan,
      contractStartDate: student.contractStartDate,
      contractEndDate: info.endDate,
      contractedMonths,
      terminatedAt: terminationDate,
      chargedMonthlyCents: student.monthlyPaymentCents,
    });
  };

  const defaultSettlementDueDate = (fromDate: string): string => {
    const parts = parseCivilDate(fromDate);
    if (!parts) return "";
    const nextMonth = parts.month === 12 ? 1 : parts.month + 1;
    const nextYear = parts.month === 12 ? parts.year + 1 : parts.year;
    return dueDateFor(nextYear, nextMonth, student.paymentDay);
  };

  const handleTerminateContract = async () => {
    if (isSavingContract) return;
    const fee = cancellationFee();
    if (!fee.available) {
      toast.error(
        fee.unavailableReason ??
          "A regra escolhida não se aplica a este contrato. Escolha outra regra."
      );
      return;
    }
    const dueDate = settlementDueDate || defaultSettlementDueDate(terminationDate);
    if (fee.amountCents > 0 && !dueDate) {
      toast.error("Informe o vencimento da taxa de cancelamento.");
      return;
    }

    const terminated = student.terminateContract(
      terminationDate,
      terminationReason.trim() || null,
      toTerminationFeeSnapshot(fee),
      pricingSettings
    );
    if (!terminated.isSuccess || !terminated.value) {
      toast.error(
        friendlyErrorMessage(terminated.error, "Não foi possível rescindir o contrato.")
      );
      return;
    }

    setIsSavingContract(true);
    try {
      const result = await makeUpdateStudentUseCase().execute(
        student.id,
        terminated.value.toDTO()
      );
      if (!result.isSuccess || !result.value) {
        toast.error(
          friendlyErrorMessage(result.error, "Não foi possível rescindir o contrato.")
        );
        return;
      }
      updateStudent(result.value);

      // A taxa de cancelamento vira cobrança no financeiro
      // (decisão do Humberto): lançamento próprio, pagável como
      // as demais, com o demonstrativo da regra aplicada.
      if (fee.amountCents > 0) {
        const dueParts = parseCivilDate(dueDate)!;
        const existing = await new FirebaseMonthlyPaymentRepository()
          .findByStudent(student.id, student.userId)
          .catch(() => []);
        const alreadyCharged = existing.some(
          (payment) =>
            payment.kind === "acerto-rescisao" &&
            payment.settlement?.terminationDate === terminationDate
        );
        if (!alreadyCharged) {
          const settlement: NonNullable<
            import("@/core/types/entities").MonthlyPaymentProps["settlement"]
          > = {
            terminationDate,
            usedMonths: fee.usedMonths,
            contractedMonths: fee.contractedMonths ?? fee.usedMonths,
            usedMonthlyCents: fee.usedMonthlyCents ?? 0,
            chargedMonthlyCents: fee.chargedMonthlyCents,
            monthlyDifferenceCents: fee.monthlyDifferenceCents ?? 0,
            rule: fee.rule,
            amountCents: fee.amountCents,
          };
          if (fee.remainingMonths !== null)
            settlement.remainingMonths = fee.remainingMonths;
          if (fee.remainingValueCents !== null)
            settlement.remainingValueCents = fee.remainingValueCents;
          if (fee.percentBps !== null) settlement.percentBps = fee.percentBps;
          if (fee.fixedCents !== null) settlement.fixedCents = fee.fixedCents;

          const charge = await makeUpsertMonthlyPaymentUseCase().execute({
            id: crypto.randomUUID(),
            createdAt: new Date(),
            studentId: student.id,
            userId: student.userId,
            month: dueParts.month,
            year: dueParts.year,
            dueDay: dueParts.day,
            dueDate,
            expectedValueCents: fee.amountCents,
            status: "pending",
            kind: "acerto-rescisao",
            label:
              fee.rule === "tabela"
                ? "Acerto de rescisão"
                : "Taxa de cancelamento",
            settlement,
          });
          if (!charge.isSuccess) {
            toast.error(
              friendlyErrorMessage(
                charge.error,
                "Contrato rescindido, mas não foi possível gerar a cobrança da taxa. Gere o termo e confira o financeiro."
              )
            );
            setContractAction("none");
            return;
          }
        }
        await reloadPayments();
        toast.success(
          `Contrato rescindido. Taxa de cancelamento de ${formatCents(fee.amountCents)} gerada no financeiro.`
        );
      } else {
        toast.success(
          fee.rule === "sem-taxa"
            ? "Contrato rescindido, sem taxa de cancelamento."
            : "Contrato rescindido. Nenhuma taxa foi gerada."
        );
      }
      setContractAction("none");
    } catch (error) {
      toast.error(
        friendlyErrorMessage(error, "Erro inesperado ao rescindir o contrato.")
      );
    } finally {
      setIsSavingContract(false);
    }
  };

  // ── Descontos promocionais ─────────────────────────────────────────────

  /** Cronograma resumido das parcelas (aba Contrato, modo parcelas). */
  const installmentScheduleRows = (
    contract: ContractInfo
  ): Array<{
    key: string;
    label: string;
    dueDate: string;
    netCents: number;
    promoCents: number;
  }> => {
    const rows: Array<{
      key: string;
      label: string;
      dueDate: string;
      netCents: number;
      promoCents: number;
    }> = [];
    for (const period of contract.periods) {
      const start = parseCivilDate(period.startDate)!;
      const end = parseCivilDate(period.endDate)!;
      for (
        let key = monthIndex(start.year, start.month);
        key <= monthIndex(end.year, end.month);
        key++
      ) {
        const month = (key % 12) + 1;
        const year = Math.floor(key / 12);
        const installment = student.installmentInfo(
          month,
          year,
          pricingSettings
        );
        const dueDate = dueDateForInstallment(
          period,
          student.paymentDay,
          month,
          year
        );
        if (!installment || !dueDate) continue;
        const promo = promoDiscountsForCompetence(
          student.promotionalDiscounts,
          month,
          year,
          student.monthlyPaymentCents
        );
        rows.push({
          key: `${year}-${month}`,
          label: `Parcela ${installment.index} de ${installment.total}`,
          dueDate,
          netCents: promo.netCents,
          promoCents: promo.totalCents,
        });
      }
    }
    return rows;
  };

  /** Competências do contrato para o escopo "parcela específica". */
  const promoCompetenceOptions = (): Array<{ value: string; label: string }> => {
    const info = student.contractInfo(undefined, pricingSettings);
    const options: Array<{ value: string; label: string }> = [];
    const push = (month: number, year: number) => {
      const installment = student.installmentInfo(month, year, pricingSettings);
      options.push({
        value: `${year}-${String(month).padStart(2, "0")}`,
        label: installment
          ? `Parcela ${installment.index} de ${installment.total} — ${MONTHS_SHORT[month - 1]}/${year}`
          : `${MONTHS_SHORT[month - 1]}/${year}`,
      });
    };
    if (info.billingMode === "parcelas-semestre") {
      for (const period of info.periods) {
        const start = parseCivilDate(period.startDate)!;
        const end = parseCivilDate(period.endDate)!;
        for (
          let key = monthIndex(start.year, start.month);
          key <= monthIndex(end.year, end.month);
          key++
        ) {
          push((key % 12) + 1, Math.floor(key / 12));
        }
      }
    } else {
      const start = parseCivilDate(info.startDate)!;
      const endKey = info.endDate
        ? monthIndex(
            parseCivilDate(info.endDate)!.year,
            parseCivilDate(info.endDate)!.month
          )
        : monthIndex(start.year, start.month) + 11;
      for (
        let key = monthIndex(start.year, start.month);
        key <= endKey;
        key++
      ) {
        push((key % 12) + 1, Math.floor(key / 12));
      }
    }
    return options;
  };

  const savePromoDiscounts = async (
    discounts: PromotionalDiscount[],
    successMessage: string
  ) => {
    if (isSavingPromo) return;
    setIsSavingPromo(true);
    try {
      const result = await makeUpdateStudentUseCase().execute(student.id, {
        promotionalDiscounts: discounts,
      });
      if (!result.isSuccess || !result.value) {
        toast.error(
          friendlyErrorMessage(result.error, "Não foi possível salvar o desconto.")
        );
        return;
      }
      updateStudent(result.value);
      toast.success(successMessage);
    } catch (error) {
      toast.error(
        friendlyErrorMessage(error, "Erro inesperado ao salvar o desconto.")
      );
    } finally {
      setIsSavingPromo(false);
    }
  };

  const handleAddPromoDiscount = () => {
    const description = promoDescription.trim();
    if (!description) {
      toast.error("Informe uma descrição breve para o desconto.");
      return;
    }
    let discount: PromotionalDiscount;
    if (promoKind === "fixed") {
      const fixedCents = parseMoneyInput(promoValueText);
      if (fixedCents === null || fixedCents <= 0) {
        toast.error("Informe um valor de desconto válido (ex.: 10,00).");
        return;
      }
      discount = {
        id: crypto.randomUUID(),
        description,
        kind: "fixed",
        fixedCents,
        scope: { type: "all" },
        active: true,
      };
    } else {
      const parsed = Number(
        promoValueText.replace(/\./g, "").replace(",", ".")
      );
      const percentBps = Number.isFinite(parsed) ? percentToBps(parsed) : 0;
      if (percentBps < 1 || percentBps > 10000) {
        toast.error("Informe um percentual entre 0,01% e 100%.");
        return;
      }
      discount = {
        id: crypto.randomUUID(),
        description,
        kind: "percent",
        percentBps,
        scope: { type: "all" },
        active: true,
      };
    }
    if (promoScope !== "all") {
      const [yearText, monthText] = promoScope.split("-");
      discount.scope = {
        type: "installment",
        month: Number.parseInt(monthText, 10),
        year: Number.parseInt(yearText, 10),
      };
    }
    void savePromoDiscounts(
      [...student.promotionalDiscounts, discount],
      "Desconto promocional cadastrado."
    ).then(() => {
      setPromoDescription("");
      setPromoValueText("");
      setPromoScope("all");
    });
  };

  /**
   * Abre um painel do contrato sem nunca falhar em silêncio: se
   * algo lançar ao preparar o painel, o usuário vê uma mensagem
   * amigável em vez de um clique que "não faz nada".
   */
  const openContractPanel = (open: () => void) => {
    try {
      open();
    } catch (error) {
      console.error("Falha ao abrir o painel do contrato", error);
      toast.error(
        "Não foi possível abrir esta ação do contrato. Tente novamente."
      );
    }
  };

  /**
   * Semestre de reserva quando nenhum semestre configurado
   * contém (ou sucede) a entrada: o de término mais recente,
   * para o painel abrir com um semestre coerente selecionado.
   */
  const lastConfiguredSemester = () =>
    [...pricingSettings.semesters].sort((a, b) =>
      compareCivilDates(b.endDate, a.endDate)
    )[0] ?? null;

  const openContractEdit = () => {
    setConvertingContract(false);
    setContractDuration(durationToValue(student.contractDurationMonths));
    setContractStart(student.contractStartDate);
    setContractLevel(student.educationLevel ?? "");
    setContractMonthlyText(formatCentsInput(student.monthlyPaymentCents));
    if (schoolInstallments) {
      const semester =
        selectedSemester(
          pricingSettings,
          student.contractSemester?.name ?? "",
          student.contractStartDate
        ) ?? lastConfiguredSemester();
      setContractSemesterName(semester?.name ?? "");
      setContractEntryKindState(student.contractEntryKind);
      const remaining = remainingInstallments(
        pricingSettings,
        semester?.name ?? "",
        student.contractStartDate
      );
      setContractDuration(
        String(
          studentInstallments && student.contractInstallments
            ? student.contractInstallments
            : remaining > 0
              ? remaining
              : 1
        )
      );
    }
    setContractAction("edit");
  };

  /**
   * Conversão guiada: abre a edição já em modo parcelas, com o
   * semestre do início do contrato, as parcelas restantes pela
   * tabela e o valor sugerido — o usuário revisa e salva. O
   * término passa a ser o fim das aulas do semestre.
   */
  const openConvertToInstallments = () => {
    const contract = student.contractInfo(undefined, pricingSettings);
    const semester =
      selectedSemester(
        pricingSettings,
        student.pricingPlan?.semesterName ?? "",
        student.contractStartDate
      ) ?? lastConfiguredSemester();
    if (!semester) {
      toast.error(
        "Configure os semestres letivos nas tabelas de preços da escola para converter este contrato."
      );
      return;
    }
    const remaining = remainingInstallments(
      pricingSettings,
      semester?.name ?? "",
      student.contractStartDate
    );
    const installments =
      remaining > 0
        ? remaining
        : (student.pricingPlan?.months ?? student.contractDurationMonths ?? 1);
    setContractStart(student.contractStartDate);
    setContractLevel(student.educationLevel ?? student.pricingPlan?.level ?? "");
    setContractSemesterName(semester?.name ?? "");
    setContractDuration(String(installments));
    // Pré-matrícula e quem ainda não começou entram como
    // entrantes (1ª parcela no primeiro dia de aula); quem já
    // está em aula converte como aluno antigo.
    setContractEntryKindState(contract.notStarted ? "entrante" : "antigo");
    const suggestion = installmentPlanSuggestion(
      pricingSettings,
      student.contractStartDate,
      student.educationLevel ?? student.pricingPlan?.level ?? "",
      semester?.name ?? "",
      String(installments)
    );
    setContractMonthlyText(
      formatCentsInput(suggestion?.monthlyCents ?? student.monthlyPaymentCents)
    );
    setConvertingContract(true);
    setContractAction("edit");
  };

  const openRenew = () => {
    setRenewLevel(student.educationLevel ?? "");
    if (schoolInstallments) {
      // Próximo semestre: o primeiro que começa após o término
      // atual (ou o semestre da data de renovação).
      const start = renewalStartDate();
      const semester =
        pricingSettings.semesters.find(
          (candidate) => candidate.startDate >= start
        ) ??
        selectedSemester(pricingSettings, "", start) ??
        lastConfiguredSemester();
      const periodStart = renewalPeriodStart(semester?.name ?? "");
      const remaining = remainingInstallments(
        pricingSettings,
        semester?.name ?? "",
        periodStart
      );
      setRenewSemesterName(semester?.name ?? "");
      setRenewEntryKindState(
        student.contractInfo(undefined, pricingSettings).status === "rescindido" ? "entrante" : "antigo"
      );
      setRenewDuration(String(remaining > 0 ? remaining : 1));
      const suggestion = installmentPlanSuggestion(
        pricingSettings,
        periodStart,
        student.educationLevel ?? "",
        semester?.name ?? "",
        String(remaining > 0 ? remaining : 1)
      );
      setRenewMonthlyText(
        formatCentsInput(suggestion?.monthlyCents ?? student.monthlyPaymentCents)
      );
      setContractAction("renew");
      return;
    }
    setRenewDuration(
      student.contractDurationMonths
        ? String(student.contractDurationMonths)
        : "6"
    );
    const start = renewalStartDate();
    const suggestion = planSuggestion(
      pricingSettings,
      start,
      student.educationLevel ?? "",
      student.contractDurationMonths
        ? String(student.contractDurationMonths)
        : "6"
    );
    setRenewMonthlyText(
      formatCentsInput(suggestion?.monthlyCents ?? student.monthlyPaymentCents)
    );
    setContractAction("renew");
  };

  const openTerminate = () => {
    const today = todayCivil();
    setTerminationDate(today);
    setSettlementDueDate(defaultSettlementDueDate(today));
    // Regra padrão da escola pré-selecionada (trocável na hora).
    setFeeRule(
      defaultRuleForTermination(
        cancellationFeeConfig,
        student.pricingPlan !== null
      )
    );
    setFeeFixedText(formatCentsInput(cancellationFeeConfig.fixedCents));
    setFeePercentText(
      bpsToPercent(cancellationFeeConfig.percentBps).toLocaleString("pt-BR", {
        maximumFractionDigits: 2,
      })
    );
    setFeeManualText("");
    setContractAction("terminate");
  };

  const handleTabKeyDown = (e: React.KeyboardEvent, index: number) => {
    let nextIndex: number | null = null;
    if (e.key === "ArrowRight") nextIndex = (index + 1) % TABS.length;
    else if (e.key === "ArrowLeft")
      nextIndex = (index - 1 + TABS.length) % TABS.length;
    else if (e.key === "Home") nextIndex = 0;
    else if (e.key === "End") nextIndex = TABS.length - 1;
    if (nextIndex !== null) {
      e.preventDefault();
      setActiveTab(TABS[nextIndex].id);
      tabRefs.current[nextIndex]?.focus();
    }
  };

  const formatCurrency = (cents: number) => formatCents(cents);

  const formatDate = (date: string) => formatCivilDateBR(date);

  return (
    <Modal
      titleId="student-details-title"
      onClose={onClose}
      panelClassName="max-w-2xl max-h-[90vh] overflow-hidden flex flex-col"
    >
      {/* HEADER */}
      <div className="flex items-center justify-between p-6 border-b border-slate-200 shrink-0">
        <div>
          <h2 id="student-details-title" className="text-xl font-bold text-slate-800">
            {isEditing ? "Editar Aluno" : student.name}
          </h2>
          <p className="text-slate-500 text-sm mt-0.5">
            {isEditing
              ? "Modifique os dados do aluno"
              : `${student.grade} • ${studentClass?.name ?? "Sem turma"}`}
          </p>
        </div>

        <div className="flex items-center gap-1">
          {!isEditing && (
            <>
              <WhatsAppButton
                phone={student.phone}
                message={guardianGreetingMessage({
                  guardianName: student.guardianName,
                  studentName: student.name,
                })}
                studentName={student.name}
              />
              <button
                onClick={() =>
                  router.push(`/dashboard/student/${student.id}/contrato`)
                }
                aria-label="Gerar contrato"
                title="Gerar Contrato"
                className="flex items-center justify-center min-w-11 min-h-11 hover:bg-slate-100 rounded-lg transition-colors text-slate-500 hover:text-slate-700"
              >
                <FileText className="w-5 h-5" aria-hidden="true" />
              </button>
              <button
                onClick={() =>
                  router.push(`/dashboard/student/${student.id}/relatorio`)
                }
                aria-label="Gerar relatório"
                title="Gerar Relatório"
                className="flex items-center justify-center min-w-11 min-h-11 hover:bg-slate-100 rounded-lg transition-colors text-slate-500 hover:text-slate-700"
              >
                <Printer className="w-5 h-5" aria-hidden="true" />
              </button>
            </>
          )}
          <button
            onClick={onClose}
            aria-label="Fechar"
            className="flex items-center justify-center min-w-11 min-h-11 hover:bg-slate-100 rounded-lg transition-colors"
          >
            <X className="w-5 h-5 text-slate-600" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* TABS (só no modo view) — shrink-0 é essencial: com
          overflow-x-auto, o tamanho mínimo automático do item flex
          vira 0 e a faixa colapsava para ~20px, escondendo os
          rótulos atrás do conteúdo rolável. */}
      {!isEditing && (
        <div
          role="tablist"
          aria-label="Seções do aluno"
          className="flex border-b border-slate-200 px-6 overflow-x-auto shrink-0"
        >
          {TABS.map((tab, index) => {
            const Icon = tab.icon;
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                ref={(el) => {
                  tabRefs.current[index] = el;
                }}
                role="tab"
                id={`student-tab-${tab.id}`}
                aria-selected={selected}
                aria-controls={`student-panel-${tab.id}`}
                tabIndex={selected ? 0 : -1}
                onClick={() => setActiveTab(tab.id)}
                onKeyDown={(e) => handleTabKeyDown(e, index)}
                className={`flex items-center gap-2 min-h-11 py-3 px-4 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  selected
                    ? "border-blue-600 text-blue-700"
                    : "border-transparent text-slate-600 hover:text-slate-800"
                }`}
              >
                <Icon className="w-4 h-4" aria-hidden="true" />
                {tab.label}
                {tab.id === "anotacoes" && notes.length > 0 && (
                  <span className="bg-blue-100 text-blue-700 text-xs rounded-full px-1.5 py-0.5">
                    {notes.length}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* CONTENT */}
      <div className="p-6 overflow-y-auto flex-1 min-h-0">
        {isEditing ? (
          /* ── EDIT MODE ── */
          <form
            ref={editFormRef}
            onSubmit={handleSave}
            noValidate
            className="space-y-4"
          >
            <FormField
              name="name"
              label="Nome do Aluno"
              required
              error={fieldErrors.name}
            >
              <input
                type="text"
                value={editedStudent.name}
                onChange={(e) => {
                  setEditedStudent({ ...editedStudent, name: e.target.value });
                  clearFieldError("name");
                }}
                className={inputClassName(Boolean(fieldErrors.name))}
                disabled={isLoading}
              />
            </FormField>
            <FormField
              name="phone"
              label="Telefone"
              error={fieldErrors.phone}
            >
              <input
                type="tel"
                value={editedStudent.phone}
                onChange={(e) => {
                  setEditedStudent({ ...editedStudent, phone: e.target.value });
                  clearFieldError("phone");
                }}
                className={inputClassName(Boolean(fieldErrors.phone))}
                disabled={isLoading}
              />
            </FormField>
            <label className="flex items-start gap-3 cursor-pointer min-h-11">
              <input
                type="checkbox"
                checked={
                  editedStudent.guardianWhatsappConsent?.granted === true
                }
                onChange={(e) =>
                  setEditedStudent({
                    ...editedStudent,
                    guardianWhatsappConsent: e.target.checked
                      ? {
                          granted: true,
                          at: new Date().toISOString(),
                          source: "edicao",
                        }
                      : { granted: false },
                  })
                }
                className="mt-1 w-5 h-5 shrink-0 rounded border-slate-500 text-blue-600 focus:ring-blue-600"
              />
              <span className="text-sm text-slate-700">
                Responsável autorizou receber lembretes por WhatsApp
                <span className="block text-xs text-slate-500 mt-0.5">
                  Sem essa autorização, o sistema não envia lembretes de
                  mensalidade para o responsável (LGPD).
                </span>
              </span>
            </label>
            <FormField
              name="guardianName"
              label="Responsável"
              required
              error={fieldErrors.guardianName}
            >
              <input
                type="text"
                value={editedStudent.guardianName}
                onChange={(e) => {
                  setEditedStudent({
                    ...editedStudent,
                    guardianName: e.target.value,
                  });
                  clearFieldError("guardianName");
                }}
                className={inputClassName(Boolean(fieldErrors.guardianName))}
                disabled={isLoading}
              />
            </FormField>
            <FormField
              name="guardianEmail"
              label="E-mail do Responsável"
              error={fieldErrors.guardianEmail}
            >
              <input
                type="email"
                value={editedStudent.guardianEmail ?? ""}
                onChange={(e) => {
                  setEditedStudent({
                    ...editedStudent,
                    guardianEmail: e.target.value || null,
                  });
                  clearFieldError("guardianEmail");
                }}
                className={inputClassName(Boolean(fieldErrors.guardianEmail))}
                disabled={isLoading}
              />
            </FormField>
            <label className="flex items-start gap-3 cursor-pointer min-h-11">
              <input
                type="checkbox"
                checked={Boolean(editedStudent.guardianEmailConsent?.granted)}
                onChange={(e) =>
                  setEditedStudent({
                    ...editedStudent,
                    guardianEmailConsent: e.target.checked
                      ? { granted: true, at: new Date(), source: "edicao" }
                      : { granted: false, at: new Date(), source: "edicao" },
                  })
                }
                disabled={!editedStudent.guardianEmail?.trim()}
                className="mt-1 w-5 h-5 shrink-0 rounded border-slate-500 text-blue-600 focus:ring-blue-600"
              />
              <span className="text-sm text-slate-700">
                Responsável autorizou receber avisos e cobranças por e-mail
              </span>
            </label>
            <div className="border border-slate-200 rounded-xl p-3 space-y-2">
              <label className="flex items-start gap-3 cursor-pointer min-h-11">
                <input
                  type="checkbox"
                  checked={
                    editedStudent.guardianDataConsent?.granted === true
                  }
                  onChange={(e) =>
                    setEditedStudent({
                      ...editedStudent,
                      guardianDataConsent: {
                        granted: e.target.checked,
                        at: new Date().toISOString(),
                        source: "edicao",
                        policyVersion: PRIVACY_POLICY_VERSION,
                      },
                    })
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
                  .
                </span>
              </label>
              {editedStudent.guardianDataConsent?.granted !== true &&
                Student.hasHealthData(editedStudent) && (
                  <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-2">
                    Ao salvar sem o consentimento, os dados de saúde
                    (alergias, medicamentos e dificuldades) serão apagados.
                  </p>
                )}
              {editedStudent.guardianDataConsent?.granted === true &&
                editedStudent.guardianDataConsent?.policyVersion !==
                  PRIVACY_POLICY_VERSION && (
                  <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2 space-y-2">
                    <p>
                      O consentimento registrado é de uma versão anterior
                      da política.
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        setEditedStudent({
                          ...editedStudent,
                          guardianDataConsent: {
                            granted: true,
                            at: new Date().toISOString(),
                            source: "edicao",
                            policyVersion: PRIVACY_POLICY_VERSION,
                          },
                        })
                      }
                      className="min-h-11 px-3 py-1.5 bg-amber-700 text-white rounded-lg text-xs font-medium hover:bg-amber-800 transition-colors"
                    >
                      Registrar consentimento na versão atual
                    </button>
                  </div>
                )}
            </div>
            <FormField
              name="schoolName"
              label="Escola"
              required
              error={fieldErrors.schoolName}
            >
              <input
                type="text"
                value={editedStudent.schoolName}
                onChange={(e) => {
                  setEditedStudent({
                    ...editedStudent,
                    schoolName: e.target.value,
                  });
                  clearFieldError("schoolName");
                }}
                className={inputClassName(Boolean(fieldErrors.schoolName))}
                disabled={isLoading}
              />
            </FormField>
            <FormField name="address" label="Endereço">
              <input
                type="text"
                value={editedStudent.address ?? ""}
                onChange={(e) =>
                  setEditedStudent({
                    ...editedStudent,
                    address: e.target.value || null,
                  })
                }
                className={inputClassName()}
                disabled={isLoading}
              />
            </FormField>

            <FormField
              name="grade"
              label="Série/Ano"
              required
              error={fieldErrors.grade}
            >
              <select
                value={editedStudent.grade}
                onChange={(e) => {
                  setEditedStudent({
                    ...editedStudent,
                    grade: e.target.value as Grade,
                  });
                  clearFieldError("grade");
                }}
                className={inputClassName(Boolean(fieldErrors.grade))}
                disabled={isLoading}
              >
                {GRADES.map((grade) => (
                  <option key={grade} value={grade}>
                    {grade}
                  </option>
                ))}
              </select>
            </FormField>

            <FormField
              name="classId"
              label="Turma"
              required
              error={fieldErrors.classId}
            >
              <select
                value={editedStudent.classId ?? ""}
                onChange={(e) => {
                  setEditedStudent({
                    ...editedStudent,
                    classId: e.target.value,
                  });
                  clearFieldError("classId");
                }}
                className={inputClassName(Boolean(fieldErrors.classId))}
                disabled={isLoading}
              >
                <option value="">Selecione a turma</option>
                {classes?.map((cls) => (
                  <option key={cls.id} value={cls.id}>
                    {cls.name}
                  </option>
                ))}
              </select>
            </FormField>

            <div className="grid grid-cols-2 gap-4">
              <FormField
                name="monthlyPayment"
                label="Mensalidade (R$)"
                required
                error={fieldErrors.monthlyPayment}
              >
                <input
                  type="text"
                  inputMode="decimal"
                  value={monthlyPaymentText}
                  onChange={(e) => {
                    setMonthlyPaymentText(e.target.value);
                    clearFieldError("monthlyPayment");
                  }}
                  className={inputClassName(
                    Boolean(fieldErrors.monthlyPayment)
                  )}
                  disabled={isLoading}
                />
              </FormField>
              <FormField
                name="paymentDay"
                label="Dia do Pagamento"
                required
                error={fieldErrors.paymentDay}
              >
                <input
                  type="number"
                  min={1}
                  max={31}
                  value={editedStudent.paymentDay}
                  onChange={(e) => {
                    setEditedStudent({
                      ...editedStudent,
                      paymentDay: Number(e.target.value),
                    });
                    clearFieldError("paymentDay");
                  }}
                  className={inputClassName(Boolean(fieldErrors.paymentDay))}
                  disabled={isLoading}
                />
              </FormField>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <PricingPlanFields
                settings={pricingSettings}
                level={editedStudent.educationLevel ?? ""}
                onLevelChange={(level) => {
                  setEditedStudent({
                    ...editedStudent,
                    educationLevel: level || null,
                  });
                  applySuggestionTo(
                    level,
                    durationToValue(editedStudent.contractDurationMonths),
                    editedStudent.contractStartDate ??
                      editedStudent.supportStartDate,
                    setMonthlyPaymentText,
                    schoolInstallments
                      ? {
                          installmentsMode: true,
                          semesterName: editedStudent.contractSemester?.name ?? "",
                        }
                      : undefined
                  );
                }}
                durationValue={durationToValue(
                  editedStudent.contractDurationMonths
                )}
                onDurationChange={(value) => {
                  setEditedStudent({
                    ...editedStudent,
                    contractDurationMonths: parseDurationValue(value),
                    ...(schoolInstallments
                      ? {
                          contractInstallments: parseDurationValue(value),
                          contractBillingMode: "parcelas-semestre" as const,
                        }
                      : {}),
                  });
                  applySuggestionTo(
                    editedStudent.educationLevel ?? "",
                    value,
                    editedStudent.contractStartDate ??
                      editedStudent.supportStartDate,
                    setMonthlyPaymentText,
                    schoolInstallments
                      ? {
                          installmentsMode: true,
                          semesterName: editedStudent.contractSemester?.name ?? "",
                        }
                      : undefined
                  );
                }}
                contractStartDate={
                  editedStudent.contractStartDate ??
                  editedStudent.supportStartDate
                }
                monthlyCents={parseMoneyInput(monthlyPaymentText)}
                onApplySuggestion={(suggestion) =>
                  setMonthlyPaymentText(
                    formatCentsInput(suggestion.monthlyCents)
                  )
                }
                disabled={isLoading}
                semesterName={editedStudent.contractSemester?.name ?? ""}
                onSemesterChange={(name) => {
                  const semester = selectedSemester(
                    pricingSettings,
                    name,
                    editedStudent.supportStartDate
                  );
                  if (!semester) return;
                  const periodStart = periodStartFor(
                    editedStudent.supportStartDate,
                    name
                  );
                  const remaining = remainingInstallments(
                    pricingSettings,
                    name,
                    editedStudent.supportStartDate
                  );
                  setEditedStudent({
                    ...editedStudent,
                    contractBillingMode: "parcelas-semestre",
                    contractSemester: {
                      name: semester.name,
                      startDate: semester.startDate,
                      endDate: semester.endDate,
                      note: semester.note,
                    },
                    contractStartDate: periodStart,
                    contractInstallments: remaining > 0 ? remaining : null,
                    contractDurationMonths: remaining > 0 ? remaining : null,
                    contractEntryKind:
                      editedStudent.contractEntryKind ?? "entrante",
                  });
                  if (remaining > 0) {
                    applySuggestionTo(
                      editedStudent.educationLevel ?? "",
                      String(remaining),
                      periodStart,
                      setMonthlyPaymentText,
                      { installmentsMode: true, semesterName: name }
                    );
                  }
                }}
                entryKind={editedStudent.contractEntryKind ?? "entrante"}
                onEntryKindChange={(kind) =>
                  setEditedStudent({
                    ...editedStudent,
                    contractBillingMode: "parcelas-semestre",
                    contractEntryKind: kind,
                  })
                }
              />
              <FormField
                name="supportStartDate"
                label="Início do Atendimento"
                required
                error={fieldErrors.supportStartDate}
              >
                <input
                  type="date"
                  value={editedStudent.supportStartDate}
                  onChange={(e) => {
                    setEditedStudent({
                      ...editedStudent,
                      supportStartDate: e.target.value,
                    });
                    clearFieldError("supportStartDate");
                  }}
                  className={inputClassName(
                    Boolean(fieldErrors.supportStartDate)
                  )}
                  disabled={isLoading}
                />
                <p className="mt-1 text-xs text-slate-500">
                  Pode ser uma data futura (pré-matrícula): as cobranças
                  só começam no mês de início.
                </p>
              </FormField>
              <FormField name="contractStartDate" label="Início do Contrato">
                <input
                  type="date"
                  value={editedStudent.contractStartDate ?? editedStudent.supportStartDate}
                  onChange={(e) => {
                    setEditedStudent({
                      ...editedStudent,
                      contractStartDate: e.target.value,
                    });
                    applySuggestionTo(
                      editedStudent.educationLevel ?? "",
                      durationToValue(editedStudent.contractDurationMonths),
                      e.target.value,
                      setMonthlyPaymentText
                    );
                  }}
                  className={inputClassName()}
                  disabled={isLoading}
                />
              </FormField>
            </div>

            <FormField name="cognitiveDifficulty" label="Dificuldade Cognitiva">
              <textarea
                rows={3}
                value={editedStudent.cognitiveDifficulty ?? ""}
                onChange={(e) =>
                  setEditedStudent({
                    ...editedStudent,
                    cognitiveDifficulty: e.target.value || null,
                  })
                }
                className={inputClassName(false, "resize-none")}
                disabled={isLoading}
              />
            </FormField>
          </form>
        ) : activeTab === "dados" ? (
          /* ── VIEW MODE: DADOS ── */
          <div
            role="tabpanel"
            id="student-panel-dados"
            aria-labelledby="student-tab-dados"
            className="space-y-3"
          >
            <div className="bg-slate-50 rounded-xl p-4 space-y-3">
              {student.isPreEnrollment() && (
                <p className="rounded-lg bg-amber-100 px-3 py-2 text-sm font-medium text-amber-900">
                  Pré-matrícula — inicia em{" "}
                  {startMonthShortLabel(student.supportStartDate)} (
                  {formatDate(student.supportStartDate)}). As cobranças
                  começam no mês de início.
                </p>
              )}
              <InfoRow icon={Users} label="Responsável" value={student.guardianName} />
              <InfoRow icon={Phone} label="Telefone" value={student.phone} />
              <InfoRow
                icon={Mail}
                label="E-mail do responsável"
                value={student.guardianEmail ?? "Não cadastrado"}
              />
              <InfoRow
                icon={Mail}
                label="Avisos por e-mail"
                value={
                  student.hasEmailConsent()
                    ? "Autorizado pelo responsável"
                    : "Sem autorização registrada"
                }
              />
              <InfoRow
                icon={Phone}
                label="Lembretes por WhatsApp"
                value={
                  student.hasWhatsappConsent()
                    ? "Autorizado pelo responsável"
                    : "Sem autorização do responsável"
                }
              />
              <InfoRow
                icon={ShieldCheck}
                label="Consentimento de tratamento (LGPD)"
                value={
                  student.dataConsentStatus() === "granted"
                    ? `Autorizado (política v${student.guardianDataConsent?.policyVersion ?? PRIVACY_POLICY_VERSION})`
                    : student.dataConsentStatus() === "revoked"
                      ? "Revogado pelo responsável"
                      : student.dataConsentStatus() === "outdated"
                        ? "Pendente — política atualizada, coletar novamente"
                        : "Pendente — coletar a autorização do responsável"
                }
              />
              <InfoRow icon={School} label="Escola" value={student.schoolName} />
              <InfoRow icon={School} label="Série" value={student.grade} />
              <InfoRow
                icon={Users}
                label="Turma"
                value={studentClass?.name ?? "Não definida"}
              />
              <InfoRow
                icon={Calendar}
                label="Início do atendimento"
                value={formatDate(student.supportStartDate)}
              />
              <InfoRow
                icon={Calendar}
                label="Nascimento"
                value={formatDate(student.birthDate)}
              />
            </div>

            <div className="bg-slate-50 rounded-xl p-4 space-y-3">
              <InfoRow
                icon={Calendar}
                label="Mensalidade"
                value={formatCurrency(student.monthlyPaymentCents)}
              />
              <InfoRow
                icon={Calendar}
                label="Dia de pagamento"
                value={`Todo dia ${student.paymentDay}`}
              />
            </div>

            {student.canReceiveGuardianEmail() ? (
              <form
                ref={noticeFormRef}
                onSubmit={handleSendNotice}
                noValidate
                className="bg-blue-50 border border-blue-100 rounded-xl p-4 space-y-3"
              >
                <p className="text-sm font-medium text-slate-700">
                  Enviar aviso por e-mail ao responsável
                </p>
                <FormField
                  name="noticeSubject"
                  label="Assunto do aviso"
                  required
                  error={noticeErrors.noticeSubject}
                >
                  <input
                    type="text"
                    value={noticeSubject}
                    onChange={(e) => {
                      setNoticeSubject(e.target.value);
                      setNoticeErrors((prev) => ({
                        ...prev,
                        noticeSubject: "",
                      }));
                    }}
                    placeholder="Assunto do aviso"
                    className={inputClassName(
                      Boolean(noticeErrors.noticeSubject),
                      "text-sm"
                    )}
                    disabled={isSendingNotice}
                  />
                </FormField>
                <FormField
                  name="noticeBody"
                  label="Mensagem"
                  required
                  error={noticeErrors.noticeBody}
                >
                  <textarea
                    rows={4}
                    value={noticeBody}
                    onChange={(e) => {
                      setNoticeBody(e.target.value);
                      setNoticeErrors((prev) => ({ ...prev, noticeBody: "" }));
                    }}
                    placeholder="Escreva o aviso (ex.: reunião, mudança de horário, comunicado)..."
                    className={inputClassName(
                      Boolean(noticeErrors.noticeBody),
                      "text-sm resize-none"
                    )}
                    disabled={isSendingNotice}
                  />
                </FormField>
                <div className="flex justify-end">
                  <SubmitButton
                    type="submit"
                    loading={isSendingNotice}
                    loadingLabel="Enviando..."
                    className="text-sm"
                  >
                    <Send className="w-4 h-4" aria-hidden="true" />
                    Enviar aviso
                  </SubmitButton>
                </div>
              </form>
            ) : (
              <div className="bg-slate-50 rounded-xl p-4">
                <p className="text-sm text-slate-600">
                  Para enviar avisos por e-mail, cadastre o e-mail do
                  responsável e registre a autorização dele na edição do
                  aluno.
                </p>
              </div>
            )}

            <div className="bg-slate-50 rounded-xl p-4 space-y-2">
              <p className="text-sm font-medium text-slate-700">
                Dados do aluno (LGPD)
              </p>
              <p className="text-xs text-slate-500">
                Gera um arquivo JSON com o cadastro, as anotações e as
                mensalidades deste aluno, para entregar ao responsável
                quando solicitado.
              </p>
              <SubmitButton
                onClick={handleExportStudent}
                loading={isExporting}
                loadingLabel="Gerando..."
                variant="secondary"
                className="text-sm"
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                Exportar dados
              </SubmitButton>
            </div>

            {(student.address || student.cognitiveDifficulty) && (
              <div className="bg-slate-50 rounded-xl p-4 space-y-3">
                {student.address && (
                  <InfoRow icon={School} label="Endereço" value={student.address} />
                )}
                {student.cognitiveDifficulty && (
                  <div>
                    <p className="text-xs font-medium text-slate-500 mb-1">
                      Dificuldade Cognitiva
                    </p>
                    <p className="text-sm text-slate-700">
                      {student.cognitiveDifficulty}
                    </p>
                  </div>
                )}
              </div>
            )}

            <PortalAccessSection
              studentId={student.id}
              studentName={student.name}
              classId={student.classId}
              className={
                classes.find((c) => c.id === student.classId)?.name
              }
            />
          </div>
        ) : activeTab === "contrato" ? (
          /* ── VIEW MODE: CONTRATO ── */
          <div
            role="tabpanel"
            id="student-panel-contrato"
            aria-labelledby="student-tab-contrato"
            className="space-y-4"
          >
            {(() => {
              const contract = student.contractInfo(undefined, pricingSettings);
              const needsConversion =
                schoolInstallments &&
                contract.billingMode !== "parcelas-semestre" &&
                contract.status !== "rescindido";
              const conversionSemester = needsConversion
                ? selectedSemester(
                    pricingSettings,
                    student.pricingPlan?.semesterName ?? "",
                    contract.startDate
                  )
                : null;
              return (
                <>
                  {needsConversion && (
                    <div
                      role="alert"
                      className="rounded-xl border border-amber-300 bg-amber-50 p-4 space-y-3"
                    >
                      <p className="text-sm font-medium text-amber-900">
                        Este contrato ainda está no modo mensalidades
                      </p>
                      <p className="text-sm text-amber-900">
                        A escola cobra por parcelas do semestre letivo,
                        mas este contrato foi criado no modo antigo: o
                        término conta meses corridos a partir do início
                        {contract.endDate
                          ? ` (${formatDate(contract.endDate)})`
                          : ""}
                        . Converta para que o término siga o fim das
                        aulas
                        {conversionSemester
                          ? ` do ${conversionSemester.name} (${formatDate(conversionSemester.endDate)})`
                          : " do semestre"}{" "}
                        e as cobranças virem parcelas do período letivo.
                      </p>
                      <button
                        type="button"
                        onClick={() =>
                          openContractPanel(openConvertToInstallments)
                        }
                        className="flex items-center gap-2 min-h-11 px-4 py-2 bg-amber-600 text-white rounded-lg hover:bg-amber-700 text-sm"
                      >
                        <Edit className="w-4 h-4" aria-hidden="true" />
                        Converter para parcelas do semestre
                      </button>
                    </div>
                  )}
                  {contract.billingMode === "parcelas-semestre" &&
                    contract.semesterSource === "missing" &&
                    contract.semester && (
                      <div
                        role="alert"
                        className="rounded-xl border border-amber-300 bg-amber-50 p-4 space-y-2"
                      >
                        <p className="text-sm font-medium text-amber-900">
                          Semestre fora da configuração da escola
                        </p>
                        <p className="text-sm text-amber-900">
                          O semestre {contract.semester.name} deste
                          contrato não está mais nas configurações de
                          preços. O término mostrado usa o calendário
                          gravado no contrato (aulas até{" "}
                          {formatDate(contract.semester.endDate)}). Recrie
                          o semestre nas configurações ou edite o
                          contrato para escolher outro semestre.
                        </p>
                      </div>
                    )}
                  <div className="bg-slate-50 rounded-xl p-4 space-y-3">
                    <InfoRow
                      icon={FileText}
                      label="Status do contrato"
                      value={
                        contract.status === "vencido"
                          ? `Vencido em ${formatDate(contract.endDate!)} — renove para continuar cobrando`
                          : contract.status === "rescindido"
                            ? `Rescindido em ${formatDate(contract.terminatedAt!)}`
                            : contract.notStarted
                              ? `Pré-matrícula — inicia em ${startMonthShortLabel(contract.startDate)}`
                              : contract.daysToEnd !== null && contract.daysToEnd <= 30
                                ? `Vigente — vence em ${contract.daysToEnd} ${contract.daysToEnd === 1 ? "dia" : "dias"}`
                                : "Vigente"
                      }
                    />
                    <InfoRow
                      icon={Calendar}
                      label="Início do contrato"
                      value={formatDate(contract.startDate)}
                    />
                    <InfoRow
                      icon={Calendar}
                      label={
                        contract.billingMode === "parcelas-semestre"
                          ? "Parcelas"
                          : "Duração"
                      }
                      value={
                        contract.billingMode === "parcelas-semestre"
                          ? installmentsLabel(contract.installments ?? 0)
                          : contractDurationLabel(contract.durationMonths)
                      }
                    />
                    {contract.billingMode === "parcelas-semestre" &&
                      contract.semester && (
                        <>
                          <InfoRow
                            icon={Calendar}
                            label="Calendário letivo"
                            value={`${contract.semester.name} — aulas de ${formatDate(contract.semester.startDate)} a ${formatDate(contract.semester.endDate)}${contract.semester.note ? ` · ${contract.semester.note}` : ""}`}
                          />
                          <InfoRow
                            icon={Wallet}
                            label="Entrada no período"
                            value={CONTRACT_ENTRY_KIND_LABELS[contract.entryKind]}
                          />
                        </>
                      )}
                    <InfoRow
                      icon={Calendar}
                      label="Término"
                      value={
                        contract.endDate
                          ? contract.billingMode === "parcelas-semestre"
                            ? `${formatDate(contract.endDate)} (fim das aulas do semestre)`
                            : formatDate(contract.endDate)
                          : "Sem término (indefinido)"
                      }
                    />
                    {student.pricingPlan && (
                      <>
                        <InfoRow
                          icon={Wallet}
                          label="Plano contratado"
                          value={`${student.pricingPlan.semesterName} · ${student.pricingPlan.level} · ${contract.billingMode === "parcelas-semestre" ? installmentsLabel(student.pricingPlan.months) : contractDurationLabel(student.pricingPlan.months)}`}
                        />
                        <InfoRow
                          icon={Wallet}
                          label={
                            contract.billingMode === "parcelas-semestre"
                              ? "Valor da parcela do plano"
                              : "Mensalidade do plano"
                          }
                          value={
                            student.pricingPlan.fromTable
                              ? `${formatCents(student.pricingPlan.tableMonthlyCents)} (valor da tabela)`
                              : `${formatCents(student.pricingPlan.chargedMonthlyCents)} (ajuste manual; tabela: ${formatCents(student.pricingPlan.tableMonthlyCents)})`
                          }
                        />
                        {pricingSettings.onTimeDiscountCents > 0 && (
                          <InfoRow
                            icon={Wallet}
                            label="Com desconto de pontualidade"
                            value={`${formatCents(Math.max(0, student.monthlyPaymentCents - pricingSettings.onTimeDiscountCents))} pagando até o vencimento`}
                          />
                        )}
                      </>
                    )}
                    {contract.terminationReason && (
                      <InfoRow
                        icon={FileText}
                        label="Motivo da rescisão"
                        value={contract.terminationReason}
                      />
                    )}
                    <p className="text-xs text-slate-500">
                      {contract.billingMode === "parcelas-semestre"
                        ? "As parcelas só existem dentro do período letivo do semestre contratado — o término acompanha o fim das aulas configurado para o semestre. Meses fora do período não geram parcela nem atraso."
                        : "A cobrança mensal só existe dentro do período do contrato. Meses fora do período não geram mensalidade nem atraso."}
                    </p>
                  </div>

                  <ContractSignatureSection
                    studentId={student.id}
                    studentName={student.name}
                  />

                  {contract.billingMode === "parcelas-semestre" &&
                    contract.periods.length > 0 && (
                      <div className="bg-slate-50 rounded-xl p-4 space-y-2">
                        <p className="text-sm font-medium text-slate-700">
                          Cronograma de parcelas
                        </p>
                        <ul className="space-y-1">
                          {installmentScheduleRows(contract).map((row) => (
                            <li
                              key={row.key}
                              className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm text-slate-600"
                            >
                              <span>
                                {row.label} · vence {formatDate(row.dueDate)}
                              </span>
                              <span className="font-medium text-slate-800">
                                {formatCents(row.netCents)}
                                {row.promoCents > 0
                                  ? ` (desconto de ${formatCents(row.promoCents)})`
                                  : ""}
                              </span>
                            </li>
                          ))}
                        </ul>
                        {pricingSettings.onTimeDiscountCents > 0 && (
                          <p className="text-xs text-slate-500">
                            Pagando até o vencimento, cada parcela tem{" "}
                            {formatCents(pricingSettings.onTimeDiscountCents)}{" "}
                            de desconto de pontualidade.
                          </p>
                        )}
                      </div>
                    )}

                  {contract.renewals.length > 0 && (
                    <div className="bg-slate-50 rounded-xl p-4 space-y-2">
                      <p className="text-sm font-medium text-slate-700">
                        Histórico de renovações
                      </p>
                      {contract.renewals.map((renewal, i) => (
                        <p key={i} className="text-sm text-slate-600">
                          {formatDate(renewal.renewedAt)} —{" "}
                          {contractDurationLabel(renewal.durationMonths)}
                          {renewal.newEndDate
                            ? `, novo término em ${formatDate(renewal.newEndDate)}`
                            : ", contrato indefinido"}
                        </p>
                      ))}
                    </div>
                  )}

                  <div className="bg-slate-50 rounded-xl p-4 space-y-3">
                    <p className="text-sm font-medium text-slate-700">
                      Descontos promocionais
                    </p>
                    <p className="text-xs text-slate-500">
                      Reduções com descrição (promoções e acordos), numa
                      parcela específica ou em todas. Valem para parcelas
                      em aberto e futuras — parcelas já pagas mantêm o
                      valor registrado.
                    </p>
                    {student.promotionalDiscounts.length === 0 ? (
                      <p className="text-sm text-slate-500">
                        Nenhum desconto cadastrado.
                      </p>
                    ) : (
                      <ul className="space-y-2">
                        {student.promotionalDiscounts.map((discount) => (
                          <li
                            key={discount.id}
                            className="flex flex-wrap items-center gap-2 rounded-lg bg-white border border-slate-200 px-3 py-2"
                          >
                            <span className="flex-1 min-w-40 text-sm text-slate-700">
                              <strong>{discount.description}</strong> —{" "}
                              {promoValueLabel(discount, formatCents)} ·{" "}
                              {promoScopeLabel(discount.scope)}
                              {!discount.active && " · desativado"}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                void savePromoDiscounts(
                                  student.promotionalDiscounts.map((d) =>
                                    d.id === discount.id
                                      ? { ...d, active: !d.active }
                                      : d
                                  ),
                                  discount.active
                                    ? "Desconto desativado."
                                    : "Desconto ativado."
                                )
                              }
                              disabled={isSavingPromo}
                              className="min-h-11 px-3 text-sm text-blue-700 border border-blue-300 rounded-lg hover:bg-blue-50 disabled:opacity-50"
                            >
                              {discount.active ? "Desativar" : "Ativar"}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void savePromoDiscounts(
                                  student.promotionalDiscounts.filter(
                                    (d) => d.id !== discount.id
                                  ),
                                  "Desconto removido."
                                )
                              }
                              disabled={isSavingPromo}
                              aria-label={`Remover desconto ${discount.description}`}
                              className="flex items-center justify-center min-w-11 min-h-11 rounded-lg text-red-600 hover:bg-red-50 disabled:opacity-50"
                            >
                              <Trash2 className="w-4 h-4" aria-hidden="true" />
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                    <div className="grid md:grid-cols-2 gap-3">
                      <FormField name="promoDescription" label="Descrição breve">
                        <input
                          type="text"
                          value={promoDescription}
                          maxLength={80}
                          placeholder="Ex.: Promoção matrícula antecipada"
                          onChange={(e) => setPromoDescription(e.target.value)}
                          className={inputClassName(false, "text-sm")}
                          disabled={isSavingPromo}
                        />
                      </FormField>
                      <FormField name="promoKind" label="Tipo de desconto">
                        <select
                          value={promoKind}
                          onChange={(e) =>
                            setPromoKind(e.target.value as "fixed" | "percent")
                          }
                          className={inputClassName(false, "text-sm")}
                          disabled={isSavingPromo}
                        >
                          <option value="fixed">Valor fixo por parcela (R$)</option>
                          <option value="percent">Percentual por parcela (%)</option>
                        </select>
                      </FormField>
                      <FormField
                        name="promoValue"
                        label={
                          promoKind === "fixed"
                            ? "Valor do desconto (R$)"
                            : "Percentual (%)"
                        }
                      >
                        <input
                          type="text"
                          inputMode="decimal"
                          value={promoValueText}
                          placeholder={promoKind === "fixed" ? "10,00" : "10"}
                          onChange={(e) => setPromoValueText(e.target.value)}
                          className={inputClassName(false, "text-sm")}
                          disabled={isSavingPromo}
                        />
                      </FormField>
                      <FormField name="promoScope" label="Aplicar em">
                        <select
                          value={promoScope}
                          onChange={(e) => setPromoScope(e.target.value)}
                          className={inputClassName(false, "text-sm")}
                          disabled={isSavingPromo}
                        >
                          <option value="all">Todas as parcelas</option>
                          {promoCompetenceOptions().map((option) => (
                            <option key={option.value} value={option.value}>
                              Só em {option.label}
                            </option>
                          ))}
                        </select>
                      </FormField>
                    </div>
                    <SubmitButton
                      onClick={handleAddPromoDiscount}
                      loading={isSavingPromo}
                      loadingLabel="Salvando..."
                      className="text-sm"
                    >
                      <Plus className="w-4 h-4" aria-hidden="true" />
                      Adicionar desconto
                    </SubmitButton>
                  </div>

                  {contractAction === "none" && (
                    <div className="flex flex-wrap gap-2">
                      <button
                        onClick={() => openContractPanel(openContractEdit)}
                        className="flex items-center gap-2 min-h-11 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 text-sm"
                      >
                        <Edit className="w-4 h-4" aria-hidden="true" />
                        Editar contrato
                      </button>
                      <button
                        onClick={() => openContractPanel(openRenew)}
                        className="flex items-center gap-2 min-h-11 px-4 py-2 border border-blue-600 text-blue-700 rounded-lg hover:bg-blue-50 text-sm"
                      >
                        <Plus className="w-4 h-4" aria-hidden="true" />
                        {contract.status === "rescindido"
                          ? "Reativar contrato"
                          : "Renovar"}
                      </button>
                      {contract.status !== "rescindido" && (
                        <button
                          onClick={() => openContractPanel(openTerminate)}
                          className="flex items-center gap-2 min-h-11 px-4 py-2 border border-red-300 text-red-700 rounded-lg hover:bg-red-50 text-sm"
                        >
                          <X className="w-4 h-4" aria-hidden="true" />
                          Rescindir
                        </button>
                      )}
                      <button
                        onClick={() =>
                          router.push(
                            `/dashboard/student/${student.id}/documentos?doc=contrato`
                          )
                        }
                        className="flex items-center gap-2 min-h-11 px-4 py-2 border border-slate-500 text-slate-700 rounded-lg hover:bg-slate-50 text-sm"
                      >
                        <Printer className="w-4 h-4" aria-hidden="true" />
                        Imprimir contrato
                      </button>
                    </div>
                  )}

                  {contractAction === "edit" && (
                    <div
                      ref={contractPanelRef}
                      className="bg-blue-50 border border-blue-100 rounded-xl p-4 space-y-4 scroll-mt-4"
                    >
                      <p
                        ref={contractPanelTitleRef}
                        tabIndex={-1}
                        className="text-sm font-medium text-slate-700 rounded outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                      >
                        {convertingContract
                          ? "Converter para parcelas do semestre"
                          : "Editar contrato"}
                      </p>
                      {convertingContract && (
                        <p className="text-sm text-slate-600">
                          Revise o semestre, o número de parcelas e o
                          valor. Ao salvar, o término passa a ser o fim
                          das aulas do semestre e as cobranças viram
                          parcelas do período letivo. Parcelas já pagas
                          não são alteradas.
                        </p>
                      )}
                      <div className="grid md:grid-cols-2 gap-4">
                        <PricingPlanFields
                          settings={pricingSettings}
                          level={contractLevel}
                          onLevelChange={(level) => {
                            setContractLevel(level);
                            applySuggestionTo(
                              level,
                              contractDuration,
                              contractStart || student.contractStartDate,
                              setContractMonthlyText,
                              schoolInstallments
                                ? {
                                    installmentsMode: true,
                                    semesterName: contractSemesterName,
                                  }
                                : undefined
                            );
                          }}
                          durationValue={contractDuration}
                          onDurationChange={(value) => {
                            setContractDuration(value);
                            applySuggestionTo(
                              contractLevel,
                              value,
                              contractStart || student.contractStartDate,
                              setContractMonthlyText,
                              schoolInstallments
                                ? {
                                    installmentsMode: true,
                                    semesterName: contractSemesterName,
                                  }
                                : undefined
                            );
                          }}
                          contractStartDate={
                            contractStart || student.contractStartDate
                          }
                          monthlyCents={parseMoneyInput(contractMonthlyText)}
                          onApplySuggestion={(suggestion) =>
                            setContractMonthlyText(
                              formatCentsInput(suggestion.monthlyCents)
                            )
                          }
                          disabled={isSavingContract}
                          durationName="contractDuration"
                          levelName="contractLevel"
                          semesterName={contractSemesterName}
                          onSemesterChange={(name) => {
                            setContractSemesterName(name);
                            const remaining = remainingInstallments(
                              pricingSettings,
                              name,
                              contractStart || student.contractStartDate
                            );
                            if (remaining > 0) {
                              setContractDuration(String(remaining));
                              applySuggestionTo(
                                contractLevel,
                                String(remaining),
                                contractStart || student.contractStartDate,
                                setContractMonthlyText,
                                { installmentsMode: true, semesterName: name }
                              );
                            }
                          }}
                          entryKind={contractEntryKindState}
                          onEntryKindChange={setContractEntryKindState}
                          semesterFieldName="contractSemesterEdit"
                          entryKindFieldName="contractEntryKindEdit"
                        />
                        <FormField
                          name="contractStart"
                          label={
                            schoolInstallments
                              ? "Entrada no período"
                              : "Início do contrato"
                          }
                        >
                          <input
                            type="date"
                            value={contractStart}
                            onChange={(e) => {
                              setContractStart(e.target.value);
                              applySuggestionTo(
                                contractLevel,
                                contractDuration,
                                e.target.value,
                                setContractMonthlyText,
                                schoolInstallments
                                  ? {
                                      installmentsMode: true,
                                      semesterName: contractSemesterName,
                                    }
                                  : undefined
                              );
                            }}
                            className={inputClassName(false, "text-sm")}
                            disabled={isSavingContract}
                          />
                        </FormField>
                        <FormField
                          name="contractMonthly"
                          label={
                            schoolInstallments
                              ? "Valor da parcela (R$)"
                              : "Mensalidade (R$)"
                          }
                        >
                          <input
                            type="text"
                            inputMode="decimal"
                            value={contractMonthlyText}
                            onChange={(e) =>
                              setContractMonthlyText(e.target.value)
                            }
                            className={inputClassName(false, "text-sm")}
                            disabled={isSavingContract}
                          />
                        </FormField>
                      </div>
                      <p className="text-xs text-slate-500">
                        {schoolInstallments
                          ? "O término é o fim das aulas do semestre escolhido; as parcelas vencem dentro do período letivo."
                          : "O término é recalculado a partir do início e da duração, reaplicando as renovações registradas."}
                      </p>
                      <div className="flex justify-end gap-2">
                        <button
                          onClick={() => {
                            setContractAction("none");
                            setConvertingContract(false);
                          }}
                          disabled={isSavingContract}
                          className="min-h-11 px-4 py-2 text-slate-700 border border-slate-500 rounded-lg hover:bg-slate-100 text-sm disabled:opacity-50"
                        >
                          Cancelar
                        </button>
                        <SubmitButton
                          onClick={handleEditContract}
                          loading={isSavingContract}
                          loadingLabel="Salvando..."
                          className="text-sm"
                        >
                          Salvar contrato
                        </SubmitButton>
                      </div>
                    </div>
                  )}

                  {contractAction === "renew" && (
                    <div
                      ref={contractPanelRef}
                      className="bg-blue-50 border border-blue-100 rounded-xl p-4 space-y-4 scroll-mt-4"
                    >
                      <p
                        ref={contractPanelTitleRef}
                        tabIndex={-1}
                        className="text-sm font-medium text-slate-700 rounded outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                      >
                        {contract.status === "rescindido"
                          ? "Reativar contrato"
                          : "Renovar contrato"}
                      </p>
                      <div className="grid md:grid-cols-2 gap-4">
                        <PricingPlanFields
                          settings={pricingSettings}
                          level={renewLevel}
                          onLevelChange={(level) => {
                            setRenewLevel(level);
                            applySuggestionTo(
                              level,
                              renewDuration,
                              schoolInstallments
                                ? renewalPeriodStart(renewSemesterName)
                                : renewalStartDate(),
                              setRenewMonthlyText,
                              schoolInstallments
                                ? {
                                    installmentsMode: true,
                                    semesterName: renewSemesterName,
                                  }
                                : undefined
                            );
                          }}
                          durationValue={renewDuration}
                          onDurationChange={(value) => {
                            setRenewDuration(value);
                            applySuggestionTo(
                              renewLevel,
                              value,
                              schoolInstallments
                                ? renewalPeriodStart(renewSemesterName)
                                : renewalStartDate(),
                              setRenewMonthlyText,
                              schoolInstallments
                                ? {
                                    installmentsMode: true,
                                    semesterName: renewSemesterName,
                                  }
                                : undefined
                            );
                          }}
                          contractStartDate={
                            schoolInstallments
                              ? renewalPeriodStart(renewSemesterName)
                              : renewalStartDate()
                          }
                          monthlyCents={parseMoneyInput(renewMonthlyText)}
                          onApplySuggestion={(suggestion) =>
                            setRenewMonthlyText(
                              formatCentsInput(suggestion.monthlyCents)
                            )
                          }
                          disabled={isSavingContract}
                          durationName="renewDuration"
                          levelName="renewLevel"
                          semesterName={renewSemesterName}
                          onSemesterChange={(name) => {
                            setRenewSemesterName(name);
                            const remaining = remainingInstallments(
                              pricingSettings,
                              name,
                              renewalPeriodStart(name)
                            );
                            if (remaining > 0) {
                              setRenewDuration(String(remaining));
                              applySuggestionTo(
                                renewLevel,
                                String(remaining),
                                renewalPeriodStart(name),
                                setRenewMonthlyText,
                                { installmentsMode: true, semesterName: name }
                              );
                            }
                          }}
                          entryKind={renewEntryKindState}
                          onEntryKindChange={setRenewEntryKindState}
                          semesterFieldName="renewSemester"
                          entryKindFieldName="renewEntryKind"
                        />
                        <FormField
                          name="renewMonthly"
                          label={
                            schoolInstallments
                              ? "Valor da parcela (R$)"
                              : "Mensalidade (R$)"
                          }
                        >
                          <input
                            type="text"
                            inputMode="decimal"
                            value={renewMonthlyText}
                            onChange={(e) =>
                              setRenewMonthlyText(e.target.value)
                            }
                            className={inputClassName(false, "text-sm")}
                            disabled={isSavingContract}
                          />
                        </FormField>
                      </div>
                      <p className="text-xs text-slate-500">
                        {contract.status === "rescindido"
                          ? "O contrato volta a valer a partir de hoje, e a cobrança recomeça neste mês."
                          : contract.status === "vencido"
                            ? "O novo período começa hoje e a cobrança recomeça neste mês."
                            : "O novo período é acrescentado ao término atual."}{" "}
                        Depois de renovar, gere o termo na aba Documentos.
                      </p>
                      <div className="flex justify-end gap-2">
                        <button
                          onClick={() => setContractAction("none")}
                          disabled={isSavingContract}
                          className="min-h-11 px-4 py-2 text-slate-700 border border-slate-500 rounded-lg hover:bg-slate-100 text-sm disabled:opacity-50"
                        >
                          Cancelar
                        </button>
                        <SubmitButton
                          onClick={handleRenewContract}
                          loading={isSavingContract}
                          loadingLabel="Renovando..."
                          className="text-sm"
                        >
                          Confirmar renovação
                        </SubmitButton>
                      </div>
                    </div>
                  )}

                  {contractAction === "terminate" && (
                    <div
                      ref={contractPanelRef}
                      className="bg-red-50 border border-red-200 rounded-xl p-4 space-y-4 scroll-mt-4"
                    >
                      <p
                        ref={contractPanelTitleRef}
                        tabIndex={-1}
                        className="text-sm font-medium text-slate-700 rounded outline-none focus-visible:ring-2 focus-visible:ring-red-500"
                      >
                        Rescindir contrato
                      </p>
                      <FormField name="terminationDate" label="Data da rescisão">
                        <input
                          type="date"
                          value={terminationDate}
                          onChange={(e) => {
                            setTerminationDate(e.target.value);
                            setSettlementDueDate(
                              defaultSettlementDueDate(e.target.value)
                            );
                          }}
                          className={inputClassName(false, "text-sm")}
                          disabled={isSavingContract}
                        />
                      </FormField>
                      {(() => {
                        const fee = cancellationFee();
                        const hasPlan = student.pricingPlan !== null;
                        const RULE_OPTIONS: {
                          value: CancellationRule;
                          hint: string;
                          disabled?: boolean;
                        }[] = [
                          {
                            value: "tabela",
                            hint: hasPlan
                              ? "Recalcula o período utilizado pela tabela do plano."
                              : "Indisponível: este aluno não tem plano de tabela contratado.",
                            disabled: !hasPlan,
                          },
                          {
                            value: "fixa",
                            hint: "Valor fixo cobrado no cancelamento antecipado.",
                          },
                          {
                            value: "percentual-restante",
                            hint: "Percentual sobre os meses restantes × mensalidade.",
                          },
                          {
                            value: "sem-taxa",
                            hint: "Nenhuma taxa é cobrada.",
                          },
                          {
                            value: "manual",
                            hint: "Valor decidido agora, para este cancelamento.",
                          },
                        ];
                        return (
                          <div className="rounded-lg bg-white border border-red-200 p-3 space-y-3">
                            <fieldset className="space-y-2">
                              <legend className="text-sm font-medium text-slate-700">
                                Taxa de cancelamento
                              </legend>
                              <p className="text-xs text-slate-500">
                                Regra padrão da escola:{" "}
                                {CANCELLATION_RULE_LABELS[cancellationFeeConfig.mode]}
                                . Você pode trocar para este cancelamento.
                              </p>
                              {RULE_OPTIONS.map((option) => (
                                <label
                                  key={option.value}
                                  className={`flex items-start gap-3 min-h-11 ${
                                    option.disabled
                                      ? "opacity-50 cursor-not-allowed"
                                      : "cursor-pointer"
                                  }`}
                                >
                                  <input
                                    type="radio"
                                    name="cancellation-rule"
                                    checked={feeRule === option.value}
                                    disabled={option.disabled || isSavingContract}
                                    onChange={() => setFeeRule(option.value)}
                                    className="w-4 h-4 mt-1 accent-red-600"
                                  />
                                  <span>
                                    <span className="block text-sm font-medium text-slate-800">
                                      {CANCELLATION_RULE_LABELS[option.value]}
                                    </span>
                                    <span className="block text-xs text-slate-500">
                                      {option.hint}
                                    </span>
                                  </span>
                                </label>
                              ))}
                            </fieldset>

                            {feeRule === "fixa" && (
                              <FormField name="feeFixed" label="Valor fixo (R$)">
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  value={feeFixedText}
                                  onChange={(e) => setFeeFixedText(e.target.value)}
                                  className={inputClassName(false, "text-sm")}
                                  disabled={isSavingContract}
                                />
                              </FormField>
                            )}
                            {feeRule === "percentual-restante" && (
                              <FormField
                                name="feePercent"
                                label="Percentual sobre o valor restante (%)"
                              >
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  value={feePercentText}
                                  onChange={(e) => setFeePercentText(e.target.value)}
                                  className={inputClassName(false, "text-sm")}
                                  disabled={isSavingContract}
                                />
                              </FormField>
                            )}
                            {feeRule === "manual" && (
                              <FormField
                                name="feeManual"
                                label="Valor da taxa (R$)"
                              >
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  value={feeManualText}
                                  onChange={(e) => setFeeManualText(e.target.value)}
                                  placeholder="0,00"
                                  className={inputClassName(false, "text-sm")}
                                  disabled={isSavingContract}
                                />
                              </FormField>
                            )}

                            {/* Prévia do cálculo */}
                            <div
                              className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2"
                              aria-live="polite"
                            >
                              <p className="text-sm font-semibold text-slate-800">
                                Prévia do cálculo
                              </p>
                              {!fee.available ? (
                                <p className="text-sm text-red-700 mt-1">
                                  {fee.unavailableReason}
                                </p>
                              ) : (
                                <dl className="mt-1 space-y-0.5 text-sm text-slate-600">
                                  <div className="flex justify-between gap-4">
                                    <dt>Meses utilizados</dt>
                                    <dd className="font-medium text-slate-800">
                                      {fee.usedMonths}
                                      {fee.contractedMonths !== null
                                        ? ` de ${fee.contractedMonths}`
                                        : ""}
                                    </dd>
                                  </div>
                                  {fee.rule === "tabela" &&
                                    fee.usedMonthlyCents !== null && (
                                      <>
                                        <div className="flex justify-between gap-4">
                                          <dt>Mensalidade do período utilizado (tabela)</dt>
                                          <dd className="font-medium text-slate-800">
                                            {formatCents(fee.usedMonthlyCents)}/mês
                                          </dd>
                                        </div>
                                        <div className="flex justify-between gap-4">
                                          <dt>Mensalidade cobrada</dt>
                                          <dd className="font-medium text-slate-800">
                                            {formatCents(fee.chargedMonthlyCents)}/mês
                                          </dd>
                                        </div>
                                        <div className="flex justify-between gap-4">
                                          <dt>Diferença × meses usados</dt>
                                          <dd className="font-medium text-slate-800">
                                            {formatCents(fee.monthlyDifferenceCents ?? 0)} × {fee.usedMonths}
                                          </dd>
                                        </div>
                                      </>
                                    )}
                                  {fee.rule === "percentual-restante" &&
                                    fee.remainingValueCents !== null && (
                                      <>
                                        <div className="flex justify-between gap-4">
                                          <dt>Meses restantes</dt>
                                          <dd className="font-medium text-slate-800">
                                            {fee.remainingMonths}
                                          </dd>
                                        </div>
                                        <div className="flex justify-between gap-4">
                                          <dt>Valor restante do contrato</dt>
                                          <dd className="font-medium text-slate-800">
                                            {formatCents(fee.remainingValueCents)}
                                          </dd>
                                        </div>
                                      </>
                                    )}
                                  {!fee.earlyTermination &&
                                    fee.rule !== "manual" &&
                                    fee.rule !== "sem-taxa" && (
                                      <p className="text-xs text-slate-500">
                                        A rescisão não é antecipada (o contrato já
                                        completou o período), então nenhuma taxa é
                                        gerada.
                                      </p>
                                    )}
                                  <div className="flex justify-between gap-4 border-t border-slate-200 pt-1 mt-1">
                                    <dt className="font-semibold text-slate-800">
                                      Taxa de cancelamento
                                    </dt>
                                    <dd className="font-bold text-slate-800">
                                      {formatCents(fee.amountCents)}
                                    </dd>
                                  </div>
                                </dl>
                              )}
                            </div>

                            {fee.available && fee.amountCents > 0 && (
                              <FormField
                                name="settlementDueDate"
                                label="Vencimento da taxa"
                              >
                                <input
                                  type="date"
                                  value={settlementDueDate}
                                  onChange={(e) =>
                                    setSettlementDueDate(e.target.value)
                                  }
                                  className={inputClassName(false, "text-sm")}
                                  disabled={isSavingContract}
                                />
                              </FormField>
                            )}
                          </div>
                        );
                      })()}
                      <FormField name="terminationReason" label="Motivo (opcional)">
                        <input
                          type="text"
                          value={terminationReason}
                          onChange={(e) => setTerminationReason(e.target.value)}
                          placeholder="Ex.: mudança de cidade da família"
                          className={inputClassName(false, "text-sm")}
                          disabled={isSavingContract}
                        />
                      </FormField>
                      <p className="text-xs text-slate-600">
                        A cobrança vai até o mês da rescisão. Mensalidades
                        em aberto continuam registradas. Depois, gere o
                        termo de rescisão na aba Documentos.
                      </p>
                      <div className="flex justify-end gap-2">
                        <button
                          onClick={() => setContractAction("none")}
                          disabled={isSavingContract}
                          className="min-h-11 px-4 py-2 text-slate-700 border border-slate-500 rounded-lg hover:bg-slate-100 text-sm disabled:opacity-50"
                        >
                          Cancelar
                        </button>
                        <SubmitButton
                          onClick={() => void handleTerminateContract()}
                          loading={isSavingContract}
                          loadingLabel="Rescindindo..."
                          variant="danger"
                          className="text-sm"
                        >
                          Confirmar rescisão
                        </SubmitButton>
                      </div>
                    </div>
                  )}
                </>
              );
            })()}
          </div>
        ) : activeTab === "documentos" ? (
          /* ── VIEW MODE: DOCUMENTOS ── */
          <div
            role="tabpanel"
            id="student-panel-documentos"
            aria-labelledby="student-tab-documentos"
            className="space-y-3"
          >
            <p className="text-sm text-slate-600">
              Documentos gerados com os dados do aluno, do responsável e da
              escola, prontos para imprimir ou salvar em PDF. Os dados da
              escola ficam em{" "}
              <Link href="/dashboard/escola" className="text-blue-700 hover:underline">
                Dados da Escola
              </Link>
              .
            </p>
            {DOCUMENT_CATALOG.map((entry) => (
              <div
                key={entry.id}
                className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex items-center justify-between gap-3"
              >
                <div>
                  <p className="text-sm font-semibold text-slate-800">
                    {entry.title}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {entry.description}
                  </p>
                  {entry.id === "recibo" && !historyLoading && (
                    <p className="text-xs text-slate-500 mt-0.5">
                      {history.filter((p) => p.status === "paid").length}{" "}
                      mensalidade(s) paga(s) com recibo disponível.
                    </p>
                  )}
                </div>
                <button
                  onClick={() =>
                    router.push(
                      `/dashboard/student/${student.id}/documentos?doc=${entry.id}`
                    )
                  }
                  className="flex items-center gap-2 min-h-11 px-3 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 text-sm shrink-0"
                >
                  <Printer className="w-4 h-4" aria-hidden="true" />
                  Abrir
                </button>
              </div>
            ))}
          </div>
        ) : activeTab === "anotacoes" ? (
          /* ── VIEW MODE: ANOTAÇÕES ── */
          <div
            role="tabpanel"
            id="student-panel-anotacoes"
            aria-labelledby="student-tab-anotacoes"
            className="space-y-4"
          >
            {/* Formulário para nova anotação */}
            <div className="bg-blue-50 border border-blue-100 rounded-xl p-4">
              <FormField name="noteContent" label="Nova anotação" error={noteError || undefined}>
                <textarea
                  rows={3}
                  value={noteContent}
                  onChange={(e) => {
                    setNoteContent(e.target.value);
                    setNoteError("");
                  }}
                  placeholder="Escreva uma anotação sobre o aluno..."
                  className={inputClassName(Boolean(noteError), "text-sm resize-none")}
                  disabled={isSavingNote}
                />
              </FormField>
              <div className="flex justify-end mt-2">
                <SubmitButton
                  onClick={handleAddNote}
                  loading={isSavingNote}
                  loadingLabel="Salvando..."
                  className="text-sm"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  Salvar anotação
                </SubmitButton>
              </div>
            </div>

            {/* Lista de anotações */}
            {notesLoading ? (
              <ListSkeleton />
            ) : notesError ? (
              <ErrorState
                message={notesError}
                onRetry={() => loadNotes(student.id)}
              />
            ) : notes.length === 0 ? (
              <div className="text-center py-8">
                <ClipboardList className="w-10 h-10 text-slate-300 mx-auto mb-2" aria-hidden="true" />
                <p className="text-slate-600 text-sm font-medium">
                  Nenhuma anotação ainda.
                </p>
                <p className="text-slate-500 text-sm mt-1">
                  Use o campo acima para registrar observações sobre o aluno.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {notes.map((note) => (
                  <div
                    key={note.id}
                    className="bg-white border border-slate-200 rounded-xl p-4"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm text-slate-700 flex-1 whitespace-pre-wrap">
                        {note.content}
                      </p>
                      <button
                        onClick={() => handleRemoveNote(note.id)}
                        disabled={deletingNoteId === note.id}
                        aria-label="Apagar anotação"
                        className="flex items-center justify-center min-w-11 min-h-11 -my-1 -mr-1 hover:bg-red-50 rounded-lg transition-colors text-red-500 hover:text-red-700 disabled:opacity-50 shrink-0"
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                    <p className="text-xs text-slate-500 mt-2">
                      {new Date(note.createdAt).toLocaleDateString("pt-BR", {
                        day: "2-digit",
                        month: "long",
                        year: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          /* ── VIEW MODE: PAGAMENTOS ── */
          <div
            role="tabpanel"
            id="student-panel-pagamentos"
            aria-labelledby="student-tab-pagamentos"
            className="space-y-3"
          >
            {historyLoading ? (
              <ListSkeleton />
            ) : historyError ? (
              <ErrorState
                message={historyError}
                onRetry={() => loadHistory(student.id, student.supportStartDate)}
              />
            ) : history.length === 0 ? (
              <div className="text-center py-8">
                <Wallet className="w-10 h-10 text-slate-300 mx-auto mb-2" aria-hidden="true" />
                <p className="text-slate-600 text-sm font-medium">
                  Nenhum pagamento registrado ainda.
                </p>
                <p className="text-slate-500 text-sm mt-1">
                  Os pagamentos registrados no Financeiro aparecem aqui.
                </p>
              </div>
            ) : (
              history.map((payment) => {
                // Status efetivo: pendente vencido conta como atrasado,
                // mesmo antes de o robô diário transicionar o status.
                const effectiveStatus =
                  payment.status !== "paid" &&
                  compareCivilDates(todayCivil(), payment.dueDate) > 0
                    ? "overdue"
                    : payment.status;
                const cfg = STATUS_CONFIG[effectiveStatus];
                return (
                  <div
                    key={payment.id}
                    className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex items-center justify-between gap-3"
                  >
                    <div>
                      <p className="text-sm font-semibold text-slate-800">
                        {MONTHS_SHORT[payment.month - 1]}/{payment.year}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Esperado: {formatCurrency(payment.expectedValueCents)}
                        {payment.paidValueCents !== undefined &&
                          ` · Pago: ${formatCurrency(payment.paidValueCents)}`}
                      </p>
                      {effectiveStatus === "overdue" && (
                        <p className="text-xs text-red-600 font-medium mt-0.5">
                          Valor atualizado com multa:{" "}
                          {formatCurrency(
                            MonthlyPayment.calculateAmountDueCents(
                              payment.expectedValueCents,
                              MonthlyPayment.calculateMonthsLate(
                                payment.dueDate
                              ),
                              lateFeeConfig
                            )
                          )}
                        </p>
                      )}
                      {payment.paidAtDate && (
                        <p className="text-xs text-slate-500 mt-0.5">
                          Pago em {formatDate(payment.paidAtDate)}
                        </p>
                      )}
                      {payment.notes && (
                        <p className="text-xs text-slate-500 mt-0.5 italic">
                          {payment.notes}
                        </p>
                      )}
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold ${cfg.bg} ${cfg.text} shrink-0`}
                    >
                      {cfg.icon}
                      {cfg.label}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>

      {/* FOOTER */}
      <div className="flex justify-end gap-3 p-6 border-t border-slate-200 bg-slate-50 shrink-0">
        {isEditing ? (
          <>
            <button
              onClick={handleCancel}
              disabled={isLoading}
              className="min-h-11 px-4 py-2 text-slate-700 border border-slate-500 rounded-lg hover:bg-slate-100 disabled:opacity-50 text-sm"
            >
              Cancelar
            </button>
            <SubmitButton
              onClick={() =>
                editFormRef.current?.requestSubmit()
              }
              loading={isLoading}
              className="text-sm"
            >
              <Save className="w-4 h-4" aria-hidden="true" />
              Salvar
            </SubmitButton>
          </>
        ) : (
          <>
            <button
              onClick={onClose}
              className="min-h-11 px-4 py-2 text-slate-700 border border-slate-500 rounded-lg hover:bg-slate-100 text-sm"
            >
              Fechar
            </button>
            <button
              onClick={() => setIsEditing(true)}
              className="flex items-center gap-2 min-h-11 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 text-sm"
            >
              <Edit className="w-4 h-4" aria-hidden="true" />
              Editar
            </button>
          </>
        )}
      </div>
    </Modal>
  );
}

function InfoRow({
  icon: Icon,
  label,
  value,
}: {
  icon: React.ElementType;
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-start gap-3">
      <Icon className="w-4 h-4 text-slate-500 mt-0.5 shrink-0" aria-hidden="true" />
      <div>
        <p className="text-xs text-slate-500">{label}</p>
        <p className="text-sm font-medium text-slate-800">{value}</p>
      </div>
    </div>
  );
}
