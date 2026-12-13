// Verificação das tabelas de preços no emulador
// (feat/tabelas-precos): configurar tabela, matricular aluna EI
// 7 meses (R$ 140 sugerido), pagar em dia (R$ 120 com desconto),
// rescindir com 3 meses usados e ver o acerto de R$ 120 no
// financeiro e no termo de rescisão.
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
const OUT = path.join(__dirname, "..", "..", "screenshots-precos");
const BASE = "http://127.0.0.1:3300";
fs.mkdirSync(OUT, { recursive: true });

const failures = [];
const log = (s) => console.log(s);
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

async function openDocument(title) {
  await page.evaluate((docTitle) => {
    const entries = [...document.querySelectorAll("div")].filter((el) =>
      el.textContent.includes(docTitle)
    );
    for (const entry of entries) {
      const buttons = [...entry.querySelectorAll("button")].filter(
        (b) => b.textContent.trim() === "Abrir"
      );
      if (buttons.length === 1) {
        buttons[0].click();
        return;
      }
    }
  }, title);
  await page.waitForTimeout(2000);
}

// ── Login ────────────────────────────────────────────────────────────────
scenario = "login";
await page.goto(BASE + "/login", { waitUntil: "domcontentloaded" });
await page.fill("#field-email", "precos@demo.local");
await page.fill("#field-password", "senha-demo-123");
await page.click('button[type="submit"]');
await page.waitForURL("**/dashboard", { timeout: 20000 });
await page.waitForTimeout(1200);

// ── Escola: editor de tabelas com os padrões ────────────────────────────
scenario = "escola-tabelas";
await page.goto(BASE + "/dashboard/escola", { waitUntil: "domcontentloaded" });
await page.waitForTimeout(1800);
let text = await bodyText();
check("editor de tabelas visível", text.includes("Tabelas de preços e contrato"));
const editorValues = await page.evaluate(() =>
  [...document.querySelectorAll("input, textarea")].map((el) => el.value).join(" | ")
);
check("1º semestre com Educação Infantil", editorValues.includes("1º semestre") && editorValues.includes("Educação Infantil"), editorValues.slice(0, 200));
check("cláusulas padrão visíveis", editorValues.includes("Regras comerciais"));
const discountValue = await page.evaluate(
  () => document.querySelector("#field-onTimeDiscount")?.value ?? ""
);
check("desconto padrão de R$ 20", discountValue.includes("20"), discountValue);
await page.getByRole("button", { name: "Salvar tabelas e cláusulas" }).click();
await page.waitForTimeout(1500);
text = await bodyText();
check("tabelas salvas", text.includes("Tabelas de preços salvas."));
await shot("01-escola-tabelas.png");

// ── Matrícula: EI 7 meses com início em julho/2026 ──────────────────────
scenario = "matricula";
await page.goto(BASE + "/dashboard/student/new-student", {
  waitUntil: "domcontentloaded",
});
await page.waitForTimeout(1500);
await page.fill("#field-name", "Alice Preços Demo");
await page.fill("#field-birthDate", "2019-05-10");
await page.selectOption("#field-grade", { index: 1 });
await page.fill("#field-phone", "85999990001");
await page.fill("#field-schoolName", "Escola Municipal Demo");
await page.fill("#field-guardianName", "Maria Preços");
await page.selectOption("#field-classId", "turma-precos");
await page.fill("#field-supportStartDate", "2026-07-01");
await page.fill("#field-contractStartDate", "2026-07-01");
await page.selectOption("#field-educationLevel", "Educação Infantil");
await page.selectOption("#field-contractDurationMonths", "7");
await page.waitForTimeout(600);
const monthlyValue = await page.evaluate(
  () => document.querySelector("#field-monthlyPayment")?.value ?? ""
);
check("mensalidade sugerida de R$ 140", monthlyValue.includes("140"), monthlyValue);
text = await bodyText();
check("UI indica valor da tabela aplicado", text.includes("valor da tabela aplicado"));
await page.selectOption("#field-paymentDay", "10");
await page.check("#field-dataConsent");
await shot("02-matricula-sugestao.png");
await page.click('button[type="submit"]');
await page.waitForTimeout(2500);
text = await bodyText();
check("aluna matriculada", text.includes("Alice Preços Demo"));
await shot("03-aluna-matriculada.png");

// ── Financeiro julho/2026: pagar em dia com desconto ────────────────────
scenario = "financeiro-julho";
await page.goto(BASE + "/dashboard/finans", { waitUntil: "domcontentloaded" });
await page.waitForTimeout(2000);
for (let i = 0; i < 5; i++) {
  await page.getByRole("button", { name: "Mês anterior" }).click();
  await page.waitForTimeout(500);
}
await page.waitForTimeout(1200);
text = await bodyText();
check("julho/2026 lista a Alice", text.includes("Alice Preços Demo"));
await shot("04-financeiro-julho.png");

// Registrar pagamento com data 09/07/2026 (em dia → R$ 120).
await page.getByRole("button", { name: "Registrar" }).first().click();
await page.waitForTimeout(1000);
await page.fill("#field-paidAt", "2026-07-09");
await page.waitForTimeout(500);
const paidValue = await page.evaluate(
  () => document.querySelector("#field-paidValue")?.value ?? ""
);
check("valor com desconto pré-preenchido (R$ 120)", paidValue.includes("120"), paidValue);
text = await bodyText();
check("modal explica o desconto de pontualidade", text.includes("Desconto de pontualidade"));
await shot("05-modal-pagamento-desconto.png");
await page.click('button[type="submit"]');
await page.waitForTimeout(2000);
text = await bodyText();
check("pagamento registrado com desconto", text.includes("Desconto de pontualidade: R$ 20,00"));
await shot("06-julho-pago-com-desconto.png");

// ── Rescisão com 3 meses usados (jul/ago/set) ───────────────────────────
scenario = "rescisao";
await page.goto(BASE + "/dashboard/student", { waitUntil: "domcontentloaded" });
await page.waitForTimeout(1500);
await openStudentDetails("Alice Preços Demo");
await page.getByRole("tab", { name: /Contrato/ }).click();
await page.waitForTimeout(600);
text = await bodyText();
check("aba Contrato mostra o plano", text.includes("Plano contratado") && text.includes("Educação Infantil"));
await shot("07-contrato-plano.png");
await page.getByRole("button", { name: "Rescindir" }).click();
await page.waitForTimeout(500);
await page.fill("#field-terminationDate", "2026-09-20");
await page.waitForTimeout(600);
text = await bodyText();
check("prévia do recálculo de R$ 120", text.includes("Recálculo do cancelamento antecipado") && text.includes("R$ 120,00"));
const dueValue = await page.evaluate(
  () => document.querySelector("#field-settlementDueDate")?.value ?? ""
);
check("vencimento do acerto em 10/10/2026", dueValue === "2026-10-10", dueValue);
await shot("08-rescisao-previa-acerto.png");
await page.getByRole("button", { name: "Confirmar rescisão" }).click();
await page.waitForTimeout(2500);
text = await bodyText();
check("rescisão com acerto gerado", text.includes("Acerto de R$ 120,00 gerado no financeiro"));
await shot("09-rescindido-com-acerto.png");

// ── Financeiro outubro/2026: cobrança do acerto ─────────────────────────
scenario = "financeiro-outubro";
await page.goto(BASE + "/dashboard/finans", { waitUntil: "domcontentloaded" });
await page.waitForTimeout(2000);
for (let i = 0; i < 2; i++) {
  await page.getByRole("button", { name: "Mês anterior" }).click();
  await page.waitForTimeout(500);
}
await page.waitForTimeout(1200);
text = await bodyText();
check("outubro mostra o acerto de rescisão", text.includes("Acerto de rescisão") && text.includes("R$ 120,00"));
await shot("10-financeiro-acerto.png");

// ── Documentos: contrato com plano e termo com demonstrativo ────────────
scenario = "documentos";
await page.goto(BASE + "/dashboard/student", { waitUntil: "domcontentloaded" });
await page.waitForTimeout(1500);
await openStudentDetails("Alice Preços Demo");
await page.getByRole("tab", { name: /Documentos/ }).click();
await page.waitForTimeout(500);
await openDocument("Contrato de prestação de serviços");
text = await bodyText();
check("contrato traz plano, tabela e cláusulas", /plano contratado/i.test(text) && /regras comerciais/i.test(text) && text.includes("R$ 120,00"));
await page.evaluate(() => {
  const headings = [...document.querySelectorAll("h2, h3, h4")];
  const target = headings.find((h) => /plano contratado/i.test(h.textContent));
  target?.scrollIntoView({ block: "start" });
});
await page.waitForTimeout(600);
await shot("11-doc-contrato-plano.png");

await page.goto(BASE + "/dashboard/student", { waitUntil: "domcontentloaded" });
await page.waitForTimeout(1500);
await openStudentDetails("Alice Preços Demo");
await page.getByRole("tab", { name: /Documentos/ }).click();
await page.waitForTimeout(500);
await openDocument("Termo de rescisão");
text = await bodyText();
check("termo traz o demonstrativo do acerto", /recálculo do período utilizado/i.test(text) && text.includes("R$ 180,00") && text.includes("R$ 120,00"));
await page.evaluate(() => {
  const headings = [...document.querySelectorAll("h2, h3, h4")];
  const target = headings.find((h) => /recálculo do período/i.test(h.textContent));
  target?.scrollIntoView({ block: "start" });
});
await page.waitForTimeout(600);
await shot("12-doc-rescisao-demonstrativo.png");

// ── Recibo com desconto ──────────────────────────────────────────────────
scenario = "doc-recibo";
await page.goto(BASE + "/dashboard/student", { waitUntil: "domcontentloaded" });
await page.waitForTimeout(1500);
await openStudentDetails("Alice Preços Demo");
await page.getByRole("tab", { name: /Documentos/ }).click();
await page.waitForTimeout(500);
await openDocument("Recibos de pagamento");
text = await bodyText();
check("recibo mostra o desconto", text.includes("Desconto de pontualidade") && text.includes("R$ 20,00"));
await shot("13-doc-recibo-desconto.png");

const relevantErrors = consoleErrors.filter(
  // 401 das rotas do portal: o servidor do emulador não tem as
  // credenciais Admin do portal (ruído ambiental, pré-existente).
  (e) => !/favicon|404|401/.test(e.text)
);
check("sem erros de console relevantes", relevantErrors.length === 0, JSON.stringify(relevantErrors).slice(0, 300));

await browser.close();
log(
  failures.length === 0
    ? "\nTODAS AS CHECAGENS PASSARAM"
    : `\nFALHAS: ${failures.join("; ")}`
);
process.exit(failures.length === 0 ? 0 : 1);
