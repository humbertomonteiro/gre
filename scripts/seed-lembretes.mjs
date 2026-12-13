// Seed do emulador para verificar o fluxo de lembretes (integração
// feat/lembretes-pagamento). Uso local apenas — nunca em produção.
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
const month = now.getMonth() + 1;
const year = now.getFullYear();

await db.collection("users").doc(uid).set({
  id: uid,
  name: "Professora Demo",
  email: EMAIL,
  createdAt: Timestamp.fromDate(now),
  updatedAt: Timestamp.fromDate(now),
});

function student(id, name, guardianName, phone, paymentDay, monthlyPayment) {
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
    monthlyPayment,
    paymentDay,
    createdAt: Timestamp.fromDate(now),
    updatedAt: Timestamp.fromDate(now),
  };
}

const students = [
  student("aluna-2dias", "Alice Dois Dias", "Mãe da Alice", "5585999990001", today + 2, 250),
  student("aluno-hoje", "Bruno Hoje", "Pai do Bruno", "5585999990002", today, 300),
  student("aluna-atrasada", "Carla Atrasada", "Mãe da Carla", "5585999990003", today - 3, 200),
  student("aluno-pago", "Diego Pago", "Pai do Diego", "5585999990004", today - 8, 220),
];
for (const s of students) await db.collection("students").doc(s.id).set(s);

function payment(id, studentId, dueDay, expectedValue, status, extra = {}) {
  return {
    id,
    studentId,
    userId: uid,
    month,
    year,
    dueDay,
    expectedValue,
    status,
    createdAt: Timestamp.fromDate(now),
    updatedAt: Timestamp.fromDate(now),
    ...extra,
  };
}

// Carla: registro pendente vencido há 3 dias (o cron deve marcar overdue).
await db
  .collection("monthlyPayments")
  .doc("pay-carla")
  .set(payment("pay-carla", "aluna-atrasada", today - 3, 200, "pending"));

// Diego: já pago (nenhum lembrete).
await db
  .collection("monthlyPayments")
  .doc("pay-diego")
  .set(
    payment("pay-diego", "aluno-pago", today - 8, 220, "paid", {
      paidValue: 220,
      paidAt: Timestamp.fromDate(now),
    })
  );

console.log(JSON.stringify({ uid, email: EMAIL, today, month, year }));
process.exit(0);
