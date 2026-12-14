// Seed do emulador para verificar a conversão de contratos
// legados para parcelas (fix/contrato-parcelas). Uso local
// apenas — nunca em produção.
//
// Cenário dos prints do Humberto (14/12/2026): escola já no modo
// parcelas com aulas até 15/07/2027, mas o aluno pré-matriculado
// (início 18/01/2027) ainda tem contrato de mensalidades de 7
// meses terminando em 17/08/2027. O roteiro converte o contrato
// pela UI e depois edita o fim das aulas para 16/07/2027 na
// configuração, conferindo que o contrato acompanha sem editar
// o aluno.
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

const uid = await ensureUser("conversao@demo.local");

await db.collection("users").doc(uid).set({
  id: uid,
  name: "Fernanda Demo",
  email: "conversao@demo.local",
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

await db.collection("class").doc("turma-fix").set({
  id: "turma-fix",
  userId: uid,
  name: "Tarde - Primeira turma",
  time: "Seg a Sex, 14h",
  isActive: true,
  createdAt: nowTs,
  updatedAt: nowTs,
});

function tier(months, reais) {
  return { months, monthlyCents: reais * 100 };
}

// Escola no modo parcelas, calendário 2027 com fim em 15/07 —
// o roteiro edita para 16/07 depois da conversão.
await db.collection("pricingSettings").doc(uid).set({
  userId: uid,
  billingMode: "parcelas-semestre",
  onTimeDiscountCents: 2000,
  contractClauses: [
    {
      title: "Regras comerciais",
      body: [
        "1. Os valores são definidos conforme o período de contratação. Quanto maior o período contratado, menor o valor mensal.",
        "2. O desconto de pontualidade é concedido aos pagamentos realizados até a data de vencimento.",
        "3. O cancelamento antecipado deverá observar as condições de rescisão previstas neste contrato, incluindo o recálculo do período efetivamente utilizado, conforme a modalidade contratada: apurada a diferença entre o valor do período utilizado e o valor contratado, ela será cobrada como acerto de rescisão.",
        "4. Os valores e as condições do plano foram apresentados e aceitos antes da matrícula.",
      ].join("\n"),
    },
  ],
  semesters: [
    {
      name: "1º semestre",
      startMonth: 1,
      endMonth: 7,
      startDate: "2027-01-18",
      endDate: "2027-07-15",
      note: "Julho: aulas até 15/07; após essa data, colônia de férias.",
      levels: [
        {
          name: "Educação Infantil",
          tiers: [
            tier(1, 200), tier(2, 190), tier(3, 180), tier(4, 170),
            tier(5, 160), tier(6, 150), tier(7, 140),
          ],
        },
        {
          name: "Ensino Fundamental",
          tiers: [
            tier(1, 210), tier(2, 200), tier(3, 190), tier(4, 180),
            tier(5, 170), tier(6, 160), tier(7, 150),
          ],
        },
      ],
    },
    {
      name: "2º semestre",
      startMonth: 8,
      endMonth: 12,
      startDate: "2027-08-01",
      endDate: "2027-12-15",
      note: "",
      levels: [
        {
          name: "Educação Infantil",
          tiers: [
            tier(1, 180), tier(2, 170), tier(3, 160), tier(4, 150),
            tier(5, 140),
          ],
        },
        {
          name: "Ensino Fundamental",
          tiers: [
            tier(1, 190), tier(2, 180), tier(3, 170), tier(4, 160),
            tier(5, 150),
          ],
        },
      ],
    },
  ],
  updatedAt: nowTs,
});

// Aluno legado: pré-matrícula criada no modo mensalidades
// (7 meses a partir de 18/01/2027 → término 17/08/2027).
await db.collection("students").doc("aluno-legado").set({
  id: "aluno-legado",
  userId: uid,
  classId: "turma-fix",
  name: "Cauê Demo",
  birthDate: "2020-05-01",
  grade: "Infantil 4",
  schoolName: "Cbpa",
  guardianName: "Responsável Demo",
  phone: "(85) 99999-0001",
  guardianEmail: "responsavel@demo.local",
  guardianEmailConsent: { granted: true, at: nowTs, source: "cadastro" },
  guardianWhatsappConsent: {
    granted: true,
    at: now.toISOString(),
    source: "cadastro",
  },
  guardianDataConsent: consent,
  address: "Rua Demo, 200 - Fortaleza",
  supportStartDate: "2027-01-18",
  monthlyPaymentCents: 14000,
  monthlyPayment: 140,
  paymentDay: 18,
  educationLevel: "Educação Infantil",
  contractDurationMonths: 7,
  contractStartDate: "2027-01-18",
  contractEndDate: "2027-08-17",
  contractStatus: "vigente",
  contractTerminatedAt: null,
  contractTerminationReason: null,
  contractRenewals: [],
  pricingPlan: {
    semesterName: "1º semestre",
    level: "Educação Infantil",
    months: 7,
    tableMonthlyCents: 14000,
    chargedMonthlyCents: 14000,
    fromTable: true,
    tiers: [
      tier(1, 200), tier(2, 190), tier(3, 180), tier(4, 170),
      tier(5, 160), tier(6, 150), tier(7, 140),
    ],
  },
  healthProfile: { allergies: [], medications: [] },
  cognitiveDifficulty: null,
  schoolDifficulty: [],
  createdAt: nowTs,
  updatedAt: nowTs,
});

console.log("Seed de conversão pronto:", uid);
