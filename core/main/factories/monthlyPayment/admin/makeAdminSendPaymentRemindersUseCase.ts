import { AdminMonthlyPaymentRepository } from "../../../../infra/firebase-admin/repositories/AdminMonthlyPaymentRepository";
import { SendPaymentRemindersUseCase } from "../../../../domain/use-cases/monthlyPayment/SendPaymentRemindersUseCase";
import { makeWhatsAppChannelResolver } from "../../whatsapp/makeWhatsAppChannelResolver";

export function makeAdminSendPaymentRemindersUseCase() {
  return new SendPaymentRemindersUseCase(
    new AdminMonthlyPaymentRepository(),
    makeWhatsAppChannelResolver()
  );
}
