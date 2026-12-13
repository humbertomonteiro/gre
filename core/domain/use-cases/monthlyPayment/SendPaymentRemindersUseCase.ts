import { format } from "date-fns";
import { MonthlyPayment, Student } from "../../entities";
import { Result, AppError } from "../../../errors";
import { MonthlyPaymentRepository } from "../../../types/entities";
import { WhatsAppChannelResolver } from "../../../application/whatsapp/whatsappSettings";
import { buildReminderMessage } from "../../../application/whatsapp/paymentReminderTemplates";
import { normalizeBrazilianPhone } from "../../../application/whatsapp/normalizePhone";

/** Lembrete não enviado, com o motivo (nunca marcado como enviado). */
export interface ReminderSkip {
  paymentId: string;
  studentId: string;
  reason: string;
}

export interface SendPaymentRemindersResult {
  sent: number;
  skipped: ReminderSkip[];
}

export class SendPaymentRemindersUseCase {
  constructor(
    private readonly repo: MonthlyPaymentRepository,
    private readonly channelResolver: WhatsAppChannelResolver
  ) {}

  async execute(
    payments: MonthlyPayment[],
    studentsById: Map<string, Student>,
    now: Date = new Date()
  ): Promise<Result<SendPaymentRemindersResult>> {
    try {
      let sent = 0;
      const skipped: ReminderSkip[] = [];

      for (const payment of payments) {
        const reminderType = payment.determineReminderType(now);
        if (!reminderType) continue;

        const skip = (reason: string) =>
          skipped.push({
            paymentId: payment.id,
            studentId: payment.studentId,
            reason,
          });

        const student = studentsById.get(payment.studentId);
        if (!student) {
          skip("aluno-nao-encontrado");
          continue;
        }

        // LGPD: sem consentimento registrado do responsável, não envia
        // (e não marca como enviado — quando autorizar, o próximo
        // ciclo do cron envia).
        if (!student.hasWhatsappConsent()) {
          skip("sem-consentimento");
          continue;
        }

        const to = normalizeBrazilianPhone(student.phone ?? "");
        if (!to) {
          skip("telefone-invalido");
          continue;
        }

        const resolution = await this.channelResolver.resolveForOwner(
          payment.userId
        );
        if (!resolution.ok) {
          skip(resolution.reason);
          continue;
        }

        const message = buildReminderMessage(
          reminderType,
          student,
          payment,
          resolution.channel.templateNames,
          now
        );

        const result = await resolution.channel.provider.sendMessage({
          to,
          ...message,
        });
        if (!result.success) {
          skip(
            result.error ? `falha-provedor: ${result.error}` : "falha-provedor"
          );
          continue;
        }

        const reminders = { ...payment.reminders };
        if (reminderType === "upcoming") reminders.upcomingSentAt = now;
        else if (reminderType === "dueToday") reminders.dueTodaySentAt = now;
        else reminders.lastOverdueReminderDate = format(now, "yyyy-MM-dd");

        await this.repo.update(payment.id, { reminders });
        sent++;
      }

      return Result.success({ sent, skipped });
    } catch (e: unknown) {
      const msg =
        e instanceof Error ? e.message : "Erro ao enviar lembretes de pagamento";
      return Result.failure(new AppError(msg, 500));
    }
  }
}
