import { AdminMonthlyPaymentRepository } from "../../../../infra/firebase-admin/repositories/AdminMonthlyPaymentRepository";
import { SendPaymentRemindersUseCase } from "../../../../domain/use-cases/monthlyPayment/SendPaymentRemindersUseCase";
import { makeWhatsAppProvider } from "../../whatsapp/makeWhatsAppProvider";

export function makeAdminSendPaymentRemindersUseCase() {
  return new SendPaymentRemindersUseCase(
    new AdminMonthlyPaymentRepository(),
    makeWhatsAppProvider()
  );
}
