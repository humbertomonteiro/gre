// Verificação da conversão de contratos legados para parcelas
// (fix/contrato-parcelas), reproduzindo os prints do Humberto:
// aluno pré-matriculado com contrato de mensalidades terminando
// em 17/08/2027 → aviso de conversão → edição em parcelas →
// término 15/07/2027 → editar o fim das aulas para 16/07/2027 na
// configuração → contrato e documento acompanham sem editar o
// aluno. Financeiro: agosto/2027 sem parcela.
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
const OUT = path.join(__dirname, "..", "..", "screenshots-fix-parcelas");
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

async function waitForText(needle, timeoutMs = 12000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if ((await bodyText()).includes(needle)) return true;
    await page.waitForTimeout(500);
  }
  return false;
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

async function openContractTab() {
  await page.goto(BASE + "/dashboard/student", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1500);
  await openStudentDetails("Cauê Demo");
  await page.getByRole("tab", { name: /Contrato/ }).click();
  await page.waitForTimeout(700);
}

// ── Login ────────────────────────────────────────────────────────────────
scenario = "login";
await page.goto(BASE + "/login", { waitUntil: "domcontentloaded" });
await page.fill("#field-email", "conversao@demo.local");
await page.fill("#field-password", "senha-demo-123");
await page.click('button[type="submit"]');
await page.waitForURL("**/dashboard", { timeout: 20000 });
await page.waitForTimeout(1200);

// ── Cenário dos prints: contrato legado com término em agosto ───────────
scenario = "contrato-legado";
await openContractTab();
let text = await bodyText();
check(
  "aviso de contrato no modo mensalidades",
  text.includes("Este contrato ainda está no modo mensalidades")
);
check("término legado em 17/08/2027", text.includes("17/08/2027"));
check("ainda mostra Mensalidade do plano", text.includes("Mensalidade do plano"));
await shot("01-contrato-legado-aviso.png");

// ── Conversão guiada ─────────────────────────────────────────────────────
scenario = "conversao";
await page
  .getByRole("button", { name: /Converter para parcelas do semestre/ })
  .click();
await page.waitForTimeout(800);
text = await bodyText();
check(
  "edição abre em modo parcelas",
  text.includes("Converter para parcelas do semestre") &&
    text.includes("Semestre letivo") &&
    text.includes("Valor da parcela (R$)")
);
const semesterValue = await page.evaluate(
  () => document.querySelector("#field-contractSemesterEdit")?.value ?? ""
);
check("semestre do início pré-selecionado", semesterValue === "1º semestre", semesterValue);
const installmentsValue = await page.evaluate(
  () => document.querySelector("#field-contractDuration")?.value ?? ""
);
check("7 parcelas pré-selecionadas", installmentsValue === "7", installmentsValue);
await shot("02-conversao-edicao.png");

await page.getByRole("button", { name: /Salvar contrato/ }).click();
await waitForText("Cronograma de parcelas");
await page.waitForTimeout(800);
text = await bodyText();
check("aviso de conversão some após salvar", !text.includes("ainda está no modo mensalidades"));
check("aba mostra 7 parcelas", text.includes("7 parcelas"));
check(
  "término em 15/07/2027 (fim das aulas)",
  text.includes("15/07/2027 (fim das aulas do semestre)")
);
check("valor da parcela do plano", text.includes("Valor da parcela do plano"));
check(
  "cronograma com parcela 7 de 7",
  text.includes("Cronograma de parcelas") && text.includes("Parcela 7 de 7")
);
check("agosto fora do contrato", !text.includes("17/08/2027"));
await shot("03-contrato-convertido.png");

// ── Documento do contrato convertido ─────────────────────────────────────
scenario = "documento-convertido";
await page.getByRole("tab", { name: /Documentos/ }).click();
await page.waitForTimeout(500);
await openDocument("Contrato de prestação de serviços");
await waitForText("totalizando 7 parcelas");
text = await bodyText();
check(
  "vigência com término no fim das aulas (15/07)",
  text.includes(
    "com término no fim das aulas do semestre, em 15 de julho de 2027, totalizando 7 parcelas"
  )
);
check(
  "pré-matrícula fala em parcelas",
  text.includes("não havendo parcelas devidas antes dela")
);
check(
  "documento sem 'mensalidade'",
  !/mensalidade/i.test(text)
);
check(
  "cronograma no documento",
  /cronograma de parcelas/i.test(text) && text.includes("Parcela 7 de 7")
);
await shot("04-contrato-documento-15-07.png");

// ── Editar o fim das aulas para 16/07 na configuração ───────────────────
scenario = "calendario-16-07";
await page.goto(BASE + "/dashboard/escola", { waitUntil: "domcontentloaded" });
await page.waitForTimeout(1800);
await page.fill("#field-semester-0-end", "2027-07-16");
await page.fill(
  "#field-semester-0-note",
  "Julho: aulas até 16/07; após essa data, colônia de férias."
);
await page.getByRole("button", { name: "Salvar tabelas e cláusulas" }).click();
await page.waitForTimeout(1500);
text = await bodyText();
check("calendário atualizado salvo", text.includes("Tabelas de preços salvas."));
await shot("05-escola-fim-16-07.png");

// Sem editar o aluno: a aba acompanha o novo fim das aulas.
await openContractTab();
text = await bodyText();
check(
  "término acompanha a configuração (16/07/2027)",
  text.includes("16/07/2027 (fim das aulas do semestre)")
);
check("continua com 7 parcelas", text.includes("7 parcelas"));
await shot("06-contrato-16-07.png");

// E o documento também.
await page.getByRole("tab", { name: /Documentos/ }).click();
await page.waitForTimeout(500);
await openDocument("Contrato de prestação de serviços");
await waitForText("16 de julho de 2027");
text = await bodyText();
check(
  "documento com término em 16 de julho de 2027",
  text.includes(
    "com término no fim das aulas do semestre, em 16 de julho de 2027, totalizando 7 parcelas"
  )
);
check("documento sem agosto", !text.includes("17 de agosto"));
await shot("07-contrato-documento-16-07.png");

// ── Financeiro: julho tem parcela 7; agosto, nenhuma ────────────────────
scenario = "financeiro";
await page.goto(BASE + "/dashboard/finans", { waitUntil: "domcontentloaded" });
await page.waitForTimeout(2000);
// De dezembro/2026 até julho/2027: 7 meses à frente.
for (let i = 0; i < 7; i++) {
  await page.getByRole("button", { name: "Mês seguinte" }).click();
  await page.waitForTimeout(400);
}
await page.waitForTimeout(1200);
text = await bodyText();
check(
  "julho/2027 com parcela 7 de 7",
  /julho 2027/i.test(text) && text.includes("Parcela 7 de 7")
);
await shot("08-financeiro-julho-2027.png");
await page.getByRole("button", { name: "Mês seguinte" }).click();
await page.waitForTimeout(1200);
text = await bodyText();
check(
  "agosto/2027 sem parcela do aluno",
  /agosto 2027/i.test(text) && !text.includes("Parcela 7 de 7")
);
await shot("09-financeiro-agosto-2027.png");

log("");
if (consoleErrors.length > 0) {
  log(`Erros de console (${consoleErrors.length}):`);
  for (const e of consoleErrors.slice(0, 10)) log(`  [${e.scenario}] ${e.text}`);
}
if (failures.length > 0) {
  log(`FALHAS (${failures.length}): ${failures.join("; ")}`);
  process.exitCode = 1;
} else {
  log("Verificação da conversão de parcelas concluída sem falhas.");
}
await browser.close();
