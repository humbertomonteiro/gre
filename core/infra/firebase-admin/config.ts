import { cert, getApps, initializeApp, App } from "firebase-admin/app";
import { Firestore, getFirestore } from "firebase-admin/firestore";
import { getStorage, Storage } from "firebase-admin/storage";

// Nota: o `firebase-admin/auth` NÃO é usado neste projeto — ele
// arrasta jwks-rsa 4 → jose 6 (ESM puro) e quebra com
// ERR_REQUIRE_ESM no runtime da Vercel (500 nas rotas de API). A
// verificação de ID tokens e a exclusão de usuários vivem em
// `./verifyIdToken.ts` e `./identityToolkit.ts`, só com
// `node:crypto` e `fetch`. Um teste de regressão garante que
// nenhum arquivo volte a importar `firebase-admin/auth`.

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

let cachedStorage: Storage | null = null;

export function getAdminStorage(): Storage {
  if (cachedStorage) return cachedStorage;
  cachedStorage = getStorage(getAdminApp());
  return cachedStorage;
}

/**
 * Bucket dos contratos assinados. Sem bucket configurado, o serviço
 * guarda os arquivos numa coleção privada do Firestore (somente
 * Admin SDK) em vez de falhar a assinatura.
 */
export function getContractStorageBucket(): string | null {
  const bucket =
    process.env.FIREBASE_ADMIN_STORAGE_BUCKET?.trim() ||
    process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET?.trim();
  return bucket ? bucket.replace(/^gs:\/\//, "") : null;
}
