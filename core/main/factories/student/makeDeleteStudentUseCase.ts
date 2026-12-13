import { FirebaseStudentRepository } from "../../../infra/firebase/repositories/FirebaseStudentRepository";
import { FirebaseNoteRepository } from "../../../infra/firebase/repositories/FirebaseNoteRepository";
import { FirebaseMonthlyPaymentRepository } from "../../../infra/firebase/repositories/FirebaseMonthlyPaymentRepository";
import { DeleteStudentUseCase } from "../../../domain/use-cases/student/DeleteStudentUseCase";

export function makeDeleteStudentUseCase() {
  return new DeleteStudentUseCase(
    new FirebaseStudentRepository(),
    new FirebaseNoteRepository(),
    new FirebaseMonthlyPaymentRepository()
  );
}
