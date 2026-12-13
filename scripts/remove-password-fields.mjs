// Remove o campo legado `passwordHash` dos documentos da coleção
// `users` no Firestore.
//
// O app não grava mais esse campo (as credenciais vivem só no
// Firebase Auth); este script limpa os documentos criados antes da
// correção.
//
// Uso:
//   GOOGLE_APPLICATION_CREDENTIALS=/caminho/fora/do/repo/chave.json \
//     node scripts/remove-password-fields.mjs           # dry-run
//   GOOGLE_APPLICATION_CREDENTIALS=/caminho/fora/do/repo/chave.json \
//     node scripts/remove-password-fields.mjs --apply   # executa
//
// A chave de conta de serviço deve ficar FORA do repositório e ser
// revogada depois do uso. Para testar no emulador:
//   FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 GCLOUD_PROJECT=demo-gre \
//     node scripts/remove-password-fields.mjs --apply

import { applicationDefault, initializeApp } from "firebase-admin/app";
import { FieldValue, getFirestore } from "firebase-admin/firestore";

const apply = process.argv.includes("--apply");
const usingEmulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST);

initializeApp(
  usingEmulator
    ? { projectId: process.env.GCLOUD_PROJECT ?? "demo-gre" }
    : { credential: applicationDefault() }
);

const db = getFirestore();

const snapshot = await db.collection("users").get();
const affected = snapshot.docs.filter((doc) => "passwordHash" in doc.data());

console.log(
  `Coleção users: ${snapshot.size} documento(s), ${affected.length} com passwordHash.`
);

if (affected.length === 0) {
  console.log("Nada a limpar.");
  process.exit(0);
}

for (const doc of affected) {
  console.log(` - users/${doc.id}`);
}

if (!apply) {
  console.log(
    "\nDry-run: nada foi alterado. Rode com --apply para remover o campo."
  );
  process.exit(0);
}

const batchSize = 400;
for (let i = 0; i < affected.length; i += batchSize) {
  const batch = db.batch();
  for (const doc of affected.slice(i, i + batchSize)) {
    batch.update(doc.ref, { passwordHash: FieldValue.delete() });
  }
  await batch.commit();
}

console.log(`\nLimpeza concluída: passwordHash removido de ${affected.length} documento(s).`);
