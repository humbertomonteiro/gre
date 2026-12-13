// Seed do emulador para verificar estados de UX/acessibilidade
// (feat/ux-acessibilidade). Uso local apenas — nunca em produção.
//
// Cenários:
// - vazia@demo.local: só o perfil (estados vazios).
// - professora@demo.local: 1 turma, 2 alunos (um com anotação e
//   mensalidade paga no mês atual; outro pendente).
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
const consent = {
  granted: true,
  at: now.toISOString(),
  source: "cadastro",
  policyVersion: "2026-12-13",
};

async function seedProfile(uid, email, name) {
  await db.collection("users").doc(uid).set({
    id: uid,
    name,
    email,
    createdAt: nowTs,
    updatedAt: nowTs,
  });
}

const uidVazia = await ensureUser("vazia@demo.local");
await seedProfile(uidVazia, "vazia@demo.local", "Professora Nova");

const uid = await ensureUser("professora@demo.local");
await seedProfile(uid, "professora@demo.local", "Professora Demo");

await db.collection("class").doc("turma-ux").set({
  id: "turma-ux",
  userId: uid,
  name: "Turma da Manhã",
  time: "Seg e Qua, 9h",
  isActive: true,
  createdAt: nowTs,
  updatedAt: nowTs,
});

const baseStudent = {
  userId: uid,
  classId: "turma-ux",
  grade: "Quinto Ano",
  schoolName: "Escola Demo",
  phone: "(85) 99999-0001",
  guardianDataConsent: consent,
  monthlyPayment: 300,
  supportStartDate: Timestamp.fromDate(new Date("2026-01-05")),
  createdAt: nowTs,
  updatedAt: nowTs,
};

await db.collection("students").doc("aluno-maria").set({
  ...baseStudent,
  id: "aluno-maria",
  name: "Maria Silva",
  birthDate: Timestamp.fromDate(new Date("2015-03-10")),
  guardianName: "Ana Silva",
  guardianEmail: "ana@demo.local",
  paymentDay: 10,
  cognitiveDifficulty: "Dificuldade de leitura",
});

await db.collection("students").doc("aluno-joao").set({
  ...baseStudent,
  id: "aluno-joao",
  name: "João Santos",
  birthDate: Timestamp.fromDate(new Date("2014-07-22")),
  guardianName: "Carlos Santos",
  paymentDay: 5,
});

await db.collection("notes").doc("nota-maria").set({
  id: "nota-maria",
  studentId: "aluno-maria",
  userId: uid,
  content: "Evoluiu bem na leitura esta semana.",
  createdAt: nowTs,
});

await db.collection("monthlyPayments").doc("pag-maria").set({
  id: "pag-maria",
  studentId: "aluno-maria",
  userId: uid,
  month: now.getMonth() + 1,
  year: now.getFullYear(),
  dueDay: 10,
  expectedValue: 300,
  paidValue: 300,
  paidAt: nowTs,
  status: "paid",
  createdAt: nowTs,
  updatedAt: nowTs,
});

// Limpeza para reexecuções: remove o que o script de verificação cria
// (pagamento do João e a "Turma da Tarde").
const joaoPayments = await db
  .collection("monthlyPayments")
  .where("studentId", "==", "aluno-joao")
  .get();
for (const doc of joaoPayments.docs) await doc.ref.delete();
const tarde = await db
  .collection("class")
  .where("name", "==", "Turma da Tarde")
  .get();
for (const doc of tarde.docs) await doc.ref.delete();

console.log(JSON.stringify({ uidVazia, uid }));
