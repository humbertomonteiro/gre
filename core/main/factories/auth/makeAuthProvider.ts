import { FirebaseAuthProvider } from "../../../infra/firebase/auth/FirebaseAuthProvider";
import { AuthProvider } from "../../../application/providers/AuthProvider";

/** A autenticação é sempre o Firebase Auth — sem provedores alternativos. */
export function makeAuthProvider(): AuthProvider {
  return new FirebaseAuthProvider();
}
