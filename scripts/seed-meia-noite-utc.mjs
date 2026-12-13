// Semeia um aluno legado com datas em meia-noite UTC no emulador,
// para provar a conversão corrigida no dry-run da migração.
import { initializeApp } from "firebase-admin/app";
import { getFirestore, Timestamp } from "firebase-admin/firestore";

initializeApp({ projectId: process.env.GCLOUD_PROJECT ?? "demo-gre" });
const db = getFirestore();

await db.collection("students").doc("aluno-meia-noite-utc").set({
  userId: "dono-teste",
  name: "Aluno Teste Meia-Noite UTC",
  monthlyPayment: 120,
  birthDate: Timestamp.fromDate(new Date("2023-12-16T00:00:00.000Z")),
  supportStartDate: Timestamp.fromDate(new Date("2026-12-13T00:00:00.000Z")),
  paymentHistory: [
    {
      month: 12,
      year: 2026,
      value: 120,
      date: Timestamp.fromDate(new Date("2026-12-10T01:00:00.000Z")),
    },
  ],
});

console.log("Seed gravado: students/aluno-meia-noite-utc");
process.exit(0);
