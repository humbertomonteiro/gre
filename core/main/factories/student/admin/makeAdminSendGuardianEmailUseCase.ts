import { AdminStudentRepository } from "../../../../infra/firebase-admin/repositories/AdminStudentRepository";
import { SendGuardianEmailUseCase } from "../../../../domain/use-cases/student/SendGuardianEmailUseCase";
import { makeEmailProvider } from "../../email/makeEmailProvider";

export function makeAdminSendGuardianEmailUseCase() {
  return new SendGuardianEmailUseCase(
    new AdminStudentRepository(),
    makeEmailProvider()
  );
}
