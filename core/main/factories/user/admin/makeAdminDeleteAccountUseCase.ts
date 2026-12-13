import { AdminAccountDataRepository } from "../../../../infra/firebase-admin/repositories/AdminAccountDataRepository";
import { deleteAuthUser } from "../../../../infra/firebase-admin/identityToolkit";
import { DeleteAccountUseCase } from "../../../../domain/use-cases/user/DeleteAccountUseCase";

export function makeAdminDeleteAccountUseCase() {
  return new DeleteAccountUseCase(new AdminAccountDataRepository(), {
    deleteUser: (uid: string) => deleteAuthUser(uid),
  });
}
