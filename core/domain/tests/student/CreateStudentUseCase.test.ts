import { CreateStudentUseCase } from "../../use-cases/student/CreateStudentUseCase";
import { Student } from "../../entities";
import { StudentError, AppError } from "../../../errors";
import { Grade, GRADES, StudentProps, StudentRepository } from "../../../types/entities";

// Mock do repositório
const mockStudentRepository: jest.Mocked<StudentRepository> = {
  save: jest.fn(),
  findById: jest.fn(),
  findByUserId: jest.fn(),
  delete: jest.fn(),
  update: jest.fn(),
};

describe("CreateStudentUseCase", () => {
  let useCase: CreateStudentUseCase;

  const validStudentData: StudentProps = {
    id: "1",
    userId: "user-123",
    name: "João da Silva",
    birthDate: new Date("2015-06-10"),
    classId: "class-1",
    grade: GRADES[2], // "Primeiro Ano"
    schoolName: "Escola Alegria",
    guardianName: "Maria Silva",
    phone: "(11) 99999-9999",
    monthlyPayment: 800,
    paymentDay: 10,
    supportStartDate: new Date("2024-01-01"),
    guardianDataConsent: {
      granted: true,
      at: "2026-12-13T10:00:00.000Z",
      source: "cadastro",
      policyVersion: "2026-12-13",
    },
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  beforeEach(() => {
    jest.resetAllMocks();
    useCase = new CreateStudentUseCase(mockStudentRepository);
  });

  it("deve criar um estudante com sucesso", async () => {
    const result = await useCase.execute(validStudentData);

    expect(result.isSuccess).toBe(true);
    expect(result.value).toBeInstanceOf(Student);
    expect(result.value?.name).toBe(validStudentData.name);
    expect(mockStudentRepository.save).toHaveBeenCalledTimes(1);
    expect(mockStudentRepository.save).toHaveBeenCalledWith(result.value);
  });

  it("deve retornar erro se o nome for inválido", async () => {
    const invalidData = { ...validStudentData, name: "A" };

    const result = await useCase.execute(invalidData);

    expect(result.isSuccess).toBe(false);
    expect(result.error).toBeInstanceOf(StudentError);
    expect((result.error as StudentError).field).toBe("name");
    expect(mockStudentRepository.save).not.toHaveBeenCalled();
  });

  it("deve retornar erro se o grade for inválido", async () => {
    const invalidData = {
      ...validStudentData,
      grade: "Oitavo Ano" as unknown as Grade,
    };

    const result = await useCase.execute(invalidData);

    expect(result.isSuccess).toBe(false);
    expect(result.error).toBeInstanceOf(StudentError);
    expect((result.error as StudentError).field).toBe("grade");
    expect(mockStudentRepository.save).not.toHaveBeenCalled();
  });

  it("deve retornar erro se a data de nascimento for futura", async () => {
    const futureDate = new Date();
    futureDate.setFullYear(futureDate.getFullYear() + 2);

    const invalidData = { ...validStudentData, birthDate: futureDate };

    const result = await useCase.execute(invalidData);

    expect(result.isSuccess).toBe(false);
    expect(result.error).toBeInstanceOf(StudentError);
    expect((result.error as StudentError).field).toBe("dates");
    expect(mockStudentRepository.save).not.toHaveBeenCalled();
  });

  it("deve retornar erro se o repositório lançar exceção", async () => {
    mockStudentRepository.save.mockImplementationOnce(() => {
      throw new Error("Erro no banco");
    });

    const result = await useCase.execute(validStudentData);

    expect(result.isSuccess).toBe(false);
    expect(result.error).toBeInstanceOf(AppError);
    expect(result.error?.message).toContain("Erro no banco");
  });

  describe("consentimento de tratamento (LGPD)", () => {
    it("não cadastra aluno sem consentimento do responsável", async () => {
      const semConsentimento = { ...validStudentData };
      delete semConsentimento.guardianDataConsent;

      const result = await useCase.execute(semConsentimento);

      expect(result.isSuccess).toBe(false);
      expect(result.error).toBeInstanceOf(StudentError);
      expect((result.error as StudentError).field).toBe(
        "guardianDataConsent"
      );
      expect(mockStudentRepository.save).not.toHaveBeenCalled();
    });

    it("não cadastra com consentimento revogado", async () => {
      const result = await useCase.execute({
        ...validStudentData,
        guardianDataConsent: { granted: false },
      });

      expect(result.isSuccess).toBe(false);
      expect(mockStudentRepository.save).not.toHaveBeenCalled();
    });

    it("não cadastra com consentimento de versão antiga da política", async () => {
      const result = await useCase.execute({
        ...validStudentData,
        guardianDataConsent: {
          granted: true,
          at: "2026-01-01T10:00:00.000Z",
          source: "cadastro",
          policyVersion: "2026-01-01",
        },
      });

      expect(result.isSuccess).toBe(false);
      expect((result.error as StudentError).field).toBe(
        "guardianDataConsent"
      );
      expect(mockStudentRepository.save).not.toHaveBeenCalled();
    });
  });
});
