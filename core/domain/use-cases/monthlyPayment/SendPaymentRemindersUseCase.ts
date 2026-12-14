import { MonthlyPayment, Student } from "../../entities";
import { Result, AppError } from "../../../errors";
import {
  MonthlyPaymentRepository,
  PaymentReminderLog,
  ReminderChannel,
  ReminderChannelLog,
  ReminderType,
} from "../../../types/entities";
import { WhatsAppChannelResolver } from "../../../application/whatsapp/whatsappSettings";
import { buildReminderMessage } from "../../../application/whatsapp/paymentReminderTemplates";
import { normalizeBrazilianPhone } from "../../../application/whatsapp/normalizePhone";
import { EmailProvider } from "../../../application/providers/EmailProvider";
import {
  buildDueTodayReminderEmail,
  buildOverdueReminderEmail,
  buildUpcomingReminderEmail,
} from "../../../application/email/paymentReminderEmailTemplates";
import { todayCivil } from "../../../application/dates/civilDate";
import {
  DEFAULT_LATE_FEE_CONFIG,
  LateFeeConfig,
  LateFeeConfigReader,
} from "../../../application/finance/financeSettings";
import {
  PricingSettings,
  PricingSettingsReader,
} from "../../../application/pricing/pricing";

/**
 * Lembrete não enviado, com o motivo (nunca marcado como enviado).
 * `channel` identifica o canal que pulou o envio e `reason` é um
 * código estável (ex.: "sem-consentimento", "telefone-invalido"),
 * para o cron agregar os motivos por canal.
 */
export interface ReminderSkip {
  paymentId: string;
  studentId: string;
  channel: ReminderChannel;
  reason: string;
}

export interface SendPaymentRemindersResult {
  /** Lembretes enviados por WhatsApp. */
  sent: number;
  /** Lembretes enviados por e-mail. */
  emailSent: number;
  /** Lembretes devidos mas não enviados, com o motivo por canal. */
  skipped: ReminderSkip[];
}

/** Nome anterior do resultado (branch de e-mail), mantido como alias. */
export type SendRemindersResult = SendPaymentRemindersResult;

/**
 * Envia os lembretes de mensalidade por WhatsApp e e-mail, com os
 * canais independentes: o envio (ou a falha) em um não afeta o
 * outro, e cada canal tem seu próprio registro em `reminders`
 * (raiz = WhatsApp, `reminders.email` = e-mail).
 *
 * - WhatsApp: exige consentimento do responsável (LGPD) e telefone
 *   válido (normalizado para E.164); o provedor e os templates vêm
 *   do resolvedor de canal por dono (`whatsappSettings`).
 * - E-mail: exige e-mail válido e consentimento de e-mail; o
 *   provedor é o 3º parâmetro opcional — sem ele, o canal e-mail
 *   fica desligado e nenhum motivo de e-mail é registrado.
 */
export class SendPaymentRemindersUseCase {
  constructor(
    private readonly repo: MonthlyPaymentRepository,
    private readonly channelResolver: WhatsAppChannelResolver,
    private readonly emailProvider?: EmailProvider,
    private readonly lateFeeReader?: LateFeeConfigReader,
    private readonly pricingReader?: PricingSettingsReader
  ) {}

  /** Configuração de preços do dono (null sem leitor). */
  private async pricingFor(
    userId: string,
    cache: Map<string, PricingSettings | null>
  ): Promise<PricingSettings | null> {
    if (!this.pricingReader) return null;
    if (!cache.has(userId)) {
      cache.set(userId, await this.pricingReader.findPricingSettings(userId));
    }
    return cache.get(userId) ?? null;
  }

  /** Configuração de multa do dono (padrão histórico sem leitor). */
  private async lateFeeFor(
    userId: string,
    cache: Map<string, LateFeeConfig>
  ): Promise<LateFeeConfig> {
    const cached = cache.get(userId);
    if (cached) return cached;
    const config = this.lateFeeReader
      ? await this.lateFeeReader.findLateFeeConfig(userId)
      : DEFAULT_LATE_FEE_CONFIG;
    cache.set(userId, config);
    return config;
  }

  async execute(
    payments: MonthlyPayment[],
    studentsById: Map<string, Student>,
    now: Date = new Date()
  ): Promise<Result<SendPaymentRemindersResult>> {
    try {
      const result: SendPaymentRemindersResult = {
        sent: 0,
        emailSent: 0,
        skipped: [],
      };

      const lateFeeCache = new Map<string, LateFeeConfig>();
      const pricingCache = new Map<string, PricingSettings | null>();

      for (const payment of payments) {
        const whatsappType = payment.determineReminderType(now, "whatsapp");
        const emailType = this.emailProvider
          ? payment.determineReminderType(now, "email")
          : null;
        if (!whatsappType && !emailType) continue;

        const skip = (channel: ReminderChannel, reason: string) =>
          result.skipped.push({
            paymentId: payment.id,
            studentId: payment.studentId,
            channel,
            reason,
          });

        const student = studentsById.get(payment.studentId);
        if (!student) {
          if (whatsappType) skip("whatsapp", "aluno-nao-encontrado");
          if (emailType) skip("email", "aluno-nao-encontrado");
          continue;
        }

        // Sem mensalidade não há lembrete: antes do início do
        // aluno ou fora do período do contrato, o registro (se
        // existir) é indevido e nunca gera cobrança.
        if (!student.hasStartedByMonth(payment.month, payment.year)) {
          if (whatsappType) skip("whatsapp", "antes-do-inicio");
          if (emailType) skip("email", "antes-do-inicio");
          continue;
        }
        if (
          !student.isMonthInContract(
            payment.month,
            payment.year,
            await this.pricingFor(payment.userId, pricingCache)
          )
        ) {
          if (whatsappType) skip("whatsapp", "fora-do-contrato");
          if (emailType) skip("email", "fora-do-contrato");
          continue;
        }

        const reminders: PaymentReminderLog = { ...payment.reminders };
        let changed = false;
        const lateFee = await this.lateFeeFor(payment.userId, lateFeeCache);

        // Canal WhatsApp (independente do e-mail).
        if (whatsappType) {
          const sent = await this.sendWhatsAppReminder(
            payment,
            student,
            whatsappType,
            now,
            skip,
            lateFee
          );
          if (sent) {
            Object.assign(
              reminders,
              markChannelSent(reminders, whatsappType, now)
            );
            changed = true;
            result.sent++;
          }
        }

        // Canal e-mail: exige e-mail válido + consentimento registrado.
        if (emailType && this.emailProvider) {
          const sent = await this.sendEmailReminder(
            payment,
            student,
            emailType,
            now,
            skip,
            lateFee
          );
          if (sent) {
            reminders.email = markChannelSent(
              reminders.email ?? {},
              emailType,
              now
            );
            changed = true;
            result.emailSent++;
          }
        }

        if (changed) {
          await this.repo.update(payment.id, { reminders });
        }
      }

      return Result.success(result);
    } catch (e: unknown) {
      const msg =
        e instanceof Error ? e.message : "Erro ao enviar lembretes de pagamento";
      return Result.failure(new AppError(msg, 500));
    }
  }

  private async sendWhatsAppReminder(
    payment: MonthlyPayment,
    student: Student,
    reminderType: ReminderType,
    now: Date,
    skip: (channel: ReminderChannel, reason: string) => void,
    lateFee: LateFeeConfig
  ): Promise<boolean> {
    // LGPD: sem consentimento registrado do responsável, não envia
    // (e não marca como enviado — quando autorizar, o próximo
    // ciclo do cron envia).
    if (!student.hasWhatsappConsent()) {
      skip("whatsapp", "sem-consentimento");
      return false;
    }

    const to = normalizeBrazilianPhone(student.phone ?? "");
    if (!to) {
      skip("whatsapp", "telefone-invalido");
      return false;
    }

    const resolution = await this.channelResolver.resolveForOwner(
      payment.userId
    );
    if (!resolution.ok) {
      skip("whatsapp", resolution.reason);
      return false;
    }

    const message = buildReminderMessage(
      reminderType,
      student,
      payment,
      resolution.channel.templateNames,
      now,
      lateFee
    );

    try {
      const sendResult = await resolution.channel.provider.sendMessage({
        to,
        ...message,
      });
      if (!sendResult.success) {
        skip(
          "whatsapp",
          sendResult.error
            ? `falha-provedor: ${sendResult.error}`
            : "falha-provedor"
        );
        return false;
      }
      return true;
    } catch (error) {
      skip(
        "whatsapp",
        `falha-provedor: ${error instanceof Error ? error.message : String(error)}`
      );
      return false;
    }
  }

  private async sendEmailReminder(
    payment: MonthlyPayment,
    student: Student,
    reminderType: ReminderType,
    now: Date,
    skip: (channel: ReminderChannel, reason: string) => void,
    lateFee: LateFeeConfig
  ): Promise<boolean> {
    if (!student.guardianEmail) {
      skip("email", "sem-email-responsavel");
      return false;
    }
    if (!Student.isValidEmail(student.guardianEmail)) {
      skip("email", "email-responsavel-invalido");
      return false;
    }
    // LGPD: sem consentimento de e-mail registrado, não envia.
    if (!student.hasEmailConsent()) {
      skip("email", "sem-consentimento-email");
      return false;
    }

    const email =
      reminderType === "upcoming"
        ? buildUpcomingReminderEmail(student, payment)
        : reminderType === "dueToday"
        ? buildDueTodayReminderEmail(student, payment)
        : buildOverdueReminderEmail(student, payment, now, lateFee);

    try {
      const sendResult = await this.emailProvider!.sendEmail({
        to: student.guardianEmail,
        subject: email.subject,
        html: email.html,
        text: email.text,
      });
      if (!sendResult.success) {
        skip(
          "email",
          `falha-provedor-email: ${sendResult.error ?? "erro desconhecido"}`
        );
        return false;
      }
      return true;
    } catch (error) {
      skip(
        "email",
        `falha-provedor-email: ${error instanceof Error ? error.message : String(error)}`
      );
      return false;
    }
  }
}

/** Marca o envio no registro de um canal, preservando os demais campos. */
function markChannelSent(
  log: ReminderChannelLog,
  reminderType: ReminderType,
  now: Date
): ReminderChannelLog {
  const updated = { ...log };
  if (reminderType === "upcoming") updated.upcomingSentAt = now;
  else if (reminderType === "dueToday") updated.dueTodaySentAt = now;
  else updated.lastOverdueReminderDate = todayCivil(now);
  return updated;
}
