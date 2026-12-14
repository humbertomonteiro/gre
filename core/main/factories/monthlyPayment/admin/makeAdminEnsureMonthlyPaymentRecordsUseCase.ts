import { AdminMonthlyPaymentRepository } from "../../../../infra/firebase-admin/repositories/AdminMonthlyPaymentRepository";
import { AdminPricingSettingsRepository } from "../../../../infra/firebase-admin/repositories/AdminPricingSettingsRepository";
import { EnsureMonthlyPaymentRecordsUseCase } from "../../../../domain/use-cases/monthlyPayment/EnsureMonthlyPaymentRecordsUseCase";

export function makeAdminEnsureMonthlyPaymentRecordsUseCase() {
  return new EnsureMonthlyPaymentRecordsUseCase(
    new AdminMonthlyPaymentRepository(),
    new AdminPricingSettingsRepository()
  );
}
