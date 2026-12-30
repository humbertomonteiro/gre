import { StudentError } from "@/core/errors/StudentError";
import { parseMoneyInput } from "@/core/application/money/money";
import {
  compareCivilDates,
  isCivilDate,
  todayCivil,
} from "@/core/application/dates/civilDate";
import {
  RegistrationDiscountValues,
  registrationDiscountErrors,
} from "./registrationDiscount";

/**
 * Erros de validação por campo: mapeamento dos erros de domínio para
 * os campos dos formulários, validações no cliente (mesmas regras do
 * domínio, para feedback imediato) e foco no primeiro erro.
 */

export type FieldErrors = Record<string, string>;

/** Ids dos campos nos formulários seguem o padrão `field-<nome>`. */
export function fieldId(name: string): string {
  return `field-${name}`;
}

export function fieldErrorId(name: string): string {
  return `field-${name}-error`;
}

export function fieldHintId(name: string): string {
  return `field-${name}-hint`;
}

/**
 * Converte um erro de domínio do aluno em erro de campo do formulário.
 * Retorna null quando o erro não pertence a um campo específico.
 */
export function studentFieldError(
  error: unknown
): { field: string; message: string } | null {
  if (!(error instanceof StudentError)) return null;

  const { field, message } = error;
  switch (field) {
    case "name":
      return { field: "name", message };
    case "monthlyPayment":
      return { field: "monthlyPayment", message };
    case "paymentDay":
      return { field: "paymentDay", message };
    case "grade":
      return { field: "grade", message };
    case "phone":
      return { field: "phone", message };
    case "guardianName":
      return { field: "guardianName", message };
    case "schoolName":
      return { field: "schoolName", message };
    case "address":
      return { field: "address", message };
    case "cognitiveDifficulty":
    case "healthProfile":
      return { field: "cognitiveDifficulty", message };
    case "guardianEmail":
      return { field: "guardianEmail", message };
    case "guardianEmailConsent":
      return { field: "guardianEmailConsent", message };
    case "guardianWhatsappConsent":
      return { field: "whatsappConsent", message };
    case "guardianDataConsent":
      return { field: "dataConsent", message };
    case "age":
      return { field: "birthDate", message };
    case "birthDate":
      return { field: "birthDate", message };
    case "supportStartDate":
      return { field: "supportStartDate", message };
    case "dates":
      return {
        field: message.toLowerCase().includes("nascimento")
          ? "birthDate"
          : "supportStartDate",
        message,
      };
    default:
      return null;
  }
}

/**
 * Move o foco para o primeiro campo com erro (na ordem visual do
 * formulário) e rola até ele. Retorna true se focou algum campo.
 */
export function focusFirstFieldError(
  errors: FieldErrors,
  order: string[],
  root: ParentNode = document
): boolean {
  for (const name of order) {
    if (!errors[name]) continue;
    const el = root.querySelector<HTMLElement>(`#${CSS.escape(fieldId(name))}`);
    if (el) {
      el.focus({ preventScroll: true });
      el.scrollIntoView({ block: "center", behavior: "smooth" });
      return true;
    }
  }
  return false;
}

// ─── Validações de formulário (cliente) ──────────────────────────────────────

export interface StudentFormValues {
  name: string;
  birthDate: string;
  grade: string;
  phone: string;
  schoolName: string;
  guardianName: string;
  guardianEmail: string;
  classId: string;
  monthlyPayment: string;
  paymentDay: string;
  supportStartDate: string;
  dataConsent: boolean;
  /** Desconto opcional do cadastro (R$ inteiro ou percentual). */
  discount?: RegistrationDiscountValues;
}

export const STUDENT_FORM_ORDER = [
  "name",
  "birthDate",
  "grade",
  "phone",
  "schoolName",
  "guardianName",
  "guardianEmail",
  "classId",
  "monthlyPayment",
  "discountValue",
  "discountDescription",
  "paymentDay",
  "supportStartDate",
  "dataConsent",
];

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function isFutureDate(value: string): boolean {
  if (!isCivilDate(value)) return false;
  return compareCivilDates(value, todayCivil()) > 0;
}

export function validateStudentForm(values: StudentFormValues): FieldErrors {
  const errors: FieldErrors = {};

  if (!values.name.trim()) {
    errors.name = "Informe o nome do estudante.";
  } else if (values.name.trim().length < 2) {
    errors.name = "O nome deve ter pelo menos 2 caracteres.";
  }

  if (!values.birthDate) {
    errors.birthDate = "Informe a data de nascimento.";
  } else if (isFutureDate(values.birthDate)) {
    errors.birthDate = "A data de nascimento não pode ser futura.";
  }

  if (!values.grade) {
    errors.grade = "Selecione a série/ano.";
  }

  const phoneDigits = values.phone.replace(/\D/g, "");
  if (!values.phone.trim()) {
    errors.phone = "Informe o telefone do responsável.";
  } else if (phoneDigits.length < 10) {
    errors.phone = "O telefone deve ter pelo menos 10 dígitos (com DDD).";
  }

  if (!values.schoolName.trim()) {
    errors.schoolName = "Informe o nome da escola.";
  }

  if (!values.guardianName.trim()) {
    errors.guardianName = "Informe o nome do responsável.";
  } else if (values.guardianName.trim().length < 2) {
    errors.guardianName =
      "O nome do responsável deve ter pelo menos 2 caracteres.";
  }

  if (values.guardianEmail.trim() && !EMAIL_REGEX.test(values.guardianEmail.trim())) {
    errors.guardianEmail = "O e-mail do responsável é inválido.";
  }

  if (!values.classId) {
    errors.classId = "Selecione uma turma.";
  }

  const paymentCents = parseMoneyInput(values.monthlyPayment);
  if (paymentCents === null || paymentCents <= 0) {
    errors.monthlyPayment = "Informe uma mensalidade maior que zero.";
  }

  if (values.discount) {
    Object.assign(
      errors,
      registrationDiscountErrors(values.discount, paymentCents)
    );
  }

  const day = Number.parseInt(values.paymentDay, 10);
  if (Number.isNaN(day) || day < 1 || day > 31) {
    errors.paymentDay = "O dia de pagamento deve estar entre 1 e 31.";
  }

  if (!values.supportStartDate) {
    errors.supportStartDate = "Informe a data de início do atendimento.";
  }
  // Início futuro é pré-matrícula (alunos do próximo ano): as
  // cobranças só começam no mês de início.

  if (!values.dataConsent) {
    errors.dataConsent =
      "É necessário o consentimento do responsável para cadastrar o aluno.";
  }

  return errors;
}

export interface ClassFormValues {
  name: string;
  time: string;
}

export const CLASS_FORM_ORDER = ["name", "time"];

export function validateClassForm(values: ClassFormValues): FieldErrors {
  const errors: FieldErrors = {};
  if (values.name.trim().length < 3) {
    errors.name = "O nome da turma deve ter pelo menos 3 caracteres.";
  }
  if (!values.time.trim()) {
    errors.time = "Informe o horário da aula.";
  }
  return errors;
}

export interface PaymentFormValues {
  paidValue: string;
  paidAt: string;
}

export const PAYMENT_FORM_ORDER = ["paidValue", "paidAt"];

export function validatePaymentForm(values: PaymentFormValues): FieldErrors {
  const errors: FieldErrors = {};
  const valueCents = parseMoneyInput(values.paidValue);
  if (valueCents === null || valueCents <= 0) {
    errors.paidValue = "Informe um valor válido maior que zero.";
  }
  if (!values.paidAt || !isCivilDate(values.paidAt)) {
    errors.paidAt = "Informe a data do pagamento.";
  }
  return errors;
}

export interface StudentEditFormValues {
  name: string;
  phone: string;
  guardianName: string;
  guardianEmail: string;
  schoolName: string;
  grade: string;
  classId: string;
  /** Mensalidade como texto monetário pt-BR (ex.: "1.234,56"). */
  monthlyPayment: string;
  paymentDay: number;
  /** Início do atendimento (data civil; futura = pré-matrícula). */
  supportStartDate: string;
}

export const STUDENT_EDIT_FORM_ORDER = [
  "name",
  "phone",
  "guardianName",
  "guardianEmail",
  "schoolName",
  "grade",
  "classId",
  "monthlyPayment",
  "paymentDay",
  "supportStartDate",
];

export function validateStudentEditForm(
  values: StudentEditFormValues
): FieldErrors {
  const errors: FieldErrors = {};

  if (!values.name.trim()) {
    errors.name = "Informe o nome do estudante.";
  } else if (values.name.trim().length < 2) {
    errors.name = "O nome deve ter pelo menos 2 caracteres.";
  }

  const phoneDigits = values.phone.replace(/\D/g, "");
  if (values.phone.trim() && phoneDigits.length < 10) {
    errors.phone = "O telefone deve ter pelo menos 10 dígitos (com DDD).";
  }

  if (!values.guardianName.trim()) {
    errors.guardianName = "Informe o nome do responsável.";
  } else if (values.guardianName.trim().length < 2) {
    errors.guardianName =
      "O nome do responsável deve ter pelo menos 2 caracteres.";
  }

  if (
    values.guardianEmail.trim() &&
    !EMAIL_REGEX.test(values.guardianEmail.trim())
  ) {
    errors.guardianEmail = "O e-mail do responsável é inválido.";
  }

  if (!values.schoolName.trim()) {
    errors.schoolName = "Informe o nome da escola.";
  }

  if (!values.grade) {
    errors.grade = "Selecione a série/ano.";
  }

  if (!values.classId) {
    errors.classId = "Selecione uma turma.";
  }

  const editPaymentCents = parseMoneyInput(values.monthlyPayment);
  if (editPaymentCents === null || editPaymentCents <= 0) {
    errors.monthlyPayment = "Informe uma mensalidade maior que zero.";
  }

  if (
    !Number.isInteger(values.paymentDay) ||
    values.paymentDay < 1 ||
    values.paymentDay > 31
  ) {
    errors.paymentDay = "O dia de pagamento deve estar entre 1 e 31.";
  }

  if (!values.supportStartDate || !isCivilDate(values.supportStartDate)) {
    errors.supportStartDate = "Informe a data de início do atendimento.";
  }

  return errors;
}

export interface NoticeFormValues {  subject: string;
  body: string;
}

export const NOTICE_FORM_ORDER = ["noticeSubject", "noticeBody"];

export function validateNoticeForm(values: NoticeFormValues): FieldErrors {
  const errors: FieldErrors = {};
  if (!values.subject.trim()) {
    errors.noticeSubject = "Informe o assunto do aviso.";
  }
  if (!values.body.trim()) {
    errors.noticeBody = "Escreva a mensagem do aviso.";
  }
  return errors;
}

export interface LoginFormValues {
  email: string;
  password: string;
}

export const LOGIN_FORM_ORDER = ["email", "password"];

export function validateLoginForm(values: LoginFormValues): FieldErrors {
  const errors: FieldErrors = {};
  if (!values.email.trim()) {
    errors.email = "Informe seu e-mail.";
  } else if (!EMAIL_REGEX.test(values.email.trim())) {
    errors.email = "O e-mail informado é inválido.";
  }
  if (!values.password) {
    errors.password = "Informe sua senha.";
  }
  return errors;
}

export interface RegisterFormValues {
  name: string;
  email: string;
  password: string;
}

export const REGISTER_FORM_ORDER = ["name", "email", "password"];

export function validateRegisterForm(
  values: RegisterFormValues
): FieldErrors {
  const errors: FieldErrors = {};
  if (!values.name.trim()) {
    errors.name = "Informe seu nome.";
  } else if (values.name.trim().length < 2) {
    errors.name = "O nome deve ter pelo menos 2 caracteres.";
  }
  if (!values.email.trim()) {
    errors.email = "Informe seu e-mail.";
  } else if (!EMAIL_REGEX.test(values.email.trim())) {
    errors.email = "O e-mail informado é inválido.";
  }
  if (!values.password) {
    errors.password = "Crie uma senha.";
  } else if (values.password.length < 6) {
    errors.password = "A senha deve ter pelo menos 6 caracteres.";
  }
  return errors;
}

export function validateResetForm(email: string): FieldErrors {
  const errors: FieldErrors = {};
  if (!email.trim()) {
    errors.resetEmail = "Informe o e-mail da conta.";
  } else if (!EMAIL_REGEX.test(email.trim())) {
    errors.resetEmail = "O e-mail informado é inválido.";
  }
  return errors;
}

/**
 * Liga a mensagem de erro do cadastro (já amigável, em pt-BR) ao
 * campo correspondente, quando dá para identificar.
 */
export function registerFieldError(
  message: string
): { field: string; message: string } | null {
  const lower = message.toLowerCase();
  if (lower.includes("e-mail") || lower.includes("email")) {
    return { field: "email", message };
  }
  if (lower.includes("senha")) {
    return { field: "password", message };
  }
  if (lower.includes("nome")) {
    return { field: "name", message };
  }
  return null;
}

export interface DeleteAccountFormValues {
  confirmText: string;
  password: string;
}

export const DELETE_ACCOUNT_FORM_ORDER = ["confirmText", "password"];

export function validateDeleteAccountForm(
  values: DeleteAccountFormValues
): FieldErrors {
  const errors: FieldErrors = {};
  if (values.confirmText.trim() !== "EXCLUIR") {
    errors.confirmText = "Digite EXCLUIR para confirmar.";
  }
  if (!values.password) {
    errors.password = "Informe sua senha para confirmar a exclusão.";
  }
  return errors;
}
