import { AdminStudentRepository } from "../../../../infra/firebase-admin/repositories/AdminStudentRepository";

export function makeAdminStudentRepository() {
  return new AdminStudentRepository();
}
