import { AdminMonthlyPaymentRepository } from "../../../../infra/firebase-admin/repositories/AdminMonthlyPaymentRepository";
import { RecalculateOverdueStatusUseCase } from "../../../../domain/use-cases/monthlyPayment/RecalculateOverdueStatusUseCase";

export function makeAdminRecalculateOverdueStatusUseCase() {
  return new RecalculateOverdueStatusUseCase(
    new AdminMonthlyPaymentRepository()
  );
}
