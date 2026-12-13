// Verificação ponta a ponta do pacote LGPD no emulador.
// Pré-requisitos: emuladores (auth+firestore) rodando, seed-lgpd.mjs
// executado e o servidor Next no ar com FIRESTORE_EMULATOR_HOST e
// FIREBASE_AUTH_EMULATOR_HOST apontando para os emuladores.
// Uso local apenas — nunca em produção.
import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { getAuth } from "firebase-admin/auth";

process.env.FIRESTORE_EMULATOR_HOST = "127.0.0.1:8080";
process.env.FIREBASE_AUTH_EMULATOR_HOST = "127.0.0.1:9099";

const BASE = process.env.GRE_BASE_URL ?? "http://127.0.0.1:3000";
const AUTH_EMULATOR = "http://127.0.0.1:9099";

const app = initializeApp({ projectId: "demo-gre" });
const db = getFirestore(app);
const auth = getAuth(app);

let failures = 0;
function check(label, ok, extra = "") {
  console.log(`${ok ? "OK  " : "FALHA"} ${label}${extra ? ` — ${extra}` : ""}`);
  if (!ok) failures += 1;
}

async function signIn(email) {
  const res = await fetch(
    `${AUTH_EMULATOR}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password: "senha-demo-123", returnSecureToken: true }),
    }
  );
  const data = await res.json();
  return data.idToken;
}

async function countWhere(collectionName, uid) {
  const snap = await db
    .collection(collectionName)
    .where("userId", "==", uid)
    .get();
  return snap.size;
}

// 1. Página pública de privacidade sem login
{
  const res = await fetch(`${BASE}/privacidade`);
  const html = await res.text();
  check("GET /privacidade sem login retorna 200", res.status === 200);
  check("página cita a LGPD e a versão", html.includes("LGPD") && html.includes("2026-12-13"));
}

const uidA = (await auth.getUserByEmail("professora-a@demo.local")).uid;
const uidB = (await auth.getUserByEmail("professora-b@demo.local")).uid;
const tokenA = await signIn("professora-a@demo.local");

// 2. Sem token → 401
{
  const res = await fetch(`${BASE}/api/account/delete`, { method: "POST" });
  check("POST /api/account/delete sem token → 401", res.status === 401);
}

// 3. Token de A tentando excluir B (uid no corpo) → 403
{
  const res = await fetch(`${BASE}/api/account/delete`, {
    method: "POST",
    headers: { Authorization: `Bearer ${tokenA}`, "Content-Type": "application/json" },
    body: JSON.stringify({ uid: uidB }),
  });
  check("token de A com uid de B → 403", res.status === 403);
  check("dados de B intactos após o 403", (await countWhere("students", uidB)) === 1);
}

// 4. Exclusão da conta A
{
  const res = await fetch(`${BASE}/api/account/delete`, {
    method: "POST",
    headers: { Authorization: `Bearer ${tokenA}`, "Content-Type": "application/json" },
    body: JSON.stringify({}),
  });
  const data = await res.json().catch(() => ({}));
  check("exclusão da conta A → 200", res.status === 200, JSON.stringify(data.deletedByCollection ?? data));
  check("contagem reporta 1 aluno apagado", data.deletedByCollection?.students === 1);
}

// 5. Nada de A restou; B intacta
for (const col of ["students", "class", "repositories", "notes", "monthlyPayments"]) {
  check(`${col}: 0 documentos de A`, (await countWhere(col, uidA)) === 0);
  check(`${col}: documentos de B intactos`, (await countWhere(col, uidB)) === 1);
}
check("perfil users/A apagado", !(await db.collection("users").doc(uidA).get()).exists);
check("whatsappSettings/A apagado", !(await db.collection("whatsappSettings").doc(uidA).get()).exists);
check("perfil users/B intacto", (await db.collection("users").doc(uidB).get()).exists);

let authADeleted = false;
try {
  await auth.getUser(uidA);
} catch {
  authADeleted = true;
}
check("usuário do Auth de A apagado", authADeleted);
check("usuário do Auth de B intacto", Boolean(await auth.getUser(uidB).catch(() => null)));

// 6. Token antigo de A não funciona mais (usuário apagado → 401)
{
  const res = await fetch(`${BASE}/api/account/delete`, {
    method: "POST",
    headers: { Authorization: `Bearer ${tokenA}`, "Content-Type": "application/json" },
    body: JSON.stringify({}),
  });
  check("token de conta excluída → 401", res.status === 401, `status ${res.status}`);
}

console.log(failures === 0 ? "\nTODAS AS VERIFICAÇÕES PASSARAM" : `\n${failures} VERIFICAÇÃO(ÕES) FALHARAM`);
process.exit(failures === 0 ? 0 : 1);
