import { AdminMonthlyPaymentRepository } from "../../../../infra/firebase-admin/repositories/AdminMonthlyPaymentRepository";
import { EnsureMonthlyPaymentRecordsUseCase } from "../../../../domain/use-cases/monthlyPayment/EnsureMonthlyPaymentRecordsUseCase";

export function makeAdminEnsureMonthlyPaymentRecordsUseCase() {
  return new EnsureMonthlyPaymentRecordsUseCase(
    new AdminMonthlyPaymentRepository()
  );
}
