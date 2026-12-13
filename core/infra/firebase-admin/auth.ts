import { Auth, getAuth } from "firebase-admin/auth";
import { getAdminApp } from "./config";

// Módulo separado de `./config` de propósito: `firebase-admin/auth`
// arrasta dependências ESM (jwks-rsa/jose) que quebram o Jest
// (CommonJS). Só as rotas que verificam ID tokens importam daqui;
// os repositórios Admin (Firestore) não pagam esse custo.

let cachedAuth: Auth | null = null;

/** Auth do Admin SDK — usado para verificar ID tokens nas rotas de API. */
export function getAdminAuth(): Auth {
  if (cachedAuth) return cachedAuth;
  cachedAuth = getAuth(getAdminApp());
  return cachedAuth;
}
