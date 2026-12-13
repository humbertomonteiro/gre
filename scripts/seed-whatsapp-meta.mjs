// Seed do emulador para verificar a integração Meta WhatsApp
// (feat/whatsapp-meta). Uso local apenas — nunca em produção.
//
// Cenários (todos vencem hoje):
// - Alice Consentiu: consentimento registrado → deve receber o template.
// - Bruno Sem Consentimento: sem consentimento → não recebe, não é marcado.
// - Carla Telefone Inválido: consentimento, mas telefone inválido → não recebe.
//
// Também grava whatsappSettings/{uid} com phoneNumberId próprio para
// provar a resolução de configuração por dono.
import { initializeApp } from "firebase-admin/app";
import { getFirestore, Timestamp } from "firebase-admin/firestore";
import { getAuth } from "firebase-admin/auth";

process.env.FIRESTORE_EMULATOR_HOST = "127.0.0.1:8080";
process.env.FIREBASE_AUTH_EMULATOR_HOST = "127.0.0.1:9099";

const app = initializeApp({ projectId: "demo-gre" });
const db = getFirestore(app);
const auth = getAuth(app);

const EMAIL = "professora@demo.local";
const PASSWORD = "senha-demo-123";

let uid;
try {
  const existing = await auth.getUserByEmail(EMAIL);
  uid = existing.uid;
} catch {
  const created = await auth.createUser({ email: EMAIL, password: PASSWORD });
  uid = created.uid;
}

const now = new Date();
const today = now.getDate();

await db.collection("users").doc(uid).set({
  id: uid,
  name: "Professora Demo",
  email: EMAIL,
  createdAt: Timestamp.fromDate(now),
  updatedAt: Timestamp.fromDate(now),
});

function student(id, name, guardianName, phone, extra = {}) {
  return {
    id,
    userId: uid,
    classId: "turma-1",
    name,
    birthDate: Timestamp.fromDate(new Date("2015-05-10")),
    grade: "Quinto Ano",
    schoolName: "Escola Demo",
    guardianName,
    phone,
    supportStartDate: Timestamp.fromDate(new Date("2026-02-01")),
    monthlyPayment: 250,
    paymentDay: today,
    createdAt: Timestamp.fromDate(now),
    updatedAt: Timestamp.fromDate(now),
    ...extra,
  };
}

const consent = {
  granted: true,
  at: now.toISOString(),
  source: "cadastro",
};

const students = [
  student("aluna-consentiu", "Alice Consentiu", "Mãe da Alice", "(85) 99999-0001", {
    guardianWhatsappConsent: consent,
  }),
  student("aluno-sem-consentimento", "Bruno Sem Consentimento", "Pai do Bruno", "(85) 99999-0002"),
  student("aluna-telefone-invalido", "Carla Telefone Inválido", "Mãe da Carla", "12345678901", {
    guardianWhatsappConsent: consent,
  }),
];
for (const s of students) await db.collection("students").doc(s.id).set(s);

// Configuração por dono: phoneNumberId próprio (a verificação confere
// que o envio usa este id, e não o da variável de ambiente).
await db.collection("whatsappSettings").doc(uid).set({
  userId: uid,
  phoneNumberId: "555-dono",
  wabaId: "waba-dono",
  enabled: true,
  createdAt: Timestamp.fromDate(now),
  updatedAt: Timestamp.fromDate(now),
});

console.log(JSON.stringify({ uid, email: EMAIL, today }));
process.exit(0);
