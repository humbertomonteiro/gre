// Migra dinheiro (reais decimais → centavos inteiros) e datas
// (timestamps → datas civis "YYYY-MM-DD") nas coleções do GRE:
//
//   students:        monthlyPayment → monthlyPaymentCents
//                    birthDate/supportStartDate → data civil
//                    paymentHistory[]: value → valueCents, date → civil
//   monthlyPayments: expectedValue → expectedValueCents
//                    paidValue → paidValueCents
//                    + dueDate civil (clamp de fim de mês)
//                    paidAt → paidAtDate, overdueSince → overdueSinceDate
//   repositories:    value → valueCents, date → data civil
//                    (transações; nome histórico da coleção)
//
// Os campos legados são MANTIDOS e sincronizados (dual-write): o app
// lê os dois formatos, então o deploy do código pode ir antes da
// migração, e um rollback continua lendo os documentos migrados. A
// remoção dos campos legados é uma limpeza futura, depois que a
// migração estiver confirmada em produção.
//
// Padrão da casa (backup → dry-run → conferência → apply →
// confirmação):
//
//   # 1) Dry-run (padrão): mostra o que mudaria, sem gravar nada
//   GOOGLE_APPLICATION_CREDENTIALS=D:/caminho/fora/do/repo/chave.json \
//     node scripts/migrate-money-dates.mjs
//
//   # 2) Conferir a saída: valores convertidos, datas normalizadas
//   #    e casos ambíguos sinalizados (nada ambíguo é convertido).
//
//   # 3) Apply: grava o backup JSON completo ANTES de qualquer
//   #    escrita (caminho fora do repositório, obrigatório)
//   GOOGLE_APPLICATION_CREDENTIALS=D:/caminho/fora/do/repo/chave.json \
//     node scripts/migrate-money-dates.mjs --apply \
//       --backup D:/caminho/fora/do/repo/backup-pre-centavos.json
//
//   # 4) Conferência pós-migração: todos os documentos com campos
//   #    novos consistentes e totais batendo
//   GOOGLE_APPLICATION_CREDENTIALS=D:/caminho/fora/do/repo/chave.json \
//     node scripts/migrate-money-dates.mjs --check
//
// O script é idempotente: documentos já migrados são pulados.
// Casos ambíguos (valor com mais de 2 casas decimais, negativo,
// centavos divergentes do legado, campo ausente) são sinalizados e
// NÃO convertidos — o app continua lendo o formato legado deles.
//
// Datas legadas em meia-noite UTC exata (assinatura de data
// digitada em campo de data) convertem para a data UTC — a data
// digitada — com sinalização: a exibição antiga mostrava o dia
// anterior em Fortaleza pelo bug de fuso.
//
// No emulador:
//   FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 GCLOUD_PROJECT=demo-gre \
//     node scripts/migrate-money-dates.mjs --apply --backup /tmp/b.json

import { writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { applicationDefault, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

// ── Conversões puras (espelham core/application/money e dates) ────

const TIME_ZONE = "America/Fortaleza";

export function reaisToCents(reais) {
  if (typeof reais !== "number" || !Number.isFinite(reais) || reais < 0) {
    return null;
  }
  return Math.round(reais * 100 + 1e-9);
}

export function hasMoreThanTwoDecimals(reais) {
  if (typeof reais !== "number" || !Number.isFinite(reais)) return false;
  return Math.abs(reais * 100 - Math.round(reais * 100)) > 1e-6;
}

export function isValidCents(value) {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

const civilFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function civilDateFromInstant(date) {
  return civilFormatter.format(date);
}

export function isCivilDateString(value) {
  if (typeof value !== "string") return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const [, y, m, d] = match.map(Number);
  if (m < 1 || m > 12 || d < 1) return false;
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return d <= daysInMonth;
}

export function dueDateFor(year, month, dueDay) {
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const day = Math.min(Math.max(dueDay, 1), daysInMonth);
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** O instante é exatamente meia-noite UTC (00:00:00.000Z)? */
export function isUtcMidnight(date) {
  return (
    date.getUTCHours() === 0 &&
    date.getUTCMinutes() === 0 &&
    date.getUTCSeconds() === 0 &&
    date.getUTCMilliseconds() === 0
  );
}

/**
 * Timestamp/Date/string ISO → data civil.
 *
 * Meia-noite UTC exata é a assinatura de uma data digitada num
 * campo de data (`<input type="date">` grava meia-noite UTC): a
 * data digitada é a data UTC, e converter em Fortaleza exibiria o
 * dia anterior (o bug de fuso). Demais instantes convertem em
 * Fortaleza, como no app (core/application/dates/civilDate.ts).
 */
export function toCivilDate(value) {
  if (value == null) return null;
  if (isCivilDateString(value)) return value;
  const date =
    value instanceof Date
      ? value
      : typeof value?.toDate === "function"
        ? value.toDate()
        : typeof value === "string"
          ? new Date(value)
          : null;
  if (!date || Number.isNaN(date.getTime())) return null;
  if (isUtcMidnight(date)) return date.toISOString().slice(0, 10);
  return civilDateFromInstant(date);
}

/**
 * Converte um instante legado para data civil com a sinalização
 * adequada: meia-noite UTC preserva a data digitada (UTC) e
 * sinaliza que a exibição antiga mostrava o dia anterior; fora da
 * meia-noite, divergência UTC×Fortaleza converte para Fortaleza
 * com sinalização.
 */
function planInstantConversion(fieldLabel, instant) {
  const utcDate = instant.toISOString().slice(0, 10);
  const fortalezaDate = civilDateFromInstant(instant);
  if (isUtcMidnight(instant)) {
    return {
      civil: utcDate,
      flag: `${fieldLabel}: timestamp ${instant.toISOString()} é meia-noite UTC (data digitada em campo de data) — preservada a data digitada ${utcDate}; a exibição antiga mostrava ${fortalezaDate} em Fortaleza (dia anterior) pelo bug de fuso`,
    };
  }
  if (utcDate !== fortalezaDate) {
    return {
      civil: fortalezaDate,
      flag: `${fieldLabel}: timestamp ${instant.toISOString()} cai em ${fortalezaDate} em Fortaleza (UTC: ${utcDate}) — convertido para o dia em Fortaleza`,
    };
  }
  return { civil: fortalezaDate, flag: null };
}

function toInstant(value) {
  if (value instanceof Date) return value;
  if (typeof value?.toDate === "function") return value.toDate();
  if (typeof value === "string") {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
}

// ── Planejamento por documento ────────────────────────────────────
//
// Cada planejador devolve:
//   { update: {campo: valor} | null, changes: [textos], flags: [textos] }
// `update` só traz campos novos/convertidos; campos legados nunca
// são apagados nesta migração.

function planMoneyField(data, legacyField, centsField, { required = true } = {}) {
  const changes = [];
  const flags = [];
  const update = {};
  const cents = data[centsField];
  const legacy = data[legacyField];

  if (isValidCents(cents)) {
    if (typeof legacy === "number") {
      const converted = reaisToCents(legacy);
      if (converted !== null && converted !== cents) {
        flags.push(
          `${centsField}=${cents} diverge do legado ${legacyField}=${legacy} (→ ${converted}); mantido o campo em centavos`
        );
      }
    }
    return { update, changes, flags, centsTotal: cents };
  }
  if (cents !== undefined) {
    flags.push(`${centsField} presente mas inválido (${JSON.stringify(cents)})`);
    return { update, changes, flags, centsTotal: null };
  }
  if (legacy === undefined) {
    if (required) flags.push(`${legacyField} ausente e sem ${centsField}`);
    return { update, changes, flags, centsTotal: null };
  }
  if (typeof legacy !== "number" || !Number.isFinite(legacy)) {
    flags.push(`${legacyField} não é número (${JSON.stringify(legacy)})`);
    return { update, changes, flags, centsTotal: null };
  }
  if (legacy < 0) {
    flags.push(`${legacyField} negativo (${legacy}) — revisar manualmente`);
    return { update, changes, flags, centsTotal: null };
  }
  if (hasMoreThanTwoDecimals(legacy)) {
    flags.push(
      `${legacyField}=${legacy} tem mais de 2 casas decimais — revisar manualmente`
    );
    return { update, changes, flags, centsTotal: null };
  }
  const converted = reaisToCents(legacy);
  update[centsField] = converted;
  changes.push(`${legacyField} ${legacy} → ${centsField} ${converted}`);
  return { update, changes, flags, centsTotal: converted };
}

function planCivilField(data, field, { required = true } = {}) {
  const changes = [];
  const flags = [];
  const update = {};
  const value = data[field];

  if (value === undefined || value === null) {
    if (required) flags.push(`${field} ausente`);
    return { update, changes, flags };
  }
  if (isCivilDateString(value)) return { update, changes, flags };

  const instant = toInstant(value);
  if (!instant) {
    flags.push(`${field} em formato não reconhecido (${JSON.stringify(value)})`);
    return { update, changes, flags };
  }
  const { civil, flag } = planInstantConversion(field, instant);
  if (flag) flags.push(flag);
  update[field] = civil;
  changes.push(`${field} ${instant.toISOString()} → "${civil}"`);
  return { update, changes, flags };
}

function planCivilFromLegacy(data, legacyField, civilField) {
  const changes = [];
  const flags = [];
  const update = {};
  const civil = data[civilField];

  if (isCivilDateString(civil)) return { update, changes, flags };
  if (civil !== undefined) {
    flags.push(`${civilField} presente mas inválido (${JSON.stringify(civil)})`);
    return { update, changes, flags };
  }
  const legacy = data[legacyField];
  if (legacy === undefined || legacy === null) return { update, changes, flags };

  const instant = toInstant(legacy);
  if (!instant) {
    flags.push(`${legacyField} em formato não reconhecido`);
    return { update, changes, flags };
  }
  const { civil: converted, flag } = planInstantConversion(
    legacyField,
    instant
  );
  if (flag) flags.push(flag);
  update[civilField] = converted;
  changes.push(`${legacyField} ${instant.toISOString()} → ${civilField} "${converted}"`);
  return { update, changes, flags };
}

export function planStudent(data) {
  const changes = [];
  const flags = [];
  const update = {};
  let centsTotal = null;

  const money = planMoneyField(data, "monthlyPayment", "monthlyPaymentCents");
  Object.assign(update, money.update);
  changes.push(...money.changes);
  flags.push(...money.flags);
  centsTotal = money.centsTotal;

  for (const field of ["birthDate", "supportStartDate"]) {
    const civil = planCivilField(data, field);
    Object.assign(update, civil.update);
    changes.push(...civil.changes);
    flags.push(...civil.flags);
  }

  if (Array.isArray(data.paymentHistory)) {
    let historyChanged = false;
    const nextHistory = data.paymentHistory.map((entry, index) => {
      if (!entry || typeof entry !== "object") return entry;
      const next = { ...entry };
      const moneyEntry = planMoneyField(entry, "value", "valueCents", {
        required: false,
      });
      Object.assign(next, moneyEntry.update);
      if (Object.keys(moneyEntry.update).length > 0) historyChanged = true;
      changes.push(
        ...moneyEntry.changes.map((c) => `paymentHistory[${index}]: ${c}`)
      );
      flags.push(
        ...moneyEntry.flags.map((f) => `paymentHistory[${index}]: ${f}`)
      );
      const civilEntry = planCivilField(entry, "date", { required: false });
      Object.assign(next, civilEntry.update);
      if (Object.keys(civilEntry.update).length > 0) historyChanged = true;
      changes.push(
        ...civilEntry.changes.map((c) => `paymentHistory[${index}]: ${c}`)
      );
      flags.push(
        ...civilEntry.flags.map((f) => `paymentHistory[${index}]: ${f}`)
      );
      return next;
    });
    if (historyChanged) update.paymentHistory = nextHistory;
  }

  return { update, changes, flags, centsTotal };
}

export function planMonthlyPayment(data) {
  const changes = [];
  const flags = [];
  const notes = [];
  const update = {};
  let centsTotal = null;

  const expected = planMoneyField(data, "expectedValue", "expectedValueCents");
  Object.assign(update, expected.update);
  changes.push(...expected.changes);
  flags.push(...expected.flags);
  centsTotal = expected.centsTotal;

  const paid = planMoneyField(data, "paidValue", "paidValueCents", {
    required: false,
  });
  Object.assign(update, paid.update);
  changes.push(...paid.changes);
  flags.push(...paid.flags);

  const { month, year, dueDay } = data;
  if (
    Number.isInteger(month) &&
    month >= 1 &&
    month <= 12 &&
    Number.isInteger(year) &&
    Number.isInteger(dueDay) &&
    dueDay >= 1 &&
    dueDay <= 31
  ) {
    const dueDate = dueDateFor(year, month, dueDay);
    const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
    if (data.dueDate !== dueDate) {
      update.dueDate = dueDate;
      changes.push(`dueDate → "${dueDate}" (de month/year/dueDay)`);
      if (dueDay > daysInMonth) {
        flags.push(
          `dueDay ${dueDay} não existe em ${String(month).padStart(2, "0")}/${year} — vencimento ajustado para ${dueDate}`
        );
      }
    } else if (dueDay > daysInMonth) {
      // Já migrado: o clamp é um fato permanente do documento, não
      // uma pendência — vira nota informativa, não sinalização.
      notes.push(
        `dueDay ${dueDay} ajustado para ${dueDate} (clamp de fim de mês)`
      );
    }
  } else {
    flags.push("month/year/dueDay ausentes ou inválidos — dueDate não gerado");
  }

  for (const [legacyField, civilField] of [
    ["paidAt", "paidAtDate"],
    ["overdueSince", "overdueSinceDate"],
  ]) {
    const civil = planCivilFromLegacy(data, legacyField, civilField);
    Object.assign(update, civil.update);
    changes.push(...civil.changes);
    flags.push(...civil.flags);
  }

  return { update, changes, flags, notes, centsTotal };
}

export function planTransaction(data) {
  const changes = [];
  const flags = [];
  const update = {};

  const money = planMoneyField(data, "value", "valueCents");
  Object.assign(update, money.update);
  changes.push(...money.changes);
  flags.push(...money.flags);

  const civil = planCivilField(data, "date");
  Object.assign(update, civil.update);
  changes.push(...civil.changes);
  flags.push(...civil.flags);

  return { update, changes, flags, centsTotal: money.centsTotal };
}

export const COLLECTION_PLANNERS = {
  students: planStudent,
  monthlyPayments: planMonthlyPayment,
  repositories: planTransaction,
};

// ── Backup ────────────────────────────────────────────────────────

function serializeForBackup(value) {
  if (value instanceof Date) return { __timestamp: value.toISOString() };
  if (typeof value?.toDate === "function") {
    return { __timestamp: value.toDate().toISOString() };
  }
  if (Array.isArray(value)) return value.map(serializeForBackup);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, serializeForBackup(v)])
    );
  }
  return value;
}

// ── Execução ──────────────────────────────────────────────────────

function parseArgs(argv) {
  const args = { apply: false, check: false, backup: null };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--apply") args.apply = true;
    else if (argv[i] === "--check") args.check = true;
    else if (argv[i] === "--backup") args.backup = argv[i + 1] ?? null;
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const usingEmulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST);

  if (args.apply && args.check) {
    console.error("Use --apply OU --check, não os dois.");
    process.exit(2);
  }
  if (args.apply) {
    if (!args.backup) {
      console.error(
        "--apply exige --backup <caminho fora do repositório> (backup JSON completo antes de qualquer escrita)."
      );
      process.exit(2);
    }
    const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
    const backupPath = resolve(args.backup);
    if (backupPath.startsWith(repoRoot)) {
      console.error(
        `Backup recusado: ${backupPath} está dentro do repositório. Use um caminho fora do repo.`
      );
      process.exit(2);
    }
  }

  initializeApp(
    usingEmulator
      ? { projectId: process.env.GCLOUD_PROJECT ?? "demo-gre" }
      : { credential: applicationDefault() }
  );
  const db = getFirestore();

  const mode = args.check ? "check" : args.apply ? "apply" : "dry-run";
  console.log(
    `Migração centavos/datas civis — modo: ${mode}${usingEmulator ? " (emulador)" : ""}\n`
  );

  // Leitura completa primeiro (backup e planejamento usam o mesmo retrato).
  const collectionsData = {};
  for (const name of Object.keys(COLLECTION_PLANNERS)) {
    const snapshot = await db.collection(name).get();
    collectionsData[name] = snapshot.docs.map((doc) => ({
      id: doc.id,
      ref: doc.ref,
      data: doc.data(),
    }));
  }

  if (args.apply) {
    const backup = {
      generatedAt: new Date().toISOString(),
      project: usingEmulator
        ? (process.env.GCLOUD_PROJECT ?? "demo-gre")
        : "producao (GOOGLE_APPLICATION_CREDENTIALS)",
      collections: Object.fromEntries(
        Object.entries(collectionsData).map(([name, docs]) => [
          name,
          Object.fromEntries(
            docs.map((d) => [d.id, serializeForBackup(d.data)])
          ),
        ])
      ),
    };
    writeFileSync(resolve(args.backup), JSON.stringify(backup, null, 2));
    console.log(`Backup gravado em ${resolve(args.backup)}\n`);
  }

  let totalChanges = 0;
  let totalFlags = 0;
  let problems = 0;
  const writes = [];

  for (const [name, planner] of Object.entries(COLLECTION_PLANNERS)) {
    const docs = collectionsData[name];
    let changedDocs = 0;
    let totalBefore = 0;
    let totalAfter = 0;
    let countedBefore = 0;
    let countedAfter = 0;

    console.log(`== ${name}: ${docs.length} documento(s) ==`);
    for (const { id, ref, data } of docs) {
      const plan = planner(data);
      const hasChanges = Object.keys(plan.update).length > 0;

      if (plan.centsTotal !== null) {
        totalAfter += plan.centsTotal;
        countedAfter += 1;
      }
      // Total "antes": derivado do legado quando ele existe.
      const legacyField =
        name === "students"
          ? "monthlyPayment"
          : name === "monthlyPayments"
            ? "expectedValue"
            : "value";
      const legacyCents = reaisToCents(data[legacyField]);
      if (legacyCents !== null) {
        totalBefore += legacyCents;
        countedBefore += 1;
      }

      if (hasChanges || plan.flags.length > 0 || (plan.notes?.length ?? 0) > 0) {
        console.log(` - ${name}/${id}`);
        for (const change of plan.changes) console.log(`     • ${change}`);
        for (const flag of plan.flags) console.log(`     ⚠ ${flag}`);
        for (const note of plan.notes ?? []) console.log(`     ℹ ${note}`);
      }
      if (hasChanges) {
        changedDocs += 1;
        totalChanges += plan.changes.length;
        writes.push({ ref, update: plan.update });
      }
      totalFlags += plan.flags.length;
      if (args.check && (hasChanges || plan.flags.length > 0)) problems += 1;
      // Notas (ex.: clamp já aplicado) não são pendências.
    }

    console.log(
      `   ${changedDocs} documento(s) ${args.check ? "pendente(s)" : "a alterar"}; total monetário principal: antes ${totalBefore} centavos (${countedBefore} doc(s) com legado) → depois ${totalAfter} centavos (${countedAfter} doc(s) com centavos).`
    );
    if (countedBefore > 0 && countedAfter >= countedBefore && totalBefore !== totalAfter) {
      console.log(
        "   ⚠ Totais antes/depois divergem — confira os casos sinalizados acima."
      );
      if (args.check) problems += 1;
    }
    console.log("");
  }

  if (args.check) {
    if (problems === 0) {
      console.log(
        "Conferência OK: todos os documentos têm campos em centavos/datas civis consistentes e os totais batem."
      );
      process.exit(0);
    }
    console.log(
      `Conferência encontrou ${problems} documento(s) pendente(s)/sinalizado(s). Rode o dry-run para detalhar.`
    );
    process.exit(1);
  }

  if (!args.apply) {
    console.log(
      `Dry-run: ${writes.length} documento(s) seriam alterados (${totalChanges} mudança(s)), ${totalFlags} caso(s) sinalizado(s). Nada foi gravado.`
    );
    console.log(
      "Depois de conferir, rode com --apply --backup <caminho fora do repo>."
    );
    process.exit(0);
  }

  const batchSize = 400;
  for (let i = 0; i < writes.length; i += batchSize) {
    const batch = db.batch();
    for (const { ref, update } of writes.slice(i, i + batchSize)) {
      batch.update(ref, update);
    }
    await batch.commit();
  }
  console.log(
    `Migração aplicada: ${writes.length} documento(s) atualizado(s), ${totalFlags} caso(s) sinalizado(s) para revisão manual.`
  );
  console.log("Agora rode com --check para a conferência pós-migração.");
}

const isMain =
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main().catch((error) => {
    console.error("Falha na migração:", error);
    process.exit(1);
  });
}
