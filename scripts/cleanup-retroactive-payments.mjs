// Limpeza de mensalidades retroativas indevidas.
//
// Antes da correção do financeiro, a tela e a geração de registros
// tratavam qualquer mês navegado como se o aluno já existisse:
// alunos criados em dezembro apareciam "atrasados" em novembro.
// Este script remove/ajusta os registros gravados nesse período:
//
//   - competência anterior ao mês de início do aluno
//     (`supportStartDate`) → documento excluído;
//   - mês de início com vencimento anterior ao dia de início →
//     vencimento corrigido para o dia de início (e o atraso
//     recalculado: volta a pendente se ainda não venceu);
//   - demais documentos → intactos.
//
// Padrão da casa (dry-run → conferência → apply com backup):
//
//   # 1) Dry-run (padrão): mostra o que faria, sem gravar nada
//   GOOGLE_APPLICATION_CREDENTIALS=D:/caminho/fora/do/repo/chave.json \
//     node scripts/cleanup-retroactive-payments.mjs
//
//   # 2) Apply: grava o backup JSON dos documentos afetados
//   #    ANTES de qualquer escrita (caminho fora do repositório)
//   GOOGLE_APPLICATION_CREDENTIALS=D:/caminho/fora/do/repo/chave.json \
//     node scripts/cleanup-retroactive-payments.mjs --apply \
//       --backup D:/caminho/fora/do/repo/backup-retroativos.json
//
// No emulador:
//   FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 GCLOUD_PROJECT=demo-gre \
//     node scripts/cleanup-retroactive-payments.mjs --apply --backup /tmp/b.json

import { writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { applicationDefault, initializeApp } from "firebase-admin/app";
import { FieldValue, getFirestore } from "firebase-admin/firestore";

// ── Datas civis (espelham core/application/dates/civilDate) ───────

const TIME_ZONE = "America/Fortaleza";
const civilFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function todayCivil(now = new Date()) {
  return civilFormatter.format(now);
}

export function parseCivilDate(value) {
  if (typeof value !== "string") return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12) return null;
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (day < 1 || day > lastDay) return null;
  return { year, month, day };
}

export function monthIndex(year, month) {
  return year * 12 + (month - 1);
}

export function dueDateFor(year, month, dueDay) {
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const day = Math.min(Math.max(dueDay, 1), lastDay);
  const pad = (v, n = 2) => String(v).padStart(n, "0");
  return `${pad(year, 4)}-${pad(month)}-${pad(day)}`;
}

/** Vencimento do aluno na competência, ou null antes do início. */
export function dueDateForStudentMonth(supportStartDate, dueDay, month, year) {
  const start = parseCivilDate(supportStartDate);
  if (!start) return dueDateFor(year, month, dueDay);
  if (monthIndex(year, month) < monthIndex(start.year, start.month)) return null;
  const regular = dueDateFor(year, month, dueDay);
  const isStartMonth = start.year === year && start.month === month;
  if (isStartMonth && supportStartDate > regular) return supportStartDate;
  return regular;
}

// ── Planejador puro ───────────────────────────────────────────────
//
// Devolve { action, update, clearFields, reasons }:
// - "delete": competência anterior ao início do aluno;
// - "fix-due-date": mês de início com vencimento antes do início;
// - "keep": nada a fazer (motivos explicam sinalizações).

export function planRetroactiveCleanup(payment, student, today = todayCivil()) {
  const reasons = [];

  if (!student) {
    reasons.push("aluno não encontrado — mantido para revisão manual");
    return { action: "keep", update: {}, clearFields: [], reasons };
  }

  const start = parseCivilDate(student.supportStartDate);
  if (!start) {
    reasons.push(
      `supportStartDate inválido (${JSON.stringify(student.supportStartDate)}) — mantido para revisão manual`
    );
    return { action: "keep", update: {}, clearFields: [], reasons };
  }

  if (monthIndex(payment.year, payment.month) < monthIndex(start.year, start.month)) {
    reasons.push(
      `competência ${payment.month}/${payment.year} anterior ao início do aluno (${student.supportStartDate}) — excluir`
    );
    return { action: "delete", update: {}, clearFields: [], reasons };
  }

  const expectedDue = dueDateForStudentMonth(
    student.supportStartDate,
    payment.dueDay ?? student.paymentDay,
    payment.month,
    payment.year
  );

  if (expectedDue && payment.dueDate && payment.dueDate < expectedDue) {
    const update = { dueDate: expectedDue };
    const clearFields = [];
    reasons.push(
      `vencimento ${payment.dueDate} anterior ao início (${student.supportStartDate}) — corrigir para ${expectedDue}`
    );

    if (payment.status === "overdue") {
      if (today <= expectedDue) {
        update.status = "pending";
        clearFields.push("overdueSinceDate", "overdueSince");
        reasons.push("com o vencimento corrigido ainda não venceu — volta a pendente");
      } else {
        update.overdueSinceDate = expectedDue;
        reasons.push("atraso recalculado a partir do vencimento corrigido");
      }
    }

    return { action: "fix-due-date", update, clearFields, reasons };
  }

  return { action: "keep", update: {}, clearFields: [], reasons };
}

// ── Execução ──────────────────────────────────────────────────────

function parseArgs(argv) {
  const args = { apply: false, backup: null };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--apply") args.apply = true;
    else if (argv[i] === "--backup") args.backup = argv[++i] ?? null;
  }
  return args;
}

function serializeDoc(doc) {
  const data = doc.data();
  const out = { id: doc.id };
  for (const [key, value] of Object.entries(data)) {
    out[key] =
      value && typeof value.toDate === "function"
        ? { __timestamp: value.toDate().toISOString() }
        : value;
  }
  return out;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const usingEmulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST);

  if (args.apply) {
    if (!args.backup) {
      console.error("--apply exige --backup <caminho fora do repositório>.");
      process.exit(1);
    }
    const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
    if (resolve(args.backup).startsWith(repoRoot)) {
      console.error("O backup deve ficar FORA do repositório.");
      process.exit(1);
    }
  }

  initializeApp(
    usingEmulator
      ? { projectId: process.env.GCLOUD_PROJECT ?? "demo-gre" }
      : { credential: applicationDefault() }
  );
  const db = getFirestore();

  const [studentsSnap, paymentsSnap] = await Promise.all([
    db.collection("students").get(),
    db.collection("monthlyPayments").get(),
  ]);
  const studentsById = new Map(
    studentsSnap.docs.map((doc) => [doc.id, doc.data()])
  );
  const today = todayCivil();

  console.log(
    `Limpeza de mensalidades retroativas — modo: ${args.apply ? "apply" : "dry-run"}`
  );
  console.log(
    `${paymentsSnap.size} mensalidade(s), ${studentsSnap.size} aluno(s).`
  );

  const planned = [];
  for (const doc of paymentsSnap.docs) {
    const payment = doc.data();
    const student = studentsById.get(payment.studentId);
    const plan = planRetroactiveCleanup(payment, student, today);
    if (plan.action !== "keep" || plan.reasons.length > 0) {
      planned.push({ doc, payment, plan });
      console.log(
        ` - monthlyPayments/${doc.id} (aluno ${payment.studentId}, ${payment.month}/${payment.year}, status ${payment.status})`
      );
      for (const reason of plan.reasons) console.log(`     • ${reason}`);
    }
  }

  const toDelete = planned.filter((p) => p.plan.action === "delete");
  const toFix = planned.filter((p) => p.plan.action === "fix-due-date");
  console.log(
    `\n${toDelete.length} exclusão(ões), ${toFix.length} correção(ões) de vencimento.`
  );

  if (!args.apply) {
    console.log("Dry-run: nada foi gravado.");
    console.log("Depois de conferir, rode com --apply --backup <caminho fora do repo>.");
    return;
  }

  const affected = [...toDelete, ...toFix];
  writeFileSync(
    args.backup,
    JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        monthlyPayments: affected.map((p) => serializeDoc(p.doc)),
      },
      null,
      2
    )
  );
  console.log(`Backup gravado em ${args.backup}`);

  for (const { doc } of toDelete) {
    await doc.ref.delete();
  }
  for (const { doc, plan } of toFix) {
    const update = { ...plan.update };
    for (const field of plan.clearFields) update[field] = FieldValue.delete();
    await doc.ref.update(update);
  }

  console.log(
    `Limpeza aplicada: ${toDelete.length} documento(s) excluído(s), ${toFix.length} corrigido(s).`
  );
}

const isMain =
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
