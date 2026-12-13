import { FirebaseMonthlyPaymentRepository } from "../../../infra/firebase/repositories/FirebaseMonthlyPaymentRepository";
import { GetPaymentHistoryByStudentUseCase } from "../../../domain/use-cases/monthlyPayment/GetPaymentHistoryByStudentUseCase";

export function makeGetPaymentHistoryByStudentUseCase() {
  return new GetPaymentHistoryByStudentUseCase(
    new FirebaseMonthlyPaymentRepository()
  );
}
