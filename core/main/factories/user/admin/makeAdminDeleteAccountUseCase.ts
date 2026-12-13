import { AdminAccountDataRepository } from "../../../../infra/firebase-admin/repositories/AdminAccountDataRepository";
import { getAdminAuth } from "../../../../infra/firebase-admin/auth";
import { DeleteAccountUseCase } from "../../../../domain/use-cases/user/DeleteAccountUseCase";

export function makeAdminDeleteAccountUseCase() {
  return new DeleteAccountUseCase(new AdminAccountDataRepository(), {
    deleteUser: (uid: string) => getAdminAuth().deleteUser(uid),
  });
}
