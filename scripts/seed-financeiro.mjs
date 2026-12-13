// Seed do emulador para verificar o financeiro (fix/financeiro-meses).
// Uso local apenas — nunca em produção.
//
// Cenários (usuário fin@demo.local):
// - "Novo Hoje": começou hoje, vencimento dia 10 → no mês de início
//   vence hoje (não nasce atrasado). Tem um registro retroativo
//   indevido de novembro (simula o dado do bug) que a tela deve
//   ignorar por completo.
// - "Antigo Atrasado": começou em setembro, vencimento dia 10, com
//   registro pendente de novembro → atrasado com multa.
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

const now = new Date();
const nowTs = Timestamp.fromDate(now);
const civil = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate()
  ).padStart(2, "0")}`;
const today = civil(now);
const consent = {
  granted: true,
  at: now.toISOString(),
  source: "cadastro",
  policyVersion: "2026-12-13",
};

const uid = await ensureUser("fin@demo.local");
await db.collection("users").doc(uid).set({
  id: uid,
  name: "Professora Financeiro",
  email: "fin@demo.local",
  createdAt: nowTs,
  updatedAt: nowTs,
});

await db.collection("class").doc("turma-fin").set({
  id: "turma-fin",
  userId: uid,
  name: "Turma Financeiro",
  time: "Seg e Qua, 9h",
  isActive: true,
  createdAt: nowTs,
  updatedAt: nowTs,
});

const baseStudent = {
  userId: uid,
  classId: "turma-fin",
  grade: "Quinto Ano",
  schoolName: "Escola Demo",
  phone: "(85) 99999-0001",
  guardianDataConsent: consent,
  monthlyPaymentCents: 12000,
  birthDate: "2015-03-10",
  createdAt: nowTs,
  updatedAt: nowTs,
};

await db.collection("students").doc("aluno-novo").set({
  ...baseStudent,
  id: "aluno-novo",
  name: "Novo Hoje",
  guardianName: "Responsável Novo",
  supportStartDate: today,
  paymentDay: 10,
});

await db.collection("students").doc("aluno-antigo").set({
  ...baseStudent,
  id: "aluno-antigo",
  name: "Antigo Atrasado",
  guardianName: "Responsável Antigo",
  supportStartDate: "2026-09-01",
  paymentDay: 10,
});

// Registro retroativo indevido (dado do bug): novembro para quem
// começou hoje. A tela, os totais e as notificações devem ignorá-lo.
await db.collection("monthlyPayments").doc("pag-retroativo").set({
  id: "pag-retroativo",
  studentId: "aluno-novo",
  userId: uid,
  month: 11,
  year: 2026,
  dueDay: 10,
  dueDate: "2026-11-10",
  expectedValueCents: 12000,
  status: "overdue",
  overdueSinceDate: "2026-11-10",
  createdAt: nowTs,
  updatedAt: nowTs,
});

// Pendente vencido de novembro do aluno antigo → atrasado com multa.
await db.collection("monthlyPayments").doc("pag-antigo-nov").set({
  id: "pag-antigo-nov",
  studentId: "aluno-antigo",
  userId: uid,
  month: 11,
  year: 2026,
  dueDay: 10,
  dueDate: "2026-11-10",
  expectedValueCents: 12000,
  status: "pending",
  createdAt: nowTs,
  updatedAt: nowTs,
});

// Limpeza para reexecuções: pagamentos criados pela verificação e
// configuração de multa salva pela tela.
const extra = await db
  .collection("monthlyPayments")
  .where("userId", "==", uid)
  .get();
for (const doc of extra.docs) {
  if (!["pag-retroativo", "pag-antigo-nov"].includes(doc.id)) {
    await doc.ref.delete();
  }
}
await db.collection("financeSettings").doc(uid).delete().catch(() => {});

console.log(JSON.stringify({ uid, today }));
