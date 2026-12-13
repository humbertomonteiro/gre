import { SendPaymentRemindersUseCase } from "../../use-cases/monthlyPayment/SendPaymentRemindersUseCase";
import { MonthlyPayment, Student } from "../../entities";
import { GRADES, MonthlyPaymentRepository } from "../../../types/entities";
import { WhatsAppProvider } from "../../../application/providers/WhatsAppProvider";
import {
  WhatsAppChannelResolution,
  WhatsAppChannelResolver,
} from "../../../application/whatsapp/whatsappSettings";
import { DEFAULT_REMINDER_TEMPLATE_NAMES } from "../../../application/whatsapp/paymentReminderTemplates";

function makeStudent(id: string, overrides: Record<string, unknown> = {}) {
  const result = Student.create({
    id,
    userId: "user-1",
    classId: "class-1",
    name: "Aluno Teste",
    birthDate: new Date("2015-01-01"),
    grade: GRADES[0],
    schoolName: "Escola",
    guardianName: "Responsável",
    phone: "(11) 99999-9999",
    guardianWhatsappConsent: {
      granted: true,
      at: "2026-03-01T12:00:00.000Z",
      source: "cadastro",
    },
    supportStartDate: new Date("2024-01-01"),
    monthlyPayment: 200,
    paymentDay: 10,
    ...overrides,
  });
  if (!result.isSuccess) throw result.error;
  return result.value!;
}

function makeOverduePayment(overrides: Record<string, unknown> = {}) {
  const result = MonthlyPayment.create({
    id: "p1",
    studentId: "s1",
    userId: "user-1",
    month: 3,
    year: 2026,
    dueDay: 10,
    expectedValue: 200,
    status: "overdue",
    overdueSince: new Date(2026, 2, 10),
    createdAt: new Date(),
    ...overrides,
  });
  if (!result.isSuccess) throw result.error;
  return result.value!;
}

const mockRepo: jest.Mocked<MonthlyPaymentRepository> = {
  save: jest.fn(),
  update: jest.fn(),
  findByUserAndMonth: jest.fn(),
  findOverdueByUser: jest.fn(),
  findByStudent: jest.fn(),
  delete: jest.fn(),
};

const mockWhatsApp: jest.Mocked<WhatsAppProvider> = {
  sendMessage: jest.fn(),
};

const okResolver: WhatsAppChannelResolver = {
  resolveForOwner: jest.fn(),
};

describe("SendPaymentRemindersUseCase", () => {
  beforeEach(() => {
    jest.resetAllMocks();
    (okResolver.resolveForOwner as jest.Mock).mockImplementation(
      async (): Promise<WhatsAppChannelResolution> => ({
        ok: true,
        channel: {
          provider: mockWhatsApp,
          templateNames: DEFAULT_REMINDER_TEMPLATE_NAMES,
        },
      })
    );
  });

  it("envia o lembrete de atraso e registra o envio", async () => {
    const now = new Date(2026, 2, 15);
    const payment = makeOverduePayment();
    const student = makeStudent("s1");
    mockWhatsApp.sendMessage.mockResolvedValue({ success: true });

    const useCase = new SendPaymentRemindersUseCase(mockRepo, okResolver);
    const result = await useCase.execute([payment], new Map([["s1", student]]), now);

    expect(result.isSuccess).toBe(true);
    expect(result.value?.sent).toBe(1);
    expect(result.value?.skipped).toEqual([]);
    expect(mockWhatsApp.sendMessage).toHaveBeenCalledTimes(1);
    // Telefone normalizado para E.164 (55 + DDD + número) e template de atraso.
    expect(mockWhatsApp.sendMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "5511999999999",
        template: expect.objectContaining({ name: "lembrete_atraso" }),
      })
    );
    expect(mockRepo.update).toHaveBeenCalledWith("p1", {
      reminders: { lastOverdueReminderDate: "2026-03-15" },
    });
  });

  it("não reenvia o lembrete de atraso no mesmo dia (idempotência)", async () => {
    const now = new Date(2026, 2, 15);
    const payment = makeOverduePayment({
      reminders: { lastOverdueReminderDate: "2026-03-15" },
    });
    const student = makeStudent("s1");

    const useCase = new SendPaymentRemindersUseCase(mockRepo, okResolver);
    const result = await useCase.execute([payment], new Map([["s1", student]]), now);

    expect(result.isSuccess).toBe(true);
    expect(result.value?.sent).toBe(0);
    expect(mockWhatsApp.sendMessage).not.toHaveBeenCalled();
    expect(mockRepo.update).not.toHaveBeenCalled();
  });

  it("não envia (e registra o motivo) quando não há aluno correspondente", async () => {
    const now = new Date(2026, 2, 15);
    const payment = makeOverduePayment();

    const useCase = new SendPaymentRemindersUseCase(mockRepo, okResolver);
    const result = await useCase.execute([payment], new Map(), now);

    expect(result.isSuccess).toBe(true);
    expect(result.value?.sent).toBe(0);
    expect(result.value?.skipped).toEqual([
      { paymentId: "p1", studentId: "s1", reason: "aluno-nao-encontrado" },
    ]);
    expect(mockWhatsApp.sendMessage).not.toHaveBeenCalled();
    expect(mockRepo.update).not.toHaveBeenCalled();
  });

  it("não envia sem consentimento do responsável (LGPD) e não marca como enviado", async () => {
    const now = new Date(2026, 2, 15);
    const payment = makeOverduePayment();
    const student = makeStudent("s1", { guardianWhatsappConsent: null });

    const useCase = new SendPaymentRemindersUseCase(mockRepo, okResolver);
    const result = await useCase.execute([payment], new Map([["s1", student]]), now);

    expect(result.isSuccess).toBe(true);
    expect(result.value?.sent).toBe(0);
    expect(result.value?.skipped).toEqual([
      { paymentId: "p1", studentId: "s1", reason: "sem-consentimento" },
    ]);
    expect(mockWhatsApp.sendMessage).not.toHaveBeenCalled();
    expect(mockRepo.update).not.toHaveBeenCalled();
  });

  it("não envia com consentimento revogado (granted: false)", async () => {
    const now = new Date(2026, 2, 15);
    const payment = makeOverduePayment();
    const student = makeStudent("s1", {
      guardianWhatsappConsent: { granted: false },
    });

    const useCase = new SendPaymentRemindersUseCase(mockRepo, okResolver);
    const result = await useCase.execute([payment], new Map([["s1", student]]), now);

    expect(result.value?.sent).toBe(0);
    expect(result.value?.skipped[0].reason).toBe("sem-consentimento");
    expect(mockWhatsApp.sendMessage).not.toHaveBeenCalled();
  });

  it("não envia com telefone inválido e registra o motivo", async () => {
    const now = new Date(2026, 2, 15);
    const payment = makeOverduePayment();
    const student = makeStudent("s1", { phone: "12345678901" });

    const useCase = new SendPaymentRemindersUseCase(mockRepo, okResolver);
    const result = await useCase.execute([payment], new Map([["s1", student]]), now);

    expect(result.value?.sent).toBe(0);
    expect(result.value?.skipped).toEqual([
      { paymentId: "p1", studentId: "s1", reason: "telefone-invalido" },
    ]);
    expect(mockWhatsApp.sendMessage).not.toHaveBeenCalled();
    expect(mockRepo.update).not.toHaveBeenCalled();
  });

  it("não envia quando o canal do dono está desativado", async () => {
    const now = new Date(2026, 2, 15);
    const payment = makeOverduePayment();
    const student = makeStudent("s1");
    const disabledResolver: WhatsAppChannelResolver = {
      resolveForOwner: jest.fn(async () => ({
        ok: false as const,
        reason: "whatsapp-desativado",
      })),
    };

    const useCase = new SendPaymentRemindersUseCase(mockRepo, disabledResolver);
    const result = await useCase.execute([payment], new Map([["s1", student]]), now);

    expect(result.value?.sent).toBe(0);
    expect(result.value?.skipped).toEqual([
      { paymentId: "p1", studentId: "s1", reason: "whatsapp-desativado" },
    ]);
    expect(mockWhatsApp.sendMessage).not.toHaveBeenCalled();
    expect(mockRepo.update).not.toHaveBeenCalled();
  });

  it("resolve o canal pelo dono da mensalidade (userId)", async () => {
    const now = new Date(2026, 2, 15);
    const payment = makeOverduePayment();
    const student = makeStudent("s1");
    mockWhatsApp.sendMessage.mockResolvedValue({ success: true });

    const useCase = new SendPaymentRemindersUseCase(mockRepo, okResolver);
    await useCase.execute([payment], new Map([["s1", student]]), now);

    expect(okResolver.resolveForOwner).toHaveBeenCalledWith("user-1");
  });

  it("falha do provedor não marca como enviado e registra o motivo", async () => {
    const now = new Date(2026, 2, 15);
    const payment = makeOverduePayment();
    const student = makeStudent("s1");
    mockWhatsApp.sendMessage.mockResolvedValue({
      success: false,
      error: "meta-api: template não aprovado (132001)",
    });

    const useCase = new SendPaymentRemindersUseCase(mockRepo, okResolver);
    const result = await useCase.execute([payment], new Map([["s1", student]]), now);

    expect(result.value?.sent).toBe(0);
    expect(result.value?.skipped[0].reason).toContain("falha-provedor");
    expect(mockRepo.update).not.toHaveBeenCalled();
  });
});
