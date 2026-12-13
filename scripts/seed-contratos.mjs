// Seed do emulador para verificar contratos e documentos
// (feat/contratos-documentos). Uso local apenas — nunca em produção.
//
// Cenário (hoje = 2026-12-13):
// - contratos@demo.local: escola configurada, 1 turma, 4 alunos.
// - Ana (contrato 6 meses desde 13/12/2026, dez/2026 pago → recibo).
// - Bruno (contrato desde 01/09/2026, out+nov atrasados → notificação).
// - Carla (contrato de 6 meses vencido em 31/10/2026 → renovar na UI).
// - Davi (indefinido → rescindir na UI).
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

const uid = await ensureUser("contratos@demo.local");
await db.collection("users").doc(uid).set({
  id: uid,
  name: "Fernanda Demo",
  email: "contratos@demo.local",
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

await db.collection("class").doc("turma-contratos").set({
  id: "turma-contratos",
  userId: uid,
  name: "Turma da Tarde",
  time: "Seg e Qua, 14h",
  isActive: true,
  createdAt: nowTs,
  updatedAt: nowTs,
});

function student(id, overrides) {
  return {
    id,
    userId: uid,
    classId: "turma-contratos",
    grade: "Quinto Ano",
    schoolName: "Escola Municipal Demo",
    phone: "(85) 99999-0001",
    guardianEmail: "responsavel@demo.local",
    guardianEmailConsent: { granted: true, at: nowTs, source: "cadastro" },
    guardianWhatsappConsent: { granted: true, at: now.toISOString(), source: "cadastro" },
    guardianDataConsent: consent,
    monthlyPaymentCents: 20000,
    monthlyPayment: 200,
    paymentDay: 10,
    healthProfile: { allergies: ["Amendoim"], medications: [] },
    cognitiveDifficulty: "Dificuldade de concentração em tarefas longas.",
    schoolDifficulty: ["Matemática"],
    address: "Rua Demo, 200 - Fortaleza",
    createdAt: nowTs,
    updatedAt: nowTs,
    ...overrides,
  };
}

await db.collection("students").doc("aluna-ana").set(
  student("aluna-ana", {
    name: "Ana Beatriz Demo",
    birthDate: "2015-04-02",
    guardianName: "Mariana Demo",
    supportStartDate: "2026-12-13",
    contractDurationMonths: 6,
    contractStartDate: "2026-12-13",
    contractEndDate: "2027-06-12",
    contractStatus: "vigente",
    contractTerminatedAt: null,
    contractTerminationReason: null,
    contractRenewals: [],
  })
);

await db.collection("students").doc("aluno-bruno").set(
  student("aluno-bruno", {
    name: "Bruno Demo",
    birthDate: "2014-09-20",
    guardianName: "Carlos Demo",
    phone: "(85) 99999-0002",
    supportStartDate: "2026-09-01",
    contractDurationMonths: 12,
    contractStartDate: "2026-09-01",
    contractEndDate: "2027-08-31",
    contractStatus: "vigente",
    contractTerminatedAt: null,
    contractTerminationReason: null,
    contractRenewals: [],
  })
);

await db.collection("students").doc("aluna-carla").set(
  student("aluna-carla", {
    name: "Carla Demo",
    birthDate: "2016-01-15",
    guardianName: "Paula Demo",
    phone: "(85) 99999-0003",
    supportStartDate: "2026-05-01",
    contractDurationMonths: 6,
    contractStartDate: "2026-05-01",
    contractEndDate: "2026-10-31",
    contractStatus: "vencido",
    contractTerminatedAt: null,
    contractTerminationReason: null,
    contractRenewals: [],
  })
);

await db.collection("students").doc("aluno-davi").set(
  student("aluno-davi", {
    name: "Davi Demo",
    birthDate: "2015-11-30",
    guardianName: "Roberto Demo",
    phone: "(85) 99999-0004",
    supportStartDate: "2026-11-02",
    contractDurationMonths: null,
    contractStartDate: "2026-11-02",
    contractEndDate: null,
    contractStatus: "vigente",
    contractTerminatedAt: null,
    contractTerminationReason: null,
    contractRenewals: [],
  })
);

function payment(id, studentId, month, year, overrides) {
  return {
    id,
    studentId,
    userId: uid,
    month,
    year,
    dueDay: 10,
    dueDate: `${year}-${String(month).padStart(2, "0")}-10`,
    expectedValueCents: 20000,
    expectedValue: 200,
    status: "pending",
    createdAt: nowTs,
    ...overrides,
  };
}

await db.collection("monthlyPayments").doc("pag-ana-dez").set(
  payment("pag-ana-dez", "aluna-ana", 12, 2026, {
    status: "paid",
    paidValueCents: 20000,
    paidValue: 200,
    paidAtDate: "2026-12-13",
    paidAt: Timestamp.fromDate(new Date("2026-12-13T12:00:00Z")),
    notes: "Pix",
  })
);

await db.collection("monthlyPayments").doc("pag-bruno-out").set(
  payment("pag-bruno-out", "aluno-bruno", 10, 2026, {
    status: "overdue",
    overdueSinceDate: "2026-10-10",
    overdueSince: Timestamp.fromDate(new Date("2026-10-10T12:00:00Z")),
  })
);

await db.collection("monthlyPayments").doc("pag-bruno-nov").set(
  payment("pag-bruno-nov", "aluno-bruno", 11, 2026, {
    status: "overdue",
    overdueSinceDate: "2026-11-10",
    overdueSince: Timestamp.fromDate(new Date("2026-11-10T12:00:00Z")),
  })
);

await db.collection("monthlyPayments").doc("pag-bruno-dez").set(
  payment("pag-bruno-dez", "aluno-bruno", 12, 2026, {})
);

console.log("Seed de contratos gravado (usuário contratos@demo.local).");
process.exit(0);
