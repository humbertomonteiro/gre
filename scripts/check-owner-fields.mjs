// Conferência somente-leitura: todos os documentos das coleções de
// dados têm o campo `userId` (dono) exigido pelas regras owner-only?
//
// Rode ANTES de publicar firestore.rules. Se algum documento estiver
// sem userId, ele ficará inacessível com as novas regras — corrija a
// origem (ou migre o documento) antes de publicar.
//
// Uso:
//   GOOGLE_APPLICATION_CREDENTIALS=/caminho/fora/do/repo/chave.json \
//     node scripts/check-owner-fields.mjs
//
// No emulador:
//   FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 GCLOUD_PROJECT=demo-gre \
//     node scripts/check-owner-fields.mjs

import { applicationDefault, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

const usingEmulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST);

initializeApp(
  usingEmulator
    ? { projectId: process.env.GCLOUD_PROJECT ?? "demo-gre" }
    : { credential: applicationDefault() }
);

const db = getFirestore();

const COLLECTIONS = [
  "students",
  "class",
  "repositories", // transações (nome histórico)
  "notes",
  "monthlyPayments",
  "whatsappSettings",
  "schoolSettings",
  "financeSettings",
  "pricingSettings",
];

let problems = 0;

for (const name of COLLECTIONS) {
  const snapshot = await db.collection(name).get();
  const missing = snapshot.docs.filter((doc) => {
    const userId = doc.data().userId;
    return typeof userId !== "string" || userId.trim() === "";
  });

  console.log(
    `${name}: ${snapshot.size} documento(s), ${missing.length} sem userId.`
  );
  for (const doc of missing) {
    console.log(`  - ${name}/${doc.id}`);
  }
  problems += missing.length;
}

// Perfis: o id do documento deve ser o UID e não pode restar passwordHash.
const users = await db.collection("users").get();
const withHash = users.docs.filter((doc) => "passwordHash" in doc.data());
console.log(
  `users: ${users.size} documento(s), ${withHash.length} com passwordHash legado.`
);
for (const doc of withHash) {
  console.log(`  - users/${doc.id}`);
}
problems += withHash.length;

if (problems > 0) {
  console.log(
    `\n${problems} problema(s) encontrado(s). Resolva antes de publicar as regras.`
  );
  process.exit(1);
}

console.log("\nTudo certo: todos os documentos têm dono e nenhum hash legado.");
