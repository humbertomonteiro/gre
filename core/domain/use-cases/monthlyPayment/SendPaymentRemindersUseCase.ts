import { format } from "date-fns";
import { MonthlyPayment, Student } from "../../entities";
import { Result, AppError } from "../../../errors";
import { MonthlyPaymentRepository } from "../../../types/entities";
import { WhatsAppProvider } from "../../../application/providers/WhatsAppProvider";
import {
  buildDueTodayReminderMessage,
  buildOverdueReminderMessage,
  buildUpcomingReminderMessage,
} from "../../../application/whatsapp/paymentReminderTemplates";

export class SendPaymentRemindersUseCase {
  constructor(
    private readonly repo: MonthlyPaymentRepository,
    private readonly whatsAppProvider: WhatsAppProvider
  ) {}

  async execute(
    payments: MonthlyPayment[],
    studentsById: Map<string, Student>,
    now: Date = new Date()
  ): Promise<Result<{ sent: number }>> {
    try {
      let sent = 0;

      for (const payment of payments) {
        const reminderType = payment.determineReminderType(now);
        if (!reminderType) continue;

        const student = studentsById.get(payment.studentId);
        if (!student?.phone) continue;

        const body =
          reminderType === "upcoming"
            ? buildUpcomingReminderMessage(student, payment)
            : reminderType === "dueToday"
            ? buildDueTodayReminderMessage(student, payment)
            : buildOverdueReminderMessage(student, payment, now);

        const result = await this.whatsAppProvider.sendMessage({
          to: student.phone,
          body,
        });
        if (!result.success) continue;

        const reminders = { ...payment.reminders };
        if (reminderType === "upcoming") reminders.upcomingSentAt = now;
        else if (reminderType === "dueToday") reminders.dueTodaySentAt = now;
        else reminders.lastOverdueReminderDate = format(now, "yyyy-MM-dd");

        await this.repo.update(payment.id, { reminders });
        sent++;
      }

      return Result.success({ sent });
    } catch (e: unknown) {
      const msg =
        e instanceof Error ? e.message : "Erro ao enviar lembretes de pagamento";
      return Result.failure(new AppError(msg, 500));
    }
  }
}
