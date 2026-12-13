import { cert, getApps, initializeApp, App } from "firebase-admin/app";
import { Firestore, getFirestore } from "firebase-admin/firestore";

// Nota: `firebase-admin/auth` NÃO é importado aqui de propósito —
// ele arrasta dependências ESM (jwks-rsa/jose) que quebram o Jest
// (CommonJS) de qualquer teste que importe um repositório Admin.
// O Auth do Admin SDK vive em `./auth.ts`, importado só pelas rotas
// que verificam ID tokens.

// O Admin SDK ignora as regras do Firestore por natureza: este módulo
// só pode rodar no servidor (rota de cron). A trava abaixo impede um
// import acidental a partir de código de cliente.
if (typeof window !== "undefined") {
  throw new Error(
    "core/infra/firebase-admin/config só pode ser usado no servidor"
  );
}

let cachedDb: Firestore | null = null;

/**
 * Inicialização preguiçosa: o app Admin só é criado no primeiro uso.
 * Inicializar na importação do módulo quebrava o `next build` (a
 * coleta de dados das rotas importa o módulo sem as variáveis
 * FIREBASE_ADMIN_* presentes, ex.: no CI).
 */
export function getAdminApp(): App {
  return (
    getApps()[0] ??
    initializeApp({
      credential: cert({
        projectId: process.env.FIREBASE_ADMIN_PROJECT_ID,
        clientEmail: process.env.FIREBASE_ADMIN_CLIENT_EMAIL,
        // Vercel armazena env vars multilinha com "\n" escapado literalmente.
        privateKey: process.env.FIREBASE_ADMIN_PRIVATE_KEY?.replace(
          /\\n/g,
          "\n"
        ),
      }),
    })
  );
}

export function getAdminDb(): Firestore {
  if (cachedDb) return cachedDb;
  cachedDb = getFirestore(getAdminApp());
  return cachedDb;
}
