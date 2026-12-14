// Seed do emulador para verificar parcelas do semestre e
// descontos promocionais (feat/parcelas-semestre). Uso local
// apenas — nunca em produção.
//
// Cenário: parcelas@demo.local com escola configurada e 1 turma.
// O modo parcelas e o calendário letivo são configurados pela UI
// no roteiro de verificação; a aluna entrante EI de 7 parcelas
// também é matriculada pela UI.
import { initializeApp } from "firebase-admin/app";
import { getFirestore, Timestamp } from "firebase-admin/firestore";
import { getAuth } from "firebase-admin/auth";

process.env.FIRESTORE_EMULATOR_HOST ??= "127.0.0.1:8080";
process.env.FIREBASE_AUTH_EMULATOR_HOST ??= "127.0.0.1:9099";

const app = initializeApp({ projectId: "demo-gre" });
const db = getFirestore(app);
const auth = getAuth(app);

async function ensureUser(email) {
  try {
    return (await auth.getUserByEmail(email)).uid;
  } catch {
    return (await auth.createUser({ email, password: "senha-demo-123" })).uid;
  }
}

const nowTs = Timestamp.fromDate(new Date());
const uid = await ensureUser("parcelas@demo.local");

await db.collection("users").doc(uid).set({
  id: uid,
  name: "Fernanda Demo",
  email: "parcelas@demo.local",
  createdAt: nowTs,
  updatedAt: nowTs,
});

await db.collection("schoolSettings").doc(uid).set({
  userId: uid,
  schoolName: "Reforço Escolar Formando Futuros",
  legalResponsible: "Fernanda Santiago",
  documentId: "123.456.789-00",
  address: "Rua das Flores, 100 - Centro",
  phone: "(85) 98888-0000",
  email: "contato@formandofuturos.demo",
  city: "Fortaleza",
  state: "CE",
  updatedAt: nowTs,
});

await db.collection("class").doc("turma-parcelas").set({
  id: "turma-parcelas",
  userId: uid,
  name: "Turma da Tarde",
  time: "Seg e Qua, 14h",
  isActive: true,
  createdAt: nowTs,
  updatedAt: nowTs,
});

console.log("Seed de parcelas pronto:", uid);
