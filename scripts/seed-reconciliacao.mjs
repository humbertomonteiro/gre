// Seed do emulador para verificar a reconciliação dos canais de
// lembrete (e-mail + WhatsApp Meta). Uso local apenas — nunca em
// produção.
//
// Cenários (todos vencem hoje, telefones válidos):
// - aluno-ambos: consentimento WhatsApp + e-mail → recebe nos dois.
// - aluno-so-whatsapp: só consentimento WhatsApp (e-mail sem
//   consentimento) → só WhatsApp; e-mail pulado com motivo.
// - aluno-so-email: só consentimento de e-mail → só e-mail;
//   WhatsApp pulado com motivo.
// - aluno-nenhum: nenhum consentimento → nenhum envio; os dois
//   motivos registrados.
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

const whatsappConsent = {
  granted: true,
  at: now.toISOString(),
  source: "cadastro",
};

const emailConsent = {
  granted: true,
  at: Timestamp.fromDate(now),
  source: "cadastro",
};

const students = [
  student("aluno-ambos", "Alice Ambos", "Mãe da Alice", "(85) 99999-0001", {
    guardianWhatsappConsent: whatsappConsent,
    guardianEmail: "mae.alice@exemplo.com",
    guardianEmailConsent: emailConsent,
  }),
  student("aluno-so-whatsapp", "Bruno WhatsApp", "Pai do Bruno", "(85) 99999-0002", {
    guardianWhatsappConsent: whatsappConsent,
    guardianEmail: "pai.bruno@exemplo.com",
  }),
  student("aluno-so-email", "Carla Email", "Mãe da Carla", "(85) 99999-0003", {
    guardianEmail: "mae.carla@exemplo.com",
    guardianEmailConsent: emailConsent,
  }),
  student("aluno-nenhum", "Diego Nenhum", "Pai do Diego", "(85) 99999-0004", {
    guardianEmail: "pai.diego@exemplo.com",
  }),
];
for (const s of students) await db.collection("students").doc(s.id).set(s);

// Configuração de WhatsApp do dono ativa (provedor de console,
// pois WHATSAPP_PROVIDER não é "meta" na verificação local).
await db.collection("whatsappSettings").doc(uid).set({
  userId: uid,
  enabled: true,
  createdAt: Timestamp.fromDate(now),
  updatedAt: Timestamp.fromDate(now),
});

console.log(JSON.stringify({ uid, email: EMAIL, today }));
process.exit(0);
