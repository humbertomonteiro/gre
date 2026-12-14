// Seed do emulador para verificar o financeiro profissional
// (feat/financeiro-profissional). Uso local apenas — nunca em
// produção.
//
// Cenários (usuário finpro@demo.local, "hoje" = dia da execução,
// desenhado para dezembro/2026):
// - "João Pedro Almeida" (Turma da Manhã, vence dia 10): dezembro
//   em aberto → atrasado com multa.
// - "Maria Clara Souza" (Turma da Tarde, vence dia 20): dezembro
//   pendente em dia → registrar pagamento com desconto + Pix.
// - "Ana Beatriz Lima" (Turma da Manhã): contrato EI de 7 meses
//   desde 01/07/2026 (R$ 140/mês, plano de tabela do 1º semestre)
//   → rescindir escolhendo percentual sobre o restante.
// - financeSettings: regra padrão de cancelamento = percentual
//   de 10% sobre o valor restante.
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

const now = new Date();
const nowTs = Timestamp.fromDate(now);
const consent = {
  granted: true,
  at: now.toISOString(),
  source: "cadastro",
  policyVersion: "2026-12-13",
};

const uid = await ensureUser("finpro@demo.local");

await db.collection("users").doc(uid).set({
  id: uid,
  name: "Fernanda Demo",
  email: "finpro@demo.local",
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

for (const [id, name, time] of [
  ["turma-manha", "Turma da Manhã", "Seg e Qua, 9h"],
  ["turma-tarde", "Turma da Tarde", "Ter e Qui, 14h"],
]) {
  await db.collection("class").doc(id).set({
    id,
    userId: uid,
    name,
    time,
    isActive: true,
    createdAt: nowTs,
    updatedAt: nowTs,
  });
}

await db.collection("financeSettings").doc(uid).set({
  userId: uid,
  lateFeeMode: "fixed",
  lateFeePercentBps: 200,
  lateFeeFixedCents: 2000,
  cancellationMode: "percentual-restante",
  cancellationPercentBps: 1000,
  cancellationFixedCents: 10000,
  updatedAt: nowTs,
});

const baseStudent = {
  userId: uid,
  grade: "Quinto Ano",
  schoolName: "Escola Demo",
  phone: "(85) 99999-0001",
  guardianDataConsent: consent,
  birthDate: "2015-03-10",
  createdAt: nowTs,
  updatedAt: nowTs,
};

await db.collection("students").doc("aluno-joao").set({
  ...baseStudent,
  id: "aluno-joao",
  name: "João Pedro Almeida",
  guardianName: "Carlos Almeida",
  classId: "turma-manha",
  supportStartDate: "2026-09-01",
  paymentDay: 10,
  monthlyPaymentCents: 20000,
});

await db.collection("students").doc("aluno-maria").set({
  ...baseStudent,
  id: "aluno-maria",
  name: "Maria Clara Souza",
  guardianName: "Paula Souza",
  classId: "turma-tarde",
  supportStartDate: "2026-09-01",
  paymentDay: 20,
  monthlyPaymentCents: 18000,
});

const eiTiers = [
  { months: 1, monthlyCents: 20000 },
  { months: 2, monthlyCents: 19000 },
  { months: 3, monthlyCents: 18000 },
  { months: 4, monthlyCents: 17000 },
  { months: 5, monthlyCents: 16000 },
  { months: 6, monthlyCents: 15000 },
  { months: 7, monthlyCents: 14000 },
];

await db.collection("students").doc("aluno-ana").set({
  ...baseStudent,
  id: "aluno-ana",
  name: "Ana Beatriz Lima",
  guardianName: "Rita Lima",
  classId: "turma-manha",
  supportStartDate: "2026-07-01",
  paymentDay: 10,
  monthlyPaymentCents: 14000,
  contractDurationMonths: 7,
  contractStartDate: "2026-07-01",
  contractEndDate: "2027-01-31",
  contractStatus: "vigente",
  contractTerminatedAt: null,
  contractTerminationReason: null,
  contractTerminationFee: null,
  contractRenewals: [],
  educationLevel: "Educação Infantil",
  pricingPlan: {
    semesterName: "1º semestre",
    level: "Educação Infantil",
    months: 7,
    tableMonthlyCents: 14000,
    chargedMonthlyCents: 14000,
    fromTable: true,
    tiers: eiTiers,
  },
});

// Histórico da Ana: outubro e novembro pagos (com desconto).
for (const [id, month, paidAtDate] of [
  ["pag-ana-out", 10, "2026-10-09"],
  ["pag-ana-nov", 11, "2026-11-09"],
]) {
  await db.collection("monthlyPayments").doc(id).set({
    id,
    studentId: "aluno-ana",
    userId: uid,
    month,
    year: 2026,
    dueDay: 10,
    dueDate: `2026-${String(month).padStart(2, "0")}-10`,
    expectedValueCents: 14000,
    status: "paid",
    paidValueCents: 12000,
    paidAtDate,
    discountCents: 2000,
    paymentMethod: "pix",
    createdAt: nowTs,
    updatedAt: nowTs,
  });
}

// Limpeza para reexecuções: pagamentos/taxa criados pela verificação.
const keep = new Set(["pag-ana-out", "pag-ana-nov"]);
const existing = await db
  .collection("monthlyPayments")
  .where("userId", "==", uid)
  .get();
for (const doc of existing.docs) {
  if (!keep.has(doc.id)) await doc.ref.delete();
}

console.log(JSON.stringify({ uid }));
