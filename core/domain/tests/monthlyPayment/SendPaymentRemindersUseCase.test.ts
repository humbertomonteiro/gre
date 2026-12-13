import { SendPaymentRemindersUseCase } from "../../use-cases/monthlyPayment/SendPaymentRemindersUseCase";
import { MonthlyPayment, Student } from "../../entities";
import { GRADES, MonthlyPaymentRepository } from "../../../types/entities";
import { WhatsAppProvider } from "../../../application/providers/WhatsAppProvider";
import { EmailProvider } from "../../../application/providers/EmailProvider";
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
    birthDate: "2015-01-01",
    grade: GRADES[0],
    schoolName: "Escola",
    guardianName: "Responsável",
    phone: "(11) 99999-9999",
    guardianWhatsappConsent: {
      granted: true,
      at: "2026-03-01T12:00:00.000Z",
      source: "cadastro",
    },
    supportStartDate: "2024-01-01",
    monthlyPaymentCents: 20000,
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
    dueDate: "2026-03-10",
    expectedValueCents: 20000,
    status: "overdue",
    overdueSinceDate: "2026-03-10",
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
  findAllByUser: jest.fn(),
  delete: jest.fn(),
};

const mockWhatsApp: jest.Mocked<WhatsAppProvider> = {
  sendMessage: jest.fn(),
};

const mockEmail: jest.Mocked<EmailProvider> = {
  sendEmail: jest.fn(),
};

const WITH_EMAIL_CONSENT = {
  guardianEmail: "responsavel@exemplo.com",
  guardianEmailConsent: {
    granted: true,
    at: new Date("2026-01-01T10:00:00Z"),
    source: "cadastro",
  },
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

  it("não envia lembrete de mensalidade anterior ao início do aluno", async () => {
    const now = new Date(Date.UTC(2026, 11, 20, 12));
    const retroativo = makeOverduePayment({
      month: 11,
      year: 2026,
      dueDate: "2026-11-10",
      overdueSinceDate: "2026-11-10",
    });
    const student = makeStudent("s1", { supportStartDate: "2026-12-13" });

    const useCase = new SendPaymentRemindersUseCase(mockRepo, okResolver);
    const result = await useCase.execute(
      [retroativo],
      new Map([["s1", student]]),
      now
    );

    expect(result.isSuccess).toBe(true);
    expect(result.value?.sent).toBe(0);
    expect(result.value?.skipped).toEqual([
      expect.objectContaining({ channel: "whatsapp", reason: "antes-do-inicio" }),
    ]);
    expect(mockWhatsApp.sendMessage).not.toHaveBeenCalled();
    expect(mockRepo.update).not.toHaveBeenCalled();
  });

  it("lembrete de atraso usa a multa configurada pelo dono (percentual)", async () => {
    const now = new Date(Date.UTC(2026, 2, 15, 12)); // 5 dias de atraso, 1 mês
    const payment = makeOverduePayment({ expectedValueCents: 12000 });
    const student = makeStudent("s1", { monthlyPaymentCents: 12000 });
    mockWhatsApp.sendMessage.mockResolvedValue({ success: true });

    const percentReader = {
      findLateFeeConfig: jest.fn(async () => ({
        mode: "percent" as const,
        percentBps: 200,
        fixedCents: 2000,
      })),
    };
    const useCase = new SendPaymentRemindersUseCase(
      mockRepo,
      okResolver,
      undefined,
      percentReader
    );
    const result = await useCase.execute([payment], new Map([["s1", student]]), now);

    expect(result.isSuccess).toBe(true);
    expect(result.value?.sent).toBe(1);
    expect(percentReader.findLateFeeConfig).toHaveBeenCalledWith("user-1");
    const message = mockWhatsApp.sendMessage.mock.calls[0][0];
    // 2% de R$ 120,00 = R$ 2,40 → valor atual R$ 122,40
    // (o formatador usa espaço não-quebrável após "R$").
    expect(message.template?.parameters.join(" ")).toContain("122,40");
    expect(message.body).toContain("122,40");
  });

  it("envia o lembrete de atraso e registra o envio", async () => {
    const now = new Date(Date.UTC(2026, 2, 15, 12));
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
    const now = new Date(Date.UTC(2026, 2, 15, 12));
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
    const now = new Date(Date.UTC(2026, 2, 15, 12));
    const payment = makeOverduePayment();

    const useCase = new SendPaymentRemindersUseCase(mockRepo, okResolver);
    const result = await useCase.execute([payment], new Map(), now);

    expect(result.isSuccess).toBe(true);
    expect(result.value?.sent).toBe(0);
    expect(result.value?.skipped).toEqual([
      {
        paymentId: "p1",
        studentId: "s1",
        channel: "whatsapp",
        reason: "aluno-nao-encontrado",
      },
    ]);
    expect(mockWhatsApp.sendMessage).not.toHaveBeenCalled();
    expect(mockRepo.update).not.toHaveBeenCalled();
  });

  it("não envia sem consentimento do responsável (LGPD) e não marca como enviado", async () => {
    const now = new Date(Date.UTC(2026, 2, 15, 12));
    const payment = makeOverduePayment();
    const student = makeStudent("s1", { guardianWhatsappConsent: null });

    const useCase = new SendPaymentRemindersUseCase(mockRepo, okResolver);
    const result = await useCase.execute([payment], new Map([["s1", student]]), now);

    expect(result.isSuccess).toBe(true);
    expect(result.value?.sent).toBe(0);
    expect(result.value?.skipped).toEqual([
      {
        paymentId: "p1",
        studentId: "s1",
        channel: "whatsapp",
        reason: "sem-consentimento",
      },
    ]);
    expect(mockWhatsApp.sendMessage).not.toHaveBeenCalled();
    expect(mockRepo.update).not.toHaveBeenCalled();
  });

  it("não envia com consentimento revogado (granted: false)", async () => {
    const now = new Date(Date.UTC(2026, 2, 15, 12));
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
    const now = new Date(Date.UTC(2026, 2, 15, 12));
    const payment = makeOverduePayment();
    const student = makeStudent("s1", { phone: "12345678901" });

    const useCase = new SendPaymentRemindersUseCase(mockRepo, okResolver);
    const result = await useCase.execute([payment], new Map([["s1", student]]), now);

    expect(result.value?.sent).toBe(0);
    expect(result.value?.skipped).toEqual([
      {
        paymentId: "p1",
        studentId: "s1",
        channel: "whatsapp",
        reason: "telefone-invalido",
      },
    ]);
    expect(mockWhatsApp.sendMessage).not.toHaveBeenCalled();
    expect(mockRepo.update).not.toHaveBeenCalled();
  });

  it("não envia quando o canal do dono está desativado", async () => {
    const now = new Date(Date.UTC(2026, 2, 15, 12));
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
      {
        paymentId: "p1",
        studentId: "s1",
        channel: "whatsapp",
        reason: "whatsapp-desativado",
      },
    ]);
    expect(mockWhatsApp.sendMessage).not.toHaveBeenCalled();
    expect(mockRepo.update).not.toHaveBeenCalled();
  });

  it("resolve o canal pelo dono da mensalidade (userId)", async () => {
    const now = new Date(Date.UTC(2026, 2, 15, 12));
    const payment = makeOverduePayment();
    const student = makeStudent("s1");
    mockWhatsApp.sendMessage.mockResolvedValue({ success: true });

    const useCase = new SendPaymentRemindersUseCase(mockRepo, okResolver);
    await useCase.execute([payment], new Map([["s1", student]]), now);

    expect(okResolver.resolveForOwner).toHaveBeenCalledWith("user-1");
  });

  it("falha do provedor não marca como enviado e registra o motivo", async () => {
    const now = new Date(Date.UTC(2026, 2, 15, 12));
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

  describe("canal e-mail", () => {
    it("envia por e-mail com consentimento e registra por canal", async () => {
      const now = new Date(Date.UTC(2026, 2, 15, 12));
      const payment = makeOverduePayment();
      const student = makeStudent("s1", WITH_EMAIL_CONSENT);
      mockWhatsApp.sendMessage.mockResolvedValue({ success: true });
      mockEmail.sendEmail.mockResolvedValue({ success: true, id: "msg-1" });

      const useCase = new SendPaymentRemindersUseCase(
        mockRepo,
        okResolver,
        mockEmail
      );
      const result = await useCase.execute(
        [payment],
        new Map([["s1", student]]),
        now
      );

      expect(result.isSuccess).toBe(true);
      expect(result.value?.sent).toBe(1);
      expect(result.value?.emailSent).toBe(1);
      expect(mockEmail.sendEmail).toHaveBeenCalledWith(
        expect.objectContaining({
          to: "responsavel@exemplo.com",
          subject: expect.stringContaining("em atraso"),
        })
      );
      expect(mockRepo.update).toHaveBeenCalledWith("p1", {
        reminders: {
          lastOverdueReminderDate: "2026-03-15",
          email: { lastOverdueReminderDate: "2026-03-15" },
        },
      });
    });

    it("sem consentimento: não envia e-mail, registra o motivo e não marca envio", async () => {
      const now = new Date(Date.UTC(2026, 2, 15, 12));
      const payment = makeOverduePayment();
      const student = makeStudent("s1", {
        guardianEmail: "responsavel@exemplo.com",
      });
      mockWhatsApp.sendMessage.mockResolvedValue({ success: true });

      const useCase = new SendPaymentRemindersUseCase(
        mockRepo,
        okResolver,
        mockEmail
      );
      const result = await useCase.execute(
        [payment],
        new Map([["s1", student]]),
        now
      );

      expect(result.value?.emailSent).toBe(0);
      expect(mockEmail.sendEmail).not.toHaveBeenCalled();
      expect(result.value?.skipped).toContainEqual({
        paymentId: "p1",
        studentId: "s1",
        channel: "email",
        reason: "sem-consentimento-email",
      });
      // WhatsApp continua e só ele é marcado.
      expect(mockRepo.update).toHaveBeenCalledWith("p1", {
        reminders: { lastOverdueReminderDate: "2026-03-15" },
      });
    });

    it("sem e-mail cadastrado: registra o motivo e não envia", async () => {
      const now = new Date(Date.UTC(2026, 2, 15, 12));
      const payment = makeOverduePayment();
      const student = makeStudent("s1");
      mockWhatsApp.sendMessage.mockResolvedValue({ success: true });

      const useCase = new SendPaymentRemindersUseCase(
        mockRepo,
        okResolver,
        mockEmail
      );
      const result = await useCase.execute(
        [payment],
        new Map([["s1", student]]),
        now
      );

      expect(mockEmail.sendEmail).not.toHaveBeenCalled();
      expect(result.value?.skipped).toContainEqual({
        paymentId: "p1",
        studentId: "s1",
        channel: "email",
        reason: "sem-email-responsavel",
      });
    });

    it("sem consentimento de WhatsApp não impede o e-mail", async () => {
      const now = new Date(Date.UTC(2026, 2, 15, 12));
      const payment = makeOverduePayment();
      const student = makeStudent("s1", {
        ...WITH_EMAIL_CONSENT,
        guardianWhatsappConsent: null,
      });
      mockEmail.sendEmail.mockResolvedValue({ success: true });

      const useCase = new SendPaymentRemindersUseCase(
        mockRepo,
        okResolver,
        mockEmail
      );
      const result = await useCase.execute(
        [payment],
        new Map([["s1", student]]),
        now
      );

      expect(result.value?.sent).toBe(0);
      expect(result.value?.emailSent).toBe(1);
      expect(mockWhatsApp.sendMessage).not.toHaveBeenCalled();
      expect(result.value?.skipped).toContainEqual({
        paymentId: "p1",
        studentId: "s1",
        channel: "whatsapp",
        reason: "sem-consentimento",
      });
      // Só o e-mail é marcado como enviado.
      expect(mockRepo.update).toHaveBeenCalledWith("p1", {
        reminders: { email: { lastOverdueReminderDate: "2026-03-15" } },
      });
    });

    it("sem nenhum consentimento: nenhum canal envia e os dois motivos são registrados", async () => {
      const now = new Date(Date.UTC(2026, 2, 15, 12));
      const payment = makeOverduePayment();
      const student = makeStudent("s1", {
        guardianWhatsappConsent: null,
        guardianEmail: "responsavel@exemplo.com",
      });

      const useCase = new SendPaymentRemindersUseCase(
        mockRepo,
        okResolver,
        mockEmail
      );
      const result = await useCase.execute(
        [payment],
        new Map([["s1", student]]),
        now
      );

      expect(result.value?.sent).toBe(0);
      expect(result.value?.emailSent).toBe(0);
      expect(mockWhatsApp.sendMessage).not.toHaveBeenCalled();
      expect(mockEmail.sendEmail).not.toHaveBeenCalled();
      expect(result.value?.skipped).toEqual([
        {
          paymentId: "p1",
          studentId: "s1",
          channel: "whatsapp",
          reason: "sem-consentimento",
        },
        {
          paymentId: "p1",
          studentId: "s1",
          channel: "email",
          reason: "sem-consentimento-email",
        },
      ]);
      expect(mockRepo.update).not.toHaveBeenCalled();
    });

    it("aluno não encontrado registra o motivo nos dois canais", async () => {
      const now = new Date(Date.UTC(2026, 2, 15, 12));
      const payment = makeOverduePayment();

      const useCase = new SendPaymentRemindersUseCase(
        mockRepo,
        okResolver,
        mockEmail
      );
      const result = await useCase.execute([payment], new Map(), now);

      expect(result.value?.skipped).toEqual([
        {
          paymentId: "p1",
          studentId: "s1",
          channel: "whatsapp",
          reason: "aluno-nao-encontrado",
        },
        {
          paymentId: "p1",
          studentId: "s1",
          channel: "email",
          reason: "aluno-nao-encontrado",
        },
      ]);
      expect(mockRepo.update).not.toHaveBeenCalled();
    });

    it("falha no WhatsApp não impede o e-mail (e vice-versa)", async () => {
      const now = new Date(Date.UTC(2026, 2, 15, 12));
      const payment = makeOverduePayment();
      const student = makeStudent("s1", WITH_EMAIL_CONSENT);
      mockWhatsApp.sendMessage.mockResolvedValue({
        success: false,
        error: "provedor fora do ar",
      });
      mockEmail.sendEmail.mockResolvedValue({ success: true });

      const useCase = new SendPaymentRemindersUseCase(
        mockRepo,
        okResolver,
        mockEmail
      );
      const result = await useCase.execute(
        [payment],
        new Map([["s1", student]]),
        now
      );

      expect(result.value?.sent).toBe(0);
      expect(result.value?.emailSent).toBe(1);
      // Só o e-mail é marcado como enviado; o WhatsApp pode tentar de novo.
      expect(mockRepo.update).toHaveBeenCalledWith("p1", {
        reminders: { email: { lastOverdueReminderDate: "2026-03-15" } },
      });
    });

    it("falha no e-mail não marca o canal e não afeta o WhatsApp", async () => {
      const now = new Date(Date.UTC(2026, 2, 15, 12));
      const payment = makeOverduePayment();
      const student = makeStudent("s1", WITH_EMAIL_CONSENT);
      mockWhatsApp.sendMessage.mockResolvedValue({ success: true });
      mockEmail.sendEmail.mockResolvedValue({
        success: false,
        error: "Resend respondeu 422",
      });

      const useCase = new SendPaymentRemindersUseCase(
        mockRepo,
        okResolver,
        mockEmail
      );
      const result = await useCase.execute(
        [payment],
        new Map([["s1", student]]),
        now
      );

      expect(result.value?.sent).toBe(1);
      expect(result.value?.emailSent).toBe(0);
      expect(mockRepo.update).toHaveBeenCalledWith("p1", {
        reminders: { lastOverdueReminderDate: "2026-03-15" },
      });
    });

    it("não reenvia e-mail no mesmo dia, mas o WhatsApp pendente ainda sai", async () => {
      const now = new Date(Date.UTC(2026, 2, 15, 12));
      const payment = makeOverduePayment({
        reminders: { email: { lastOverdueReminderDate: "2026-03-15" } },
      });
      const student = makeStudent("s1", WITH_EMAIL_CONSENT);
      mockWhatsApp.sendMessage.mockResolvedValue({ success: true });

      const useCase = new SendPaymentRemindersUseCase(
        mockRepo,
        okResolver,
        mockEmail
      );
      const result = await useCase.execute(
        [payment],
        new Map([["s1", student]]),
        now
      );

      expect(mockEmail.sendEmail).not.toHaveBeenCalled();
      expect(result.value?.sent).toBe(1);
      expect(mockRepo.update).toHaveBeenCalledWith("p1", {
        reminders: {
          lastOverdueReminderDate: "2026-03-15",
          email: { lastOverdueReminderDate: "2026-03-15" },
        },
      });
    });
  });
});
