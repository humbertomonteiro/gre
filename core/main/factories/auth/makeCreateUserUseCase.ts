import { FirebaseUserRepository } from "../../../infra/firebase/repositories/FirebaseUserRepository";
import { CreateUserUseCase } from "../../../domain/use-cases/user/CreateUserUseCase";
import { makeAuthProvider } from "./makeAuthProvider";

export function makeCreateUserUseCase() {
  const userRepository = new FirebaseUserRepository();
  const authProvider = makeAuthProvider();

  return new CreateUserUseCase(userRepository, authProvider);
}
