// Verificação integrada da reconciliação contratos × financeiro ×
// portal no emulador: contrato de 6 meses limitando o financeiro,
// documento com multa percentual configurada, renovação e portal
// mostrando só o período do contrato.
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
const OUT = path.join(__dirname, "..", "..", "screenshots-reconciliacao");
const BASE = "http://127.0.0.1:3300";
const SERVER_LOG = process.env.PORTAL_SERVER_LOG ?? "/tmp/gre-reconciliacao-server.log";
fs.mkdirSync(OUT, { recursive: true });

const trail = [];
const failures = [];
const log = (s) => {
  trail.push(s);
  console.log(s);
};
const check = (name, ok, detail = "") => {
  log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures.push(name);
};

const browser = await chromium.launch({ executablePath: EXE });
const context = await browser.newContext({
  viewport: { width: 1280, height: 900 },
});
const page = await context.newPage();

let scenario = "inicio";
const consoleErrors = [];
page.on("console", (m) => {
  if (m.type() === "error") consoleErrors.push({ scenario, text: m.text() });
});
page.on("pageerror", (e) =>
  consoleErrors.push({ scenario, text: String(e) })
);

async function shot(name) {
  await page.screenshot({ path: path.join(OUT, name), fullPage: true });
}
async function bodyText() {
  const raw = await page.evaluate(() => document.body.innerText);
  return raw.replace(/\u00A0/g, " ");
}
async function openStudentDetails(name) {
  await page.evaluate((studentName) => {
    const buttons = [...document.querySelectorAll("button")].filter(
      (b) => b.textContent.trim() === "Ver detalhes"
    );
    const target = buttons.find((b) => {
      let el = b.parentElement;
      for (let i = 0; i < 12 && el; i++) {
        const count = [...el.querySelectorAll("button")].filter(
          (x) => x.textContent.trim() === "Ver detalhes"
        ).length;
        if (count !== 1) return false;
        if (el.textContent.includes(studentName)) return true;
        el = el.parentElement;
      }
      return false;
    });
    target?.click();
  }, name);
  await page.waitForTimeout(900);
}

// ── Login ────────────────────────────────────────────────────────────────
scenario = "login";
await page.goto(BASE + "/login", { waitUntil: "domcontentloaded" });
await page.fill("#field-email", "contratos@demo.local");
await page.fill("#field-password", "senha-demo-123");
await page.click('button[type="submit"]');
await page.waitForURL("**/dashboard", { timeout: 20000 });
await page.waitForTimeout(1200);

// ── Financeiro: julho/2027 fora do contrato da Ana ──────────────────────
scenario = "financeiro";
await page.goto(BASE + "/dashboard/finans", { waitUntil: "domcontentloaded" });
await page.waitForTimeout(1800);
let text = await bodyText();
check(
  "financeiro mostra a multa percentual configurada",
  /2%|2,00%/.test(text),
  text.slice(0, 200)
);
for (let i = 0; i < 7; i++) {
  await page.getByRole("button", { name: "Mês seguinte" }).click();
  await page.waitForTimeout(500);
}
await page.waitForTimeout(1200);
text = await bodyText();
check(
  "julho/2027: Ana na seção fora do contrato",
  text.includes("Fora do período do contrato") &&
    text.includes("Ana Beatriz Demo")
);
await shot("01-financeiro-fora-do-contrato.png");

// ── Contrato da Ana com multa de 2% ─────────────────────────────────────
scenario = "doc-contrato";
await page.goto(BASE + "/dashboard/student/aluna-ana/documentos?doc=contrato", {
  waitUntil: "domcontentloaded",
});
await page.waitForTimeout(1800);
text = await bodyText();
check(
  "contrato cita multa de 2% (configuração financeira)",
  text.includes("2%") && text.includes("12 de junho de 2027")
);
check(
  "contrato não cita a multa histórica de R$ 20,00",
  !text.includes("R$ 20,00 por mês corrido")
);
await shot("02-doc-contrato-multa-percentual.png");

// ── Notificação do Bruno com valores percentuais ────────────────────────
scenario = "doc-notificacao";
await page.goto(
  BASE + "/dashboard/student/aluno-bruno/documentos?doc=notificacao-inadimplencia",
  { waitUntil: "domcontentloaded" }
);
await page.waitForTimeout(1800);
text = await bodyText();
check(
  "notificação lista outubro e novembro com multa de 2%",
  /outubro de 2026/i.test(text) &&
    /novembro de 2026/i.test(text) &&
    text.includes("2%")
);
await shot("03-doc-notificacao-percentual.png");

// ── Renovar a Carla ──────────────────────────────────────────────────────
scenario = "renovar-carla";
await page.goto(BASE + "/dashboard/student", { waitUntil: "domcontentloaded" });
await page.waitForTimeout(1500);
await openStudentDetails("Carla Demo");
await page.getByRole("tab", { name: /Contrato/ }).click();
await page.waitForTimeout(500);
await page.getByRole("button", { name: "Renovar" }).click();
await page.waitForTimeout(400);
await page.getByRole("button", { name: "Confirmar renovação" }).click();
await page.waitForTimeout(1800);
text = await bodyText();
check(
  "renovação da Carla registra novo término",
  text.includes("12/06/2027") && text.includes("Histórico de renovações")
);
await shot("04-carla-renovada.png");

// ── Detalhe da Ana: abas Documentos e portal coexistem ──────────────────
scenario = "ana-detalhe";
await page.goto(BASE + "/dashboard/student", { waitUntil: "domcontentloaded" });
await page.waitForTimeout(1500);
await openStudentDetails("Ana Beatriz Demo");
await page.getByRole("tab", { name: /Documentos/ }).click();
await page.waitForTimeout(800);
text = await bodyText();
check(
  "aba Documentos lista os documentos",
  text.includes("Ficha de anamnese") && text.includes("Recibos de pagamento")
);
await page.getByRole("tab", { name: /Dados/ }).click();
await page.waitForTimeout(800);
await page
  .waitForSelector("text=Área do responsável", { timeout: 15000 })
  .catch(() => null);
text = await bodyText();
check(
  "seção Área do responsável presente no detalhe",
  /Área do [Rr]esponsável/.test(text),
  text.slice(text.indexOf("Área"), text.indexOf("Área") + 120)
);
await shot("05-ana-detalhe-portal.png");

// ── Portal da Ana: só o período do contrato ─────────────────────────────
scenario = "portal";
await page.goto(BASE + "/portal", { waitUntil: "domcontentloaded" });
await page.waitForSelector("#portal-email", { timeout: 20000 });
await page.fill("#portal-email", "responsavel@demo.local");
await page.click('button[type="submit"]');
await page.waitForSelector("text=Pedido recebido", { timeout: 15000 });

let link = null;
for (let i = 0; i < 20 && !link; i++) {
  const content = fs.existsSync(SERVER_LOG)
    ? fs.readFileSync(SERVER_LOG, "utf8")
    : "";
  const matches = [...content.matchAll(/\/portal\/acesso\?token=([A-Za-z0-9._-]+)/g)];
  if (matches.length > 0) link = `${BASE}/portal/acesso?token=${matches[matches.length - 1][1]}`;
  else await new Promise((r) => setTimeout(r, 500));
}
check("link mágico do portal gerado", Boolean(link));
if (!link) throw new Error("link do portal não foi gerado");

await page.goto(link, { waitUntil: "domcontentloaded" });
await page.click('button[type="submit"]');
await page.waitForSelector("text=Ana Beatriz Demo", { timeout: 15000 });
await page.click("text=Ana Beatriz Demo");
await page.waitForTimeout(1800);
text = await bodyText();
check(
  "portal mostra contrato vigente até 12/06/2027",
  text.includes("12/06/2027") || text.includes("12 de junho de 2027")
);
check(
  "portal lista junho/2027 (dentro do contrato)",
  /Junho\/2027/.test(text)
);
check(
  "portal NÃO lista julho/2027 (fora do contrato)",
  !/Julho\/2027/.test(text)
);
await shot("06-portal-ana.png");

// ── Erros de console ─────────────────────────────────────────────────────
const realErrors = consoleErrors.filter(
  (e) => !/favicon|Download the React DevTools/.test(e.text)
);
check(
  "sem erros de console",
  realErrors.length === 0,
  JSON.stringify(realErrors).slice(0, 400)
);

await browser.close();
log("");
log(`Total: ${trail.filter((l) => l.startsWith("PASS")).length} PASS, ${failures.length} FAIL`);
if (failures.length) log(`Falhas: ${failures.join("; ")}`);
fs.writeFileSync(path.join(OUT, "verificacao.txt"), trail.join("\n") + "\n");
process.exit(failures.length ? 1 : 0);
