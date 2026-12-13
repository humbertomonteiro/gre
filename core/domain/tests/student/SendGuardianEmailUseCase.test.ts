import { SendGuardianEmailUseCase } from "../../use-cases/student/SendGuardianEmailUseCase";
import { Student } from "../../entities";
import { GRADES, StudentRepository } from "../../../types/entities";
import { EmailProvider } from "../../../application/providers/EmailProvider";

function makeStudent(overrides: Record<string, unknown> = {}) {
  const result = Student.create({
    id: "s1",
    userId: "user-1",
    classId: "class-1",
    name: "Ana Clara",
    birthDate: new Date("2015-01-01"),
    grade: GRADES[0],
    schoolName: "Escola",
    guardianName: "Maria Clara",
    phone: "11999999999",
    supportStartDate: new Date("2024-01-01"),
    monthlyPayment: 200,
    paymentDay: 10,
    guardianEmail: "maria@exemplo.com",
    guardianEmailConsent: {
      granted: true,
      at: new Date("2026-01-01T10:00:00Z"),
      source: "cadastro",
    },
    ...overrides,
  });
  if (!result.isSuccess) throw result.error;
  return result.value!;
}

const mockRepo: jest.Mocked<StudentRepository> = {
  save: jest.fn(),
  findById: jest.fn(),
  findByUserId: jest.fn(),
  delete: jest.fn(),
  update: jest.fn(),
};

const mockEmail: jest.Mocked<EmailProvider> = {
  sendEmail: jest.fn(),
};

describe("SendGuardianEmailUseCase", () => {
  beforeEach(() => {
    jest.resetAllMocks();
  });

  it("envia o aviso ao responsável do aluno do dono", async () => {
    mockRepo.findById.mockResolvedValue(makeStudent());
    mockEmail.sendEmail.mockResolvedValue({ success: true, id: "msg-1" });

    const useCase = new SendGuardianEmailUseCase(mockRepo, mockEmail);
    const result = await useCase.execute({
      studentId: "s1",
      ownerId: "user-1",
      subject: "Reunião",
      body: "Reunião na sexta-feira.",
    });

    expect(result.isSuccess).toBe(true);
    expect(result.value).toEqual({ sent: true, messageId: "msg-1" });
    expect(mockEmail.sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "maria@exemplo.com",
        subject: "Reunião",
      })
    );
  });

  it("aluno de outro dono responde 404 e não envia", async () => {
    mockRepo.findById.mockResolvedValue(makeStudent());

    const useCase = new SendGuardianEmailUseCase(mockRepo, mockEmail);
    const result = await useCase.execute({
      studentId: "s1",
      ownerId: "outro-usuario",
      subject: "Reunião",
      body: "Reunião na sexta-feira.",
    });

    expect(result.isSuccess).toBe(false);
    expect(result.error?.statusCode).toBe(404);
    expect(mockEmail.sendEmail).not.toHaveBeenCalled();
  });

  it("sem consentimento responde 422 e não envia", async () => {
    mockRepo.findById.mockResolvedValue(
      makeStudent({ guardianEmailConsent: { granted: false } })
    );

    const useCase = new SendGuardianEmailUseCase(mockRepo, mockEmail);
    const result = await useCase.execute({
      studentId: "s1",
      ownerId: "user-1",
      subject: "Reunião",
      body: "Reunião na sexta-feira.",
    });

    expect(result.isSuccess).toBe(false);
    expect(result.error?.statusCode).toBe(422);
    expect(mockEmail.sendEmail).not.toHaveBeenCalled();
  });

  it("sem e-mail cadastrado responde 422", async () => {
    mockRepo.findById.mockResolvedValue(
      makeStudent({ guardianEmail: null, guardianEmailConsent: null })
    );

    const useCase = new SendGuardianEmailUseCase(mockRepo, mockEmail);
    const result = await useCase.execute({
      studentId: "s1",
      ownerId: "user-1",
      subject: "Reunião",
      body: "Reunião na sexta-feira.",
    });

    expect(result.isSuccess).toBe(false);
    expect(result.error?.statusCode).toBe(422);
  });

  it("assunto ou corpo vazios respondem 400", async () => {
    const useCase = new SendGuardianEmailUseCase(mockRepo, mockEmail);
    const result = await useCase.execute({
      studentId: "s1",
      ownerId: "user-1",
      subject: "  ",
      body: "",
    });

    expect(result.isSuccess).toBe(false);
    expect(result.error?.statusCode).toBe(400);
    expect(mockRepo.findById).not.toHaveBeenCalled();
  });

  it("falha do provedor vira 502", async () => {
    mockRepo.findById.mockResolvedValue(makeStudent());
    mockEmail.sendEmail.mockResolvedValue({
      success: false,
      error: "Resend respondeu 500",
    });

    const useCase = new SendGuardianEmailUseCase(mockRepo, mockEmail);
    const result = await useCase.execute({
      studentId: "s1",
      ownerId: "user-1",
      subject: "Reunião",
      body: "Reunião na sexta-feira.",
    });

    expect(result.isSuccess).toBe(false);
    expect(result.error?.statusCode).toBe(502);
  });
});
