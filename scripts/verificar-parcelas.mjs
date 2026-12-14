// Verificação das parcelas do semestre e dos descontos
// promocionais no emulador (feat/parcelas-semestre): ativar o
// modo parcelas com o calendário 18/01–15/07, matricular
// entrante EI de 7 parcelas (R$ 140), conferir o financeiro
// jan–jul, cadastrar a promoção de R$ 10 em todas (→ R$ 130),
// pagar a parcela 1 em dia e conferir contrato e recibo.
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
const OUT = path.join(__dirname, "..", "..", "screenshots-parcelas");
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
  return raw.replace(/ /g, " ");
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

async function goToMonth(targetMonthLabel, steps, direction) {
  for (let i = 0; i < steps; i++) {
    await page.getByRole("button", { name: direction }).click();
    await page.waitForTimeout(400);
  }
  await page.waitForTimeout(1200);
  const text = (await bodyText()).toLowerCase();
  check(
    `financeiro em ${targetMonthLabel}`,
    text.includes(targetMonthLabel.toLowerCase())
  );
}

/** Espera o texto aparecer na página (documentos carregam async). */
async function waitForText(needle, timeoutMs = 12000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if ((await bodyText()).includes(needle)) return true;
    await page.waitForTimeout(500);
  }
  return false;
}

// ── Login ────────────────────────────────────────────────────────────────
scenario = "login";
await page.goto(BASE + "/login", { waitUntil: "domcontentloaded" });
await page.fill("#field-email", "parcelas@demo.local");
await page.fill("#field-password", "senha-demo-123");
await page.click('button[type="submit"]');
await page.waitForURL("**/dashboard", { timeout: 20000 });
await page.waitForTimeout(1200);

// ── Escola: modo parcelas + calendário letivo 18/01–15/07 ───────────────
scenario = "escola-calendario";
await page.goto(BASE + "/dashboard/escola", { waitUntil: "domcontentloaded" });
await page.waitForTimeout(1800);
let text = await bodyText();
check("editor de tabelas visível", text.includes("Tabelas de preços e contrato"));
await page.selectOption("#field-billingMode", "parcelas-semestre");
await page.waitForTimeout(600);
await page.fill("#field-semester-0-start", "2026-01-18");
await page.fill("#field-semester-0-end", "2026-07-15");
await page.fill(
  "#field-semester-0-note",
  "Julho: aulas até 15/07; após essa data, colônia de férias."
);
await page.fill("#field-semester-1-start", "2026-08-01");
await page.fill("#field-semester-1-end", "2026-12-15");
text = await bodyText();
check(
  "editor fala em parcelas no modo parcelas",
  /parcelas/i.test(text) && text.includes("Início das aulas")
);
await page.getByRole("button", { name: "Salvar tabelas e cláusulas" }).click();
await page.waitForTimeout(1500);
text = await bodyText();
check("configuração salva", text.includes("Tabelas de preços salvas."));
await shot("01-escola-modo-parcelas.png");

// ── Matrícula: entrante EI, 7 parcelas, início 18/01/2026 ───────────────
scenario = "matricula";
await page.goto(BASE + "/dashboard/student/new-student", {
  waitUntil: "domcontentloaded",
});
await page.waitForTimeout(1500);
await page.fill("#field-name", "Alice Parcelas Demo");
await page.fill("#field-birthDate", "2019-05-10");
await page.selectOption("#field-grade", { index: 1 });
await page.fill("#field-phone", "85999990001");
await page.fill("#field-schoolName", "Escola Municipal Demo");
await page.fill("#field-guardianName", "Maria Parcelas");
await page.selectOption("#field-classId", "turma-parcelas");
await page.fill("#field-supportStartDate", "2026-01-18");
// No modo parcelas o início do contrato é o início do período
// (campo oculto); em mensalidades ele aparece.
if ((await page.locator("#field-contractStartDate").count()) > 0) {
  await page.fill("#field-contractStartDate", "2026-01-18");
}
await page.selectOption("#field-educationLevel", "Educação Infantil");
await page.selectOption("#field-contractSemester", "1º semestre");
await page.waitForTimeout(600);
await page.selectOption("#field-contractDurationMonths", "7");
await page.selectOption("#field-contractEntryKind", "entrante");
await page.waitForTimeout(600);
const monthlyValue = await page.evaluate(
  () => document.querySelector("#field-monthlyPayment")?.value ?? ""
);
check("valor da parcela sugerido de R$ 140", monthlyValue.includes("140"), monthlyValue);
text = await bodyText();
check(
  "formulário fala em parcelas e calendário",
  text.includes("Parcelas") && text.includes("18/01/2026")
);
await page.check("#field-dataConsent");
await shot("02-matricula-parcelas.png");
await page.click('button[type="submit"]');
await page.waitForTimeout(2500);
text = await bodyText();
check("aluna matriculada", text.includes("Alice Parcelas Demo"));
await shot("03-aluna-matriculada.png");

// ── Contrato: término 15/07, calendário e desconto promocional ──────────
scenario = "contrato-desconto";
await page.goto(BASE + "/dashboard/student", { waitUntil: "domcontentloaded" });
await page.waitForTimeout(1500);
await openStudentDetails("Alice Parcelas Demo");
await page.getByRole("tab", { name: /Contrato/ }).click();
await page.waitForTimeout(600);
text = await bodyText();
check("contrato de 7 parcelas", text.includes("7 parcelas"));
check("término em 15/07/2026 (sem agosto)", text.includes("15/07/2026"));
check(
  "calendário letivo com colônia de férias",
  text.includes("Calendário letivo") && text.includes("colônia de férias")
);
await page.fill("#field-promoDescription", "Promoção matrícula antecipada");
await page.selectOption("#field-promoKind", "fixed");
await page.fill("#field-promoValue", "10,00");
await page.selectOption("#field-promoScope", "all");
await page.getByRole("button", { name: "Adicionar desconto" }).click();
await page.waitForTimeout(1800);
text = await bodyText();
check(
  "desconto promocional cadastrado",
  text.includes("Promoção matrícula antecipada") &&
    text.includes("Todas as parcelas")
);
await shot("04-contrato-desconto.png");

// ── Financeiro janeiro/2026: parcela 1 de 7 com R$ 130 líquidos ─────────
scenario = "financeiro-janeiro";
await page.goto(BASE + "/dashboard/finans", { waitUntil: "domcontentloaded" });
await page.waitForTimeout(2000);
await goToMonth("Janeiro 2026", 11, "Mês anterior");
text = await bodyText();
check("parcela 1 de 7 em janeiro", text.includes("Parcela 1 de 7"));
check("vencimento no primeiro dia de aula", text.includes("18/01/2026"));
check(
  "promocional aplicado: líquido R$ 130",
  text.includes("Promoção matrícula antecipada") && text.includes("R$ 130,00")
);
await shot("05-financeiro-janeiro.png");

// Pagar em dia (18/01): 130 − 20 de pontualidade = R$ 110.
await page.getByRole("button", { name: "Registrar pagamento" }).first().click();
await page.waitForTimeout(1000);
await page.fill("#field-paidAt", "2026-01-18");
await page.waitForTimeout(500);
const paidValue = await page.evaluate(
  () => document.querySelector("#field-paidValue")?.value ?? ""
);
check("valor em dia pré-preenchido (R$ 110)", paidValue.includes("110"), paidValue);
text = await bodyText();
check(
  "modal discrimina promocional e pontualidade",
  text.includes("Promoção matrícula antecipada") &&
    text.includes("Desconto de pontualidade")
);
await shot("06-modal-pagamento-parcela.png");
await page.click('button[type="submit"]');
await page.waitForTimeout(2000);
text = await bodyText();
check("parcela 1 paga", /Pago/.test(text) && text.includes("R$ 110,00"));
await shot("07-janeiro-pago.png");

// ── Financeiro julho/2026: parcela 7 de 7; agosto sem cobrança ──────────
scenario = "financeiro-julho-agosto";
await goToMonth("Julho 2026", 6, "Mês seguinte");
text = await bodyText();
check("parcela 7 de 7 em julho (cheia)", text.includes("Parcela 7 de 7"));
check("vencimento de julho no dia 18", text.includes("18/07/2026"));
await shot("08-financeiro-julho.png");
await goToMonth("Agosto 2026", 1, "Mês seguinte");
text = await bodyText();
check(
  "agosto sem parcela da Alice",
  !text.includes("Parcela 8") && !text.includes("Parcela 7 de 7")
);
await shot("09-financeiro-agosto.png");

// ── Documentos: contrato com cronograma e recibo discriminado ───────────
scenario = "documentos";
await page.goto(BASE + "/dashboard/student", { waitUntil: "domcontentloaded" });
await page.waitForTimeout(1500);
await openStudentDetails("Alice Parcelas Demo");
await page.getByRole("tab", { name: /Documentos/ }).click();
await page.waitForTimeout(500);
await openDocument("Contrato de prestação de serviços");
await waitForText("colônia de férias");
text = await bodyText();
check(
  "contrato com calendário, cronograma e descontos",
  text.includes("colônia de férias") &&
    text.includes("Parcela 7 de 7") &&
    /descontos concedidos/i.test(text) &&
    text.includes("R$ 130,00")
);
await shot("10-contrato-parcelas.png");
await page.goto(BASE + "/dashboard/student", { waitUntil: "domcontentloaded" });
await page.waitForTimeout(1500);
await openStudentDetails("Alice Parcelas Demo");
await page.getByRole("tab", { name: /Documentos/ }).click();
await page.waitForTimeout(500);
await openDocument("Recibos de pagamento");
await waitForText("Desconto — Promoção matrícula antecipada");
text = await bodyText();
check(
  "recibo discrimina promocional + pontualidade",
  text.includes("Desconto — Promoção matrícula antecipada") &&
    text.includes("Desconto de pontualidade") &&
    text.includes("R$ 110,00")
);
await shot("11-recibo-parcela.png");

log("");
if (consoleErrors.length > 0) {
  log(`Erros de console (${consoleErrors.length}):`);
  for (const e of consoleErrors.slice(0, 10)) log(`  [${e.scenario}] ${e.text}`);
}
if (failures.length > 0) {
  log(`FALHAS (${failures.length}): ${failures.join("; ")}`);
  process.exitCode = 1;
} else {
  log("Verificação de parcelas concluída sem falhas.");
}
await browser.close();
