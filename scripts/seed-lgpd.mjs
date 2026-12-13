// Seed do emulador para verificar o pacote LGPD (feat/lgpd).
// Uso local apenas — nunca em produção.
//
// Cenários:
// - Dona A (professora-a@demo.local): 1 aluno com consentimento e
//   dados de saúde, 1 anotação, 1 mensalidade, 1 turma, 1 transação,
//   whatsappSettings e perfil. Será excluída pela rota de conta.
// - Dona B (professora-b@demo.local): dados equivalentes que NÃO
//   podem ser tocados pela exclusão da conta A.
import { initializeApp } from "firebase-admin/app";
import { getFirestore, Timestamp } from "firebase-admin/firestore";
import { getAuth } from "firebase-admin/auth";

process.env.FIRESTORE_EMULATOR_HOST = "127.0.0.1:8080";
process.env.FIREBASE_AUTH_EMULATOR_HOST = "127.0.0.1:9099";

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

const now = Timestamp.fromDate(new Date("2026-12-13T10:00:00Z"));

async function seedOwner(uid, email, name, suffix) {
  await db.collection("users").doc(uid).set({
    id: uid,
    name,
    email,
    createdAt: now,
    updatedAt: now,
  });
  await db.collection("class").doc(`turma-${suffix}`).set({
    id: `turma-${suffix}`,
    userId: uid,
    name: `Turma ${suffix}`,
    time: "Seg 9h",
    isActive: true,
    createdAt: now,
    updatedAt: now,
  });
  await db.collection("students").doc(`aluno-${suffix}`).set({
    id: `aluno-${suffix}`,
    userId: uid,
    classId: `turma-${suffix}`,
    name: `Aluno ${suffix}`,
    birthDate: Timestamp.fromDate(new Date("2015-06-10")),
    grade: "Primeiro Ano",
    schoolName: "Escola Demo",
    guardianName: `Responsável ${suffix}`,
    phone: "(85) 99999-0001",
    guardianEmail: `resp-${suffix}@demo.local`,
    guardianDataConsent: {
      granted: true,
      at: "2026-12-13T10:00:00.000Z",
      source: "cadastro",
      policyVersion: "2026-12-13",
    },
    healthProfile: { allergies: ["Amendoim"], medications: [] },
    cognitiveDifficulty: "Dificuldade de leitura",
    monthlyPayment: 800,
    paymentDay: 10,
    supportStartDate: Timestamp.fromDate(new Date("2026-01-05")),
    createdAt: now,
    updatedAt: now,
  });
  await db.collection("notes").doc(`nota-${suffix}`).set({
    id: `nota-${suffix}`,
    studentId: `aluno-${suffix}`,
    userId: uid,
    content: "Anotação de verificação LGPD",
    createdAt: now,
  });
  await db.collection("monthlyPayments").doc(`pag-${suffix}`).set({
    id: `pag-${suffix}`,
    studentId: `aluno-${suffix}`,
    userId: uid,
    month: 12,
    year: 2026,
    dueDay: 10,
    expectedValue: 800,
    status: "pending",
    createdAt: now,
    updatedAt: now,
  });
  await db.collection("repositories").doc(`tx-${suffix}`).set({
    id: `tx-${suffix}`,
    userId: uid,
    type: "income",
    status: "paid",
    value: 800,
    date: now,
    description: "Mensalidade demo",
    createdAt: now,
    updatedAt: now,
  });
  await db.collection("whatsappSettings").doc(uid).set({
    userId: uid,
    enabled: true,
    phoneNumberId: "123456",
    createdAt: now,
    updatedAt: now,
  });
}

const uidA = await ensureUser("professora-a@demo.local");
const uidB = await ensureUser("professora-b@demo.local");
await seedOwner(uidA, "professora-a@demo.local", "Professora A", "a");
await seedOwner(uidB, "professora-b@demo.local", "Professora B", "b");

console.log(JSON.stringify({ uidA, uidB }));
