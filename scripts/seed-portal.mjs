// Seed do emulador para verificar a Área do Responsável
// (feat/area-responsavel). Uso local apenas — nunca em produção.
//
// Cenário: professora@demo.local com 1 turma e 2 alunos:
// - aluno-portal-1 (responsável mae@demo.local): mensalidade paga,
//   uma atrasada e uma em aberto; acesso ao portal HABILITADO.
// - aluno-portal-2 (responsável pai@demo.local): sem acesso ao portal
//   (para testar o corte 403 e a resposta genérica).
// Portas alternativas (outras frentes usam 8080/9099).
import { initializeApp } from "firebase-admin/app";
import { getFirestore, Timestamp } from "firebase-admin/firestore";
import { getAuth } from "firebase-admin/auth";

process.env.FIRESTORE_EMULATOR_HOST = "127.0.0.1:8282";
process.env.FIREBASE_AUTH_EMULATOR_HOST = "127.0.0.1:9299";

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

const now = new Date();
const nowTs = Timestamp.fromDate(now);
const consent = {
  granted: true,
  at: now.toISOString(),
  source: "cadastro",
  policyVersion: "2026-12-13",
};

const uid = await ensureUser("professora@demo.local");
await db.collection("users").doc(uid).set({
  id: uid,
  name: "Professora Demo",
  email: "professora@demo.local",
  createdAt: nowTs,
  updatedAt: nowTs,
});

await db.collection("class").doc("turma-portal").set({
  id: "turma-portal",
  userId: uid,
  name: "Turma da Tarde",
  time: "Ter e Qui, 14h",
  isActive: true,
  createdAt: nowTs,
  updatedAt: nowTs,
});

function studentDoc(id, name, guardianName, guardianEmail) {
  return {
    id,
    userId: uid,
    classId: "turma-portal",
    name,
    birthDate: "2016-05-20",
    grade: "Quinto Ano",
    schoolName: "Escola Municipal Exemplo",
    guardianName,
    phone: "85999990000",
    guardianEmail,
    guardianEmailConsent: { granted: true, at: nowTs, source: "cadastro" },
    guardianDataConsent: consent,
    supportStartDate: "2026-10-01",
    monthlyPaymentCents: 12000,
    monthlyPayment: 120,
    paymentDay: 10,
    paymentHistory: [],
    createdAt: nowTs,
    updatedAt: nowTs,
  };
}

await db
  .collection("students")
  .doc("aluno-portal-1")
  .set(studentDoc("aluno-portal-1", "Aluno Portal Um", "Mãe Demo", "mae@demo.local"));
await db
  .collection("students")
  .doc("aluno-portal-2")
  .set(studentDoc("aluno-portal-2", "Aluno Portal Dois", "Pai Demo", "pai@demo.local"));

function payment(id, month, status, extra = {}) {
  const dueDate = `2026-${String(month).padStart(2, "0")}-10`;
  return {
    id,
    studentId: "aluno-portal-1",
    userId: uid,
    month,
    year: 2026,
    dueDay: 10,
    dueDate,
    expectedValueCents: 12000,
    expectedValue: 120,
    status,
    createdAt: nowTs,
    updatedAt: nowTs,
    ...extra,
  };
}

await db.collection("monthlyPayments").doc("pag-portal-out").set(
  payment("pag-portal-out", 10, "paid", {
    paidValueCents: 12000,
    paidValue: 120,
    paidAtDate: "2026-10-09",
  })
);
await db.collection("monthlyPayments").doc("pag-portal-nov").set(
  payment("pag-portal-nov", 11, "overdue", { overdueSinceDate: "2026-11-10" })
);
await db
  .collection("monthlyPayments")
  .doc("pag-portal-dez")
  .set(payment("pag-portal-dez", 12, "pending"));

// Acesso habilitado apenas para o aluno 1.
await db.collection("portalSettings").doc("aluno-portal-1").set({
  studentId: "aluno-portal-1",
  userId: uid,
  enabled: true,
  sessionVersion: 1,
  lastAccessAt: null,
});

await db.collection("portalPublications").doc("pub-portal-1").set({
  id: "pub-portal-1",
  userId: uid,
  studentId: "aluno-portal-1",
  classId: null,
  kind: "relatorio",
  title: "Relatório de dezembro",
  body: "O aluno avançou bem em leitura e matemática neste mês.",
  publishedAt: now.toISOString(),
});
await db.collection("portalPublications").doc("pub-portal-2").set({
  id: "pub-portal-2",
  userId: uid,
  studentId: null,
  classId: "turma-portal",
  kind: "comunicado",
  title: "Recesso de fim de ano",
  body: "Não haverá aulas na última semana de dezembro.",
  publishedAt: now.toISOString(),
});

console.log("Seed do portal pronto. uid:", uid);
process.exit(0);
