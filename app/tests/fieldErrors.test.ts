import {
  fieldErrorId,
  fieldHintId,
  fieldId,
  registerFieldError,
  studentFieldError,
  validateClassForm,
  validateDeleteAccountForm,
  validateLoginForm,
  validateNoticeForm,
  validatePaymentForm,
  validateRegisterForm,
  validateResetForm,
  validateStudentEditForm,
  validateStudentForm,
  StudentFormValues,
} from "@/app/lib/fieldErrors";
import { StudentError } from "@/core/errors/StudentError";

describe("ids de campo", () => {
  it("segue o padrão field-<nome>", () => {
    expect(fieldId("email")).toBe("field-email");
    expect(fieldErrorId("email")).toBe("field-email-error");
    expect(fieldHintId("email")).toBe("field-email-hint");
  });
});

describe("studentFieldError", () => {
  it("mapeia campos diretos", () => {
    expect(studentFieldError(new StudentError("name", "Nome inválido"))).toEqual({
      field: "name",
      message: "Nome inválido",
    });
    expect(
      studentFieldError(new StudentError("monthlyPayment", "Valor inválido"))
    ).toEqual({ field: "monthlyPayment", message: "Valor inválido" });
  });

  it("mapeia idade para a data de nascimento", () => {
    expect(studentFieldError(new StudentError("age", "Idade inválida"))?.field).toBe(
      "birthDate"
    );
  });

  it("mapeia 'dates' pela mensagem", () => {
    expect(
      studentFieldError(
        new StudentError("dates", "A data de nascimento não pode ser futura")
      )?.field
    ).toBe("birthDate");
    expect(
      studentFieldError(
        new StudentError("dates", "A data de início não pode ser futura")
      )?.field
    ).toBe("supportStartDate");
  });

  it("mapeia consentimentos para os checkboxes do formulário", () => {
    expect(
      studentFieldError(new StudentError("guardianDataConsent", "Sem consentimento"))
        ?.field
    ).toBe("dataConsent");
    expect(
      studentFieldError(
        new StudentError("guardianWhatsappConsent", "Sem autorização")
      )?.field
    ).toBe("whatsappConsent");
    expect(
      studentFieldError(new StudentError("guardianEmailConsent", "Sem autorização"))
        ?.field
    ).toBe("guardianEmailConsent");
  });

  it("mapeia perfil de saúde para dificuldade cognitiva", () => {
    expect(
      studentFieldError(new StudentError("healthProfile", "Dados de saúde"))?.field
    ).toBe("cognitiveDifficulty");
  });

  it("retorna null para erros que não são de campo", () => {
    expect(studentFieldError(new StudentError("userId", "Sem usuário"))).toBeNull();
    expect(studentFieldError(new Error("qualquer"))).toBeNull();
    expect(studentFieldError(null)).toBeNull();
  });
});

const validStudent: StudentFormValues = {
  name: "Maria Silva",
  birthDate: "2015-03-10",
  grade: "Quinto Ano",
  phone: "(85) 99999-0000",
  schoolName: "Escola Municipal",
  guardianName: "Ana Silva",
  guardianEmail: "ana@example.com",
  classId: "turma-1",
  monthlyPayment: "150,00",
  paymentDay: "10",
  supportStartDate: "2026-01-15",
  dataConsent: true,
};

describe("validateStudentForm", () => {
  it("aceita um cadastro válido (com vírgula decimal)", () => {
    expect(validateStudentForm(validStudent)).toEqual({});
  });

  it("aponta todos os campos obrigatórios vazios", () => {
    const errors = validateStudentForm({
      name: "",
      birthDate: "",
      grade: "",
      phone: "",
      schoolName: "",
      guardianName: "",
      guardianEmail: "",
      classId: "",
      monthlyPayment: "",
      paymentDay: "",
      supportStartDate: "",
      dataConsent: false,
    });
    expect(Object.keys(errors).sort()).toEqual(
      [
        "birthDate",
        "classId",
        "dataConsent",
        "grade",
        "guardianName",
        "monthlyPayment",
        "name",
        "paymentDay",
        "phone",
        "schoolName",
        "supportStartDate",
      ].sort()
    );
  });

  it("rejeita data de nascimento futura", () => {
    const errors = validateStudentForm({
      ...validStudent,
      birthDate: "2999-01-01",
    });
    expect(errors.birthDate).toContain("futura");
  });

  it("aceita início futuro (pré-matrícula do próximo ano)", () => {
    const errors = validateStudentForm({
      ...validStudent,
      supportStartDate: "2999-01-05",
    });
    expect(errors.supportStartDate).toBeUndefined();
  });

  it("rejeita telefone curto e e-mail inválido", () => {
    const errors = validateStudentForm({
      ...validStudent,
      phone: "9999",
      guardianEmail: "nao-e-email",
    });
    expect(errors.phone).toContain("10 dígitos");
    expect(errors.guardianEmail).toContain("inválido");
  });

  it("e-mail do responsável é opcional", () => {
    expect(
      validateStudentForm({ ...validStudent, guardianEmail: "" })
    ).toEqual({});
  });

  it("rejeita mensalidade zero e dia fora do intervalo", () => {
    const errors = validateStudentForm({
      ...validStudent,
      monthlyPayment: "0",
      paymentDay: "32",
    });
    expect(errors.monthlyPayment).toBeDefined();
    expect(errors.paymentDay).toContain("1 e 31");
  });

  it("exige o consentimento de tratamento", () => {
    const errors = validateStudentForm({ ...validStudent, dataConsent: false });
    expect(errors.dataConsent).toContain("consentimento");
  });
});

describe("validateStudentEditForm", () => {
  const valid = {
    name: "Maria Silva",
    phone: "(85) 99999-0000",
    guardianName: "Ana Silva",
    guardianEmail: "",
    schoolName: "Escola Municipal",
    grade: "Quinto Ano",
    classId: "turma-1",
    monthlyPayment: "150,00",
    paymentDay: 10,
    supportStartDate: "2026-12-13",
  };

  it("aceita valores válidos e telefone vazio", () => {
    expect(validateStudentEditForm(valid)).toEqual({});
    expect(validateStudentEditForm({ ...valid, phone: "" })).toEqual({});
  });

  it("aceita início futuro na edição e exige a data", () => {
    expect(
      validateStudentEditForm({ ...valid, supportStartDate: "2999-01-05" })
    ).toEqual({});
    const errors = validateStudentEditForm({ ...valid, supportStartDate: "" });
    expect(errors.supportStartDate).toBeDefined();
  });

  it("rejeita mensalidade não positiva e dia inválido", () => {
    const errors = validateStudentEditForm({
      ...valid,
      monthlyPayment: "0",
      paymentDay: 0,
    });
    expect(errors.monthlyPayment).toBeDefined();
    expect(errors.paymentDay).toBeDefined();
  });
});

describe("validateClassForm", () => {
  it("exige nome com 3+ caracteres e horário", () => {
    expect(validateClassForm({ name: "Turma A", time: "Seg 14h" })).toEqual({});
    const errors = validateClassForm({ name: "AB", time: " " });
    expect(errors.name).toContain("3 caracteres");
    expect(errors.time).toBeDefined();
  });
});

describe("validatePaymentForm", () => {
  it("aceita valor com vírgula e data", () => {
    expect(
      validatePaymentForm({ paidValue: "150,50", paidAt: "2026-12-13" })
    ).toEqual({});
  });

  it("rejeita valor zero/negativo e data vazia", () => {
    expect(
      validatePaymentForm({ paidValue: "0", paidAt: "" }).paidValue
    ).toBeDefined();
    expect(
      validatePaymentForm({ paidValue: "-5", paidAt: "" }).paidAt
    ).toBeDefined();
    expect(
      validatePaymentForm({ paidValue: "abc", paidAt: "2026-12-13" }).paidValue
    ).toBeDefined();
  });
});

describe("validateNoticeForm", () => {
  it("exige assunto e mensagem", () => {
    expect(validateNoticeForm({ subject: "Reunião", body: "Olá" })).toEqual({});
    const errors = validateNoticeForm({ subject: " ", body: "" });
    expect(errors.noticeSubject).toBeDefined();
    expect(errors.noticeBody).toBeDefined();
  });
});

describe("validateDeleteAccountForm", () => {
  it("exige EXCLUIR e senha", () => {
    expect(
      validateDeleteAccountForm({ confirmText: "EXCLUIR", password: "segredo" })
    ).toEqual({});
    const errors = validateDeleteAccountForm({
      confirmText: "excluir",
      password: "",
    });
    expect(errors.confirmText).toContain("EXCLUIR");
    expect(errors.password).toBeDefined();
  });
});

describe("validações de autenticação", () => {
  it("login exige e-mail válido e senha", () => {
    expect(
      validateLoginForm({ email: "a@b.com", password: "x" })
    ).toEqual({});
    const errors = validateLoginForm({ email: "invalido", password: "" });
    expect(errors.email).toContain("inválido");
    expect(errors.password).toBeDefined();
  });

  it("cadastro exige nome, e-mail válido e senha com 6+", () => {
    expect(
      validateRegisterForm({ name: "Ana", email: "a@b.com", password: "123456" })
    ).toEqual({});
    const errors = validateRegisterForm({
      name: "A",
      email: "",
      password: "123",
    });
    expect(errors.name).toBeDefined();
    expect(errors.email).toBeDefined();
    expect(errors.password).toContain("6 caracteres");
  });

  it("recuperação exige e-mail válido", () => {
    expect(validateResetForm("a@b.com")).toEqual({});
    expect(validateResetForm("").resetEmail).toBeDefined();
    expect(validateResetForm("x").resetEmail).toContain("inválido");
  });

  it("registerFieldError liga a mensagem ao campo", () => {
    expect(registerFieldError("Este e-mail já está cadastrado.")?.field).toBe(
      "email"
    );
    expect(
      registerFieldError("A senha é muito fraca. Use pelo menos 6 caracteres.")
        ?.field
    ).toBe("password");
    expect(registerFieldError("O nome é obrigatório.")?.field).toBe("name");
    expect(registerFieldError("Erro inesperado.")).toBeNull();
  });
});
