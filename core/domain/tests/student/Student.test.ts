import { Student } from "../../entities/Student";
import { StudentProps } from "../../../types/entities";
import { AppError, StudentError } from "../../../errors";

describe("Student Entity", () => {
  const validStudentProps: StudentProps = {
    id: "1",
    userId: "user-123",
    name: "João Silva",
    birthDate: "2010-05-10",
    classId: "class-1",
    grade: "Sétimo Ano",
    schoolName: "Escola Modelo",
    guardianName: "Maria Silva",
    phone: "(11) 98765-4321",
    address: "Rua Exemplo, 123 - São Paulo",
    cognitiveDifficulty: "Nenhuma",
    reportHistory: [],
    healthProfile: { allergies: [], medications: [] },
    supportStartDate: "2020-01-01",
    monthlyPaymentCents: 50000,
    paymentDay: 10,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  it("deve criar um estudante válido com sucesso", () => {
    const result = Student.create(validStudentProps);

    expect(result.isSuccess).toBe(true);
    expect(result.value).toBeInstanceOf(Student);
    expect(result.value?.name).toBe("João Silva");
  });

  it("deve retornar erro se o nome for muito curto", () => {
    const props = { ...validStudentProps, name: "J" };
    const result = Student.create(props);

    expect(result.isSuccess).toBe(false);
    expect(result.error).toBeInstanceOf(StudentError);
    expect(result.error?.message).toContain("pelo menos 2 caracteres");
    expect((result.error as StudentError).field).toBe("name");
  });

  it("deve retornar erro se a mensalidade for menor ou igual a zero", () => {
    const props = { ...validStudentProps, monthlyPaymentCents: 0 };
    const result = Student.create(props);

    expect(result.isSuccess).toBe(false);
    expect(result.error).toBeInstanceOf(AppError);
    expect(result.error?.message).toContain("maior que zero");
  });

  describe("pré-matrícula (início futuro)", () => {
    it("aceita início de atendimento futuro (aluno do próximo ano)", () => {
      const result = Student.create({
        ...validStudentProps,
        supportStartDate: "2027-01-05",
        contractStartDate: "2027-01-05",
        contractDurationMonths: 7,
      });

      expect(result.isSuccess).toBe(true);
      const student = result.value!;
      expect(student.isPreEnrollment("2026-12-13")).toBe(true);
      expect(student.isPreEnrollment("2027-01-05")).toBe(false);
      expect(student.hasStartedByMonth(12, 2026)).toBe(false);
      expect(student.hasStartedByMonth(1, 2027)).toBe(true);
      expect(student.dueDateInMonth(12, 2026)).toBeNull();
      expect(student.dueDateInMonth(1, 2027)).toBe("2027-01-10");
    });

    it("continua rejeitando nascimento futuro", () => {
      const result = Student.create({
        ...validStudentProps,
        birthDate: "2999-01-01",
      });

      expect(result.isSuccess).toBe(false);
      expect(result.error?.message).toContain("nascimento não pode ser futura");
    });

    it("contrato futuro não pede atenção de vencimento antes de começar", () => {
      const student = Student.create({
        ...validStudentProps,
        supportStartDate: "2027-01-05",
        contractStartDate: "2027-01-05",
        contractDurationMonths: 1,
      }).value!;

      const before = student.contractInfo("2026-12-13");
      expect(before.notStarted).toBe(true);
      expect(before.needsAttention).toBe(false);
      expect(before.status).toBe("vigente");
      expect(before.endDate).toBe("2027-02-04");

      const atStart = student.contractInfo("2027-01-05");
      expect(atStart.notStarted).toBe(false);
    });
  });

  it("deve atualizar um estudante válido", () => {
    const student = Student.create(validStudentProps).value!;
    const updated = student.update({ name: "João Atualizado" });

    expect(updated.isSuccess).toBe(true);
    expect(updated.value?.name).toBe("João Atualizado");
  });

  it("deve retornar erro ao atualizar com nome inválido", () => {
    const student = Student.create(validStudentProps).value!;
    const updated = student.update({ name: "" });

    expect(updated.isSuccess).toBe(false);
    expect(updated.error).toBeInstanceOf(StudentError);
    expect(updated.error?.message).toContain(
      "O nome do estudante é obrigatório."
    );
  });

  it("deve retornar erro se o userId estiver ausente", () => {
    const props = { ...validStudentProps, userId: "" };
    const result = Student.create(props);

    expect(result.isSuccess).toBe(false);
    expect(result.error).toBeInstanceOf(StudentError);
    expect((result.error as StudentError).field).toBe("userId");
  });

  describe("e-mail do responsável", () => {
    it("aceita e-mail válido e normaliza (trim + minúsculas)", () => {
      const result = Student.create({
        ...validStudentProps,
        guardianEmail: "  Maria.Silva@Exemplo.COM ",
      });

      expect(result.isSuccess).toBe(true);
      expect(result.value?.guardianEmail).toBe("maria.silva@exemplo.com");
    });

    it("aluno sem e-mail continua válido (campo opcional)", () => {
      const result = Student.create(validStudentProps);

      expect(result.isSuccess).toBe(true);
      expect(result.value?.guardianEmail).toBeNull();
      expect(result.value?.canReceiveGuardianEmail()).toBe(false);
    });

    it("rejeita e-mail com formato inválido", () => {
      const result = Student.create({
        ...validStudentProps,
        guardianEmail: "maria@sem-dominio",
      });

      expect(result.isSuccess).toBe(false);
      expect((result.error as StudentError).field).toBe("guardianEmail");
    });

    it("só pode receber e-mail com endereço válido E consentimento", () => {
      const comConsentimento = Student.create({
        ...validStudentProps,
        guardianEmail: "maria@exemplo.com",
        guardianEmailConsent: {
          granted: true,
          at: new Date("2026-12-13T10:00:00Z"),
          source: "cadastro",
        },
      }).value!;
      expect(comConsentimento.canReceiveGuardianEmail()).toBe(true);

      const semConsentimento = Student.create({
        ...validStudentProps,
        guardianEmail: "maria@exemplo.com",
      }).value!;
      expect(semConsentimento.canReceiveGuardianEmail()).toBe(false);

      const revogado = Student.create({
        ...validStudentProps,
        guardianEmail: "maria@exemplo.com",
        guardianEmailConsent: { granted: false },
      }).value!;
      expect(revogado.canReceiveGuardianEmail()).toBe(false);
    });
  });

  describe("consentimento de tratamento (LGPD)", () => {
    const consentimentoAtual = {
      granted: true,
      at: "2026-12-13T10:00:00.000Z",
      source: "cadastro",
      policyVersion: "2026-12-13",
    };

    it("sem consentimento registrado, o estado é pendente", () => {
      const student = Student.create(validStudentProps).value!;
      expect(student.dataConsentStatus()).toBe("pending");
      expect(student.isDataConsentPending()).toBe(true);
    });

    it("com consentimento na versão atual, o estado é concedido", () => {
      const student = Student.create({
        ...validStudentProps,
        guardianDataConsent: consentimentoAtual,
      }).value!;
      expect(student.dataConsentStatus()).toBe("granted");
      expect(student.isDataConsentPending()).toBe(false);
    });

    it("consentimento de versão antiga da política é pendente de reconsentimento", () => {
      const student = Student.create({
        ...validStudentProps,
        guardianDataConsent: {
          ...consentimentoAtual,
          policyVersion: "2026-01-01",
        },
      }).value!;
      expect(student.dataConsentStatus()).toBe("outdated");
      expect(student.isDataConsentPending()).toBe(true);
    });

    it("consentimento revogado não conta como pendente de coleta", () => {
      const student = Student.create({
        ...validStudentProps,
        guardianDataConsent: { granted: false },
      }).value!;
      expect(student.dataConsentStatus()).toBe("revoked");
      expect(student.isDataConsentPending()).toBe(false);
    });

    it("rejeita consentimento com data inválida", () => {
      const result = Student.create({
        ...validStudentProps,
        guardianDataConsent: { granted: true, at: "não-é-data" },
      });
      expect(result.isSuccess).toBe(false);
      expect((result.error as StudentError).field).toBe(
        "guardianDataConsent"
      );
    });

    it("revogar o consentimento apaga os dados de saúde e mantém o cadastro", () => {
      const student = Student.create({
        ...validStudentProps,
        guardianDataConsent: consentimentoAtual,
        healthProfile: { allergies: ["Amendoim"], medications: ["Vitamina D"] },
        cognitiveDifficulty: "Dificuldade de leitura",
        schoolDifficulty: ["Matemática"],
      }).value!;

      const revoked = student.revokeDataConsent("edicao");
      expect(revoked.isSuccess).toBe(true);
      const dto = revoked.value!.toDTO();
      expect(dto.healthProfile).toBeNull();
      expect(dto.cognitiveDifficulty).toBeNull();
      expect(dto.schoolDifficulty).toBeNull();
      expect(dto.guardianDataConsent?.granted).toBe(false);
      expect(dto.name).toBe(validStudentProps.name);
      expect(dto.monthlyPaymentCents).toBe(validStudentProps.monthlyPaymentCents);
    });

    it("não permite gravar dados de saúde sem consentimento", () => {
      const student = Student.create({
        ...validStudentProps,
        cognitiveDifficulty: null,
        healthProfile: null,
      }).value!;

      const result = student.update({
        healthProfile: { allergies: ["Lactose"], medications: [] },
      });
      expect(result.isSuccess).toBe(false);
      expect((result.error as StudentError).field).toBe(
        "guardianDataConsent"
      );
    });

    it("permite gravar dados de saúde com consentimento", () => {
      const student = Student.create({
        ...validStudentProps,
        guardianDataConsent: consentimentoAtual,
        cognitiveDifficulty: null,
        healthProfile: null,
      }).value!;

      const result = student.update({
        healthProfile: { allergies: ["Lactose"], medications: [] },
      });
      expect(result.isSuccess).toBe(true);
      expect(result.value?.healthProfile?.allergies).toEqual(["Lactose"]);
    });

    it("edição sem tocar na saúde não é bloqueada para aluno antigo sem consentimento", () => {
      const student = Student.create(validStudentProps).value!;
      const result = student.update({ phone: "(11) 91111-2222" });
      expect(result.isSuccess).toBe(true);
    });
  });
});
