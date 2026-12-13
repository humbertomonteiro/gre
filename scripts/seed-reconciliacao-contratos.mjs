// Seed complementar da reconciliação contratos × financeiro ×
// portal: multa percentual configurada, portal da Ana habilitado
// e mensalidades dentro/fora do contrato dela. Uso local apenas.
import { initializeApp } from "firebase-admin/app";
import { getFirestore, Timestamp } from "firebase-admin/firestore";
import { getAuth } from "firebase-admin/auth";

process.env.FIRESTORE_EMULATOR_HOST ??= "127.0.0.1:8080";
process.env.FIREBASE_AUTH_EMULATOR_HOST ??= "127.0.0.1:9099";

const app = initializeApp({ projectId: "demo-gre" });
const db = getFirestore(app);
const auth = getAuth(app);

const uid = (await auth.getUserByEmail("contratos@demo.local")).uid;
const nowTs = Timestamp.fromDate(new Date());

// Multa percentual de 2% por mês corrido (financeSettings).
await db.collection("financeSettings").doc(uid).set({
  userId: uid,
  lateFeeMode: "percent",
  lateFeePercentBps: 200,
  lateFeeFixedCents: 2000,
  createdAt: nowTs,
  updatedAt: nowTs,
});

// Portal da Ana habilitado (responsável responsavel@demo.local).
await db.collection("portalSettings").doc("aluna-ana").set({
  studentId: "aluna-ana",
  userId: uid,
  enabled: true,
  sessionVersion: 1,
  lastAccessAt: null,
});

function payment(id, month, year, dueDate) {
  return {
    id,
    studentId: "aluna-ana",
    userId: uid,
    month,
    year,
    dueDay: 10,
    dueDate,
    expectedValueCents: 20000,
    expectedValue: 200,
    status: "pending",
    createdAt: nowTs,
    updatedAt: nowTs,
  };
}

// Junho/2027 está dentro do contrato (termina 12/06/2027);
// julho/2027 está fora — o portal e o financeiro devem ignorá-lo
// como cobrança.
await db
  .collection("monthlyPayments")
  .doc("pag-ana-jun27")
  .set(payment("pag-ana-jun27", 6, 2027, "2027-06-10"));
await db
  .collection("monthlyPayments")
  .doc("pag-ana-jul27")
  .set(payment("pag-ana-jul27", 7, 2027, "2027-07-10"));

console.log("Seed de reconciliação aplicado.");
