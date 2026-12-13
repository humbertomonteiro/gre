import { FirebaseMonthlyPaymentRepository } from "../../../infra/firebase/repositories/FirebaseMonthlyPaymentRepository";
import { GetAllMonthlyPaymentsByUserUseCase } from "../../../domain/use-cases/monthlyPayment/GetAllMonthlyPaymentsByUserUseCase";

export function makeGetAllMonthlyPaymentsByUserUseCase() {
  return new GetAllMonthlyPaymentsByUserUseCase(
    new FirebaseMonthlyPaymentRepository()
  );
}
