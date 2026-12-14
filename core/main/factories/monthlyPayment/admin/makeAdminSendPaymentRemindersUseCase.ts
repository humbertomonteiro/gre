import { AdminMonthlyPaymentRepository } from "../../../../infra/firebase-admin/repositories/AdminMonthlyPaymentRepository";
import { SendPaymentRemindersUseCase } from "../../../../domain/use-cases/monthlyPayment/SendPaymentRemindersUseCase";
import { makeWhatsAppChannelResolver } from "../../whatsapp/makeWhatsAppChannelResolver";
import { makeEmailProvider } from "../../email/makeEmailProvider";
import { AdminFinanceSettingsRepository } from "../../../../infra/firebase-admin/repositories/AdminFinanceSettingsRepository";
import { AdminPricingSettingsRepository } from "../../../../infra/firebase-admin/repositories/AdminPricingSettingsRepository";

export function makeAdminSendPaymentRemindersUseCase() {
  return new SendPaymentRemindersUseCase(
    new AdminMonthlyPaymentRepository(),
    makeWhatsAppChannelResolver(),
    makeEmailProvider(),
    new AdminFinanceSettingsRepository(),
    new AdminPricingSettingsRepository()
  );
}
