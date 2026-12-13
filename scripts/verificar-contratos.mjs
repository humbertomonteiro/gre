// Verificação de contratos e documentos no emulador
// (feat/contratos-documentos). Screenshots + checagens de fluxo.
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
const OUT = path.join(__dirname, "..", "..", "screenshots-contratos");
const BASE = "http://127.0.0.1:3300";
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
  return raw.replace(/\u00a0/g, " ");
}

async function openStudentDetails(name) {
  await page.evaluate((studentName) => {
    const buttons = [...document.querySelectorAll("button")].filter(
      (b) => b.textContent.trim() === "Ver detalhes"
    );
    const target = buttons.find((b) => {
      // Sobe pelo card enquanto houver um único "Ver detalhes" no
      // ancestral; o nome precisa estar dentro desse card.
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
await page.waitForFunction(
  () => document.body.innerText.includes("contratos vencendo ou vencidos") || document.body.innerText.includes("Total de Alunos"),
  { timeout: 20000 }
);
await page.waitForTimeout(800);

// ── Dashboard: aviso de contrato vencido ────────────────────────────────
scenario = "dashboard";
let text = await bodyText();
check("dashboard avisa contrato vencido da Carla", text.includes("Carla Demo") && text.includes("vencido"));
await shot("01-dashboard.png");

// ── Dados da Escola ──────────────────────────────────────────────────────
scenario = "escola";
await page.goto(BASE + "/dashboard/escola", { waitUntil: "domcontentloaded" });
await page.waitForTimeout(1500);
const schoolNameValue = await page.evaluate(
  () => document.querySelector("#field-schoolName")?.value ?? ""
);
check("escola configurada aparece", schoolNameValue.includes("Formando Futuros"), schoolNameValue);
await shot("02-escola.png");

// ── Lista de alunos: selos de contrato ───────────────────────────────────
scenario = "alunos";
await page.goto(BASE + "/dashboard/student", { waitUntil: "domcontentloaded" });
await page.waitForTimeout(1500);
text = await bodyText();
check("lista mostra selo Contrato vencido", text.includes("Contrato vencido"));
await shot("03-alunos.png");

// ── Detalhe da Ana: aba Contrato ─────────────────────────────────────────
scenario = "ana-contrato";
await page.getByRole("button", { name: "Ver detalhes" }).first().click();
await page.waitForTimeout(800);
await page.getByRole("tab", { name: /Contrato/ }).click();
await page.waitForTimeout(600);
text = await bodyText();
check("aba Contrato mostra término 12/06/2027", text.includes("12/06/2027"));
check("aba Contrato mostra duração 6 meses", text.includes("6 meses"));
await shot("04-ana-contrato.png");

// ── Aba Documentos ───────────────────────────────────────────────────────
scenario = "ana-documentos";
await page.getByRole("tab", { name: /Documentos/ }).click();
await page.waitForTimeout(800);
text = await bodyText();
check("aba Documentos lista os 8 documentos", text.includes("Ficha de anamnese") && text.includes("Recibos de pagamento"));
await shot("05-ana-documentos.png");

// ── Contrato imprimível ──────────────────────────────────────────────────
scenario = "doc-contrato";
await page.goto(BASE + "/dashboard/student/aluna-ana/documentos?doc=contrato", { waitUntil: "domcontentloaded" });
await page.waitForTimeout(1500);
text = await bodyText();
check("contrato cita a escola e o período", text.includes("Formando Futuros") && text.includes("12 de junho de 2027"));
check("contrato cita a multa vigente", text.includes("R$ 20,00 por mês corrido de atraso"));
await shot("06-doc-contrato.png");

// ── Matrícula e anamnese ─────────────────────────────────────────────────
scenario = "doc-matricula";
await page.goto(BASE + "/dashboard/student/aluna-ana/documentos?doc=matricula", { waitUntil: "domcontentloaded" });
await page.waitForTimeout(1200);
text = await bodyText();
check("matrícula traz turma e contrato", text.includes("Turma da Tarde") && text.includes("6 meses"));
await shot("07-doc-matricula.png");

scenario = "doc-anamnese";
await page.goto(BASE + "/dashboard/student/aluna-ana/documentos?doc=anamnese", { waitUntil: "domcontentloaded" });
await page.waitForTimeout(1200);
text = await bodyText();
check("anamnese traz alergia cadastrada", text.includes("Amendoim"));
await shot("08-doc-anamnese.png");

// ── Permissão de saída com pessoas autorizadas ───────────────────────────
scenario = "doc-permissao";
await page.goto(BASE + "/dashboard/student/aluna-ana/documentos?doc=permissao-saida", { waitUntil: "domcontentloaded" });
await page.waitForTimeout(1200);
await page.fill("#field-authorizedPersons", "Maria Demo (avó)\nJoão Demo (tio)");
await page.fill("#field-pickupValidity", "durante o ano letivo de 2027");
await page.waitForTimeout(400);
text = await bodyText();
check("permissão lista pessoas autorizadas", text.includes("Maria Demo (avó)") && text.includes("João Demo (tio)"));
await shot("09-doc-permissao.png");

// ── Recibo da Ana ────────────────────────────────────────────────────────
scenario = "doc-recibo";
await page.goto(BASE + "/dashboard/student/aluna-ana/documentos?doc=recibo", { waitUntil: "domcontentloaded" });
await page.waitForTimeout(1500);
text = await bodyText();
check("recibo traz valor por extenso", text.includes("duzentos reais"));
check("recibo traz a forma de pagamento (Pix)", text.includes("Pix"));
await shot("10-doc-recibo.png");

// ── Notificação do Bruno ─────────────────────────────────────────────────
scenario = "doc-notificacao";
await page.goto(BASE + "/dashboard/student/aluno-bruno/documentos?doc=notificacao-inadimplencia", { waitUntil: "domcontentloaded" });
await page.waitForTimeout(1500);
text = await bodyText();
check("notificação lista outubro e novembro", /outubro de 2026/i.test(text) && /novembro de 2026/i.test(text));
await shot("11-doc-notificacao.png");

// ── Financeiro: fora do contrato e WhatsApp ──────────────────────────────
scenario = "financeiro";
await page.goto(BASE + "/dashboard/finans", { waitUntil: "domcontentloaded" });
await page.waitForTimeout(1800);
text = await bodyText();
check("financeiro avisa contrato vencido", text.includes("Carla Demo") && text.includes("vencido em"));
const waHref = await page.evaluate(() => {
  const links = [...document.querySelectorAll('a[href*="wa.me"]')];
  return links.map((a) => a.getAttribute("href"));
});
check(
  "botão WhatsApp com número normalizado",
  waHref.some((h) => h.includes("wa.me/5585999990002")),
  waHref.join(" | ").slice(0, 200)
);
check(
  "mensagem de atraso com competência e valor",
  waHref.some((h) => decodeURIComponent(h).includes("dezembro de 2026")),
  waHref.map((h) => decodeURIComponent(h)).join(" | ").slice(0, 300)
);
await shot("12-financeiro-dezembro.png");

// Navega para julho/2027: Ana fora do contrato (término 12/06/2027).
for (let i = 0; i < 7; i++) {
  await page.getByRole("button", { name: "Mês seguinte" }).click();
  await page.waitForTimeout(500);
}
await page.waitForTimeout(1200);
text = await bodyText();
check("julho/2027 mostra seção fora do contrato", text.includes("Fora do período do contrato"));
check("Ana fora do contrato em julho/2027", text.includes("Ana Beatriz Demo") && text.includes("Fora do contrato"));
await shot("13-financeiro-fora-do-contrato.png");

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
check("renovação da Carla registra novo término", text.includes("12/06/2027") && text.includes("Histórico de renovações"));
await shot("14-carla-renovada.png");

// ── Documento de renovação ───────────────────────────────────────────────
scenario = "doc-renovacao";
await page.goto(BASE + "/dashboard/student/aluna-carla/documentos?doc=renovacao", { waitUntil: "domcontentloaded" });
await page.waitForTimeout(1500);
text = await bodyText();
check("renovação cita o novo término", text.includes("12/06/2027") || text.includes("12 de junho de 2027"));
await shot("15-doc-renovacao.png");

// ── Rescindir o Davi ─────────────────────────────────────────────────────
scenario = "rescindir-davi";
await page.goto(BASE + "/dashboard/student", { waitUntil: "domcontentloaded" });
await page.waitForTimeout(1500);
await openStudentDetails("Davi Demo");
await page.getByRole("tab", { name: /Contrato/ }).click();
await page.waitForTimeout(500);
await page.getByRole("button", { name: "Rescindir" }).click();
await page.waitForTimeout(400);
await page.fill("#field-terminationReason", "mudança de cidade da família");
await page.getByRole("button", { name: "Confirmar rescisão" }).click();
await page.waitForTimeout(1800);
text = await bodyText();
check("rescisão do Davi registrada", text.includes("Rescindido em") && text.includes("mudança de cidade"));
await shot("16-davi-rescindido.png");

// ── Termo de rescisão ────────────────────────────────────────────────────
scenario = "doc-rescisao";
await page.goto(BASE + "/dashboard/student/aluno-davi/documentos?doc=rescisao", { waitUntil: "domcontentloaded" });
await page.waitForTimeout(1500);
text = await bodyText();
check("termo de rescisão traz o motivo", text.includes("mudança de cidade da família"));
await shot("17-doc-rescisao.png");

// ── Erros de console ─────────────────────────────────────────────────────
const realErrors = consoleErrors.filter(
  (e) => !/favicon|Download the React DevTools/.test(e.text)
);
check("sem erros de console", realErrors.length === 0, JSON.stringify(realErrors).slice(0, 400));

await browser.close();

log("");
log(`Total: ${trail.filter((l) => l.startsWith("PASS")).length} PASS, ${failures.length} FAIL`);
if (failures.length) log(`Falhas: ${failures.join("; ")}`);
fs.writeFileSync(path.join(OUT, "verificacao.txt"), trail.join("\n") + "\n");
process.exit(failures.length ? 1 : 0);
