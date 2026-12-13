// Verificação da Área do Responsável no emulador (feat/area-responsavel).
// Fluxo: pedir link (capturado do log do provedor console) → entrar →
// navegar pagamentos/relatórios/documentos/recibo → tentar outro aluno
// (403) → revogar pela API da escola → sessão cortada.
// Screenshots mobile (390px) em ../../screenshots-portal/.
import { createRequire } from "module";
const require = createRequire(
  "/home/hatch/workspace/finansflow-audit/repo/package.json"
);
const { chromium } = require("playwright-core");
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const EXE =
  process.env.HOME +
  "/.cache/ms-playwright/chromium_headless_shell-1200/chrome-headless-shell-linux64/chrome-headless-shell";
const OUT = path.join(__dirname, "..", "..", "screenshots-portal");
const BASE = process.env.PORTAL_BASE ?? "http://127.0.0.1:3300";
const SERVER_LOG = process.env.PORTAL_SERVER_LOG ?? "/tmp/portal-server.log";
fs.mkdirSync(OUT, { recursive: true });

const failures = [];
const log = (s) => console.log(s);
const check = (name, ok, detail = "") => {
  log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures.push(name);
};

const browser = await chromium.launch({ executablePath: EXE });
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
});
const page = await context.newPage();
const consoleErrors = [];
page.on("console", (m) => {
  if (m.type() === "error") consoleErrors.push(m.text());
});
page.on("pageerror", (e) => consoleErrors.push(String(e)));

// 1) Tela de entrada e pedido de link com e-mail inexistente (genérico).
await page.goto(`${BASE}/portal`, { waitUntil: "networkidle" });
await page.screenshot({ path: path.join(OUT, "01-entrada.png") });
await page.fill("#portal-email", "ninguem@demo.local");
await page.click('button[type="submit"]');
await page.waitForSelector("text=Pedido recebido", { timeout: 15000 });
check("e-mail inexistente recebe resposta genérica", true);

// 2) Pedido com o e-mail da mãe (habilitada) — captura o link do log.
await page.click("text=Pedir outro link");
await page.fill("#portal-email", "mae@demo.local");
await page.click('button[type="submit"]');
await page.waitForSelector("text=Pedido recebido", { timeout: 15000 });

let link = null;
for (let i = 0; i < 20 && !link; i++) {
  const content = fs.existsSync(SERVER_LOG)
    ? fs.readFileSync(SERVER_LOG, "utf8")
    : "";
  const matches = [...content.matchAll(/\/portal\/acesso\?token=([A-Za-z0-9_-]+)/g)];
  if (matches.length > 0) link = `${BASE}/portal/acesso?token=${matches[matches.length - 1][1]}`;
  else await new Promise((r) => setTimeout(r, 500));
}
check("link mágico gerado e enviado (provedor console)", Boolean(link));

// 3) Simular o pré-carregamento de apps de mensagens: GETs no link
// não podem consumir o token — a resposta é a página de confirmação.
const prefetch = await page.evaluate(async (url) => {
  const statuses = [];
  let html = "";
  for (let i = 0; i < 2; i++) {
    const res = await fetch(url);
    statuses.push(res.status);
    html = await res.text();
  }
  return { statuses, html };
}, link);
check(
  "prefetch (GET) não consome o token e mostra a confirmação",
  prefetch.statuses.every((s) => s === 200) && prefetch.html.includes("Entrar"),
  prefetch.statuses.join(",")
);

// 4) Abrir o link → página de confirmação → Entrar → sessão → início.
await page.goto(link, { waitUntil: "networkidle" });
check(
  "link abre a página de confirmação",
  page.url().includes("/portal/acesso"),
  page.url()
);
await page.screenshot({ path: path.join(OUT, "02-confirmacao.png") });
await page.click('button[type="submit"]');
await page.waitForURL("**/portal/inicio", { timeout: 15000 });
check("Entrar redireciona para /portal/inicio", page.url().includes("/portal/inicio"), page.url());
await page.waitForSelector("text=Aluno Portal Um", { timeout: 15000 });
check("início lista o aluno vinculado", true);
await page.screenshot({ path: path.join(OUT, "03-inicio.png") });

// 5) Reusar o mesmo token (POST) → recusado (uso único). O fetch
// segue o redirecionamento e a URL final deve ser a tela de
// entrada com aviso.
const reuse = await page.evaluate(async (url) => {
  const token = new URL(url).searchParams.get("token");
  const form = new FormData();
  form.set("token", token ?? "");
  const res = await fetch("/portal/acesso", { method: "POST", body: form });
  return res.url;
}, link);
check("token reutilizado é recusado", reuse.includes("erro=link"), reuse);

// 6) Página do aluno: pagamentos, multa, comunicados e relatório.
await page.click("text=Aluno Portal Um");
await page.waitForSelector("text=Pagamentos", { timeout: 15000 });
const bodyText = await page.textContent("body");
check("mostra mensalidade paga de outubro", bodyText.includes("Outubro/2026") && bodyText.includes("Pago"));
check("mostra atraso de novembro com valor atualizado", bodyText.includes("Novembro/2026") && bodyText.includes("160"));
check("mostra comunicado da turma", bodyText.includes("Recesso de fim de ano"));
check("mostra relatório do aluno", bodyText.includes("Relatório de dezembro"));
check("não expõe dados de saúde", !/alergia|medicamento/i.test(bodyText));
await page.screenshot({ path: path.join(OUT, "04-aluno.png"), fullPage: true });

// 7) Recibo da mensalidade paga.
await page.click("text=Recibo");
await page.waitForSelector("text=Recibo de pagamento", { timeout: 15000 });
const receiptText = await page.textContent("body");
check("recibo traz valor e competência", receiptText.includes("120") && receiptText.includes("outubro de 2026"));
await page.screenshot({ path: path.join(OUT, "05-recibo.png") });

// 8) Documentos: contrato + cronograma.
await page.goto(`${BASE}/portal/aluno/aluno-portal-1/documentos`, { waitUntil: "networkidle" });
await page.waitForSelector("text=Cronograma de parcelas", { timeout: 15000 });
check("documentos mostram contrato e cronograma", true);
await page.screenshot({ path: path.join(OUT, "06-documentos.png"), fullPage: true });

// 9) Tentar acessar o aluno 2 (não vinculado) → 403.
const forbidden = await page.evaluate(async () => {
  const res = await fetch("/api/portal/students/aluno-portal-2");
  return res.status;
});
check("outro aluno retorna 403", forbidden === 403, `status ${forbidden}`);

// 10) Revogar pela API da escola (login da professora) → sessão cortada.
const authRes = await fetch(
  "http://127.0.0.1:9299/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=dummy",
  {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email: "professora@demo.local",
      password: "senha-demo-123",
      returnSecureToken: true,
    }),
  }
);
const authData = await authRes.json();
check("login da professora no emulador", Boolean(authData.idToken));
const revokeRes = await fetch(`${BASE}/api/portal/admin/students/aluno-portal-1`, {
  method: "POST",
  headers: {
    Authorization: `Bearer ${authData.idToken}`,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({ action: "revoke" }),
});
check("revogação pela escola funciona", revokeRes.ok, `status ${revokeRes.status}`);

const afterRevoke = await page.evaluate(async () => {
  const res = await fetch("/api/portal/me");
  return res.status;
});
check("sessão cortada após revogação (401)", afterRevoke === 401, `status ${afterRevoke}`);

// 11) Gestão pela escola: status reflete último acesso e auditoria.
const statusRes = await fetch(`${BASE}/api/portal/admin/students/aluno-portal-1`, {
  headers: { Authorization: `Bearer ${authData.idToken}` },
});
const statusData = await statusRes.json();
check("último acesso registrado", Boolean(statusData.lastAccessAt));
check("auditoria tem acessos recentes", Array.isArray(statusData.recentAccess) && statusData.recentAccess.length > 0);

const relevantErrors = consoleErrors.filter(
  (e) =>
    !e.includes("favicon") && !e.includes("401") && !e.includes("403")
);
check("sem erros de console relevantes", relevantErrors.length === 0, relevantErrors.slice(0, 3).join(" | "));

await browser.close();
fs.writeFileSync(
  path.join(OUT, "verificacao.txt"),
  `Falhas: ${failures.length === 0 ? "nenhuma" : failures.join(", ")}\n`
);
log(failures.length === 0 ? "TODAS AS VERIFICAÇÕES PASSARAM" : `FALHAS: ${failures.join(", ")}`);
process.exit(failures.length === 0 ? 0 : 1);
