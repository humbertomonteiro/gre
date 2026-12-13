// Verificação do financeiro no emulador (fix/financeiro-meses):
// navegação entre meses, estado vazio orientativo, multa
// configurável e registro de pagamento — com screenshots.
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
const OUT = path.join(__dirname, "..", "..", "screenshots-financeiro");
const BASE = "http://127.0.0.1:3200";
fs.mkdirSync(OUT, { recursive: true });

const failures = [];
const check = (name, ok, detail = "") => {
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures.push(name);
};

const browser = await chromium.launch({ executablePath: EXE });
const context = await browser.newContext({
  viewport: { width: 1280, height: 900 },
});
const page = await context.newPage();

const shot = (name) =>
  page.screenshot({ path: path.join(OUT, name), fullPage: true });

// ── login ────────────────────────────────────────────────────────────────
await page.goto(BASE + "/login", { waitUntil: "networkidle" });
await page.waitForTimeout(800);
await page.fill("#field-email", "fin@demo.local");
await page.fill("#field-password", "senha-demo-123");
await page.click('button[type="submit"]');
await page.waitForURL("**/dashboard", { timeout: 20000 });

// ── dezembro (mês atual): novo vence hoje; antigo atrasado ───────────────
await page.goto(BASE + "/dashboard/finans", { waitUntil: "domcontentloaded" });
await page.waitForSelector("text=Novo Hoje", { timeout: 20000 });
await page.waitForTimeout(800);
await shot("01-dezembro-atual.png");

let body = await page.textContent("body");
check("dezembro mostra o aluno novo", body.includes("Novo Hoje"));
check("dezembro mostra o aluno antigo atrasado", body.includes("Antigo Atrasado"));
check(
  "multa padrão exibida (R$ 20,00 por mês)",
  body.includes("Multa por atraso:") && body.includes("20,00")
);
check(
  "aviso conta alunos distintos (1 aluno, 2 meses em atraso)",
  body.includes("1 aluno está com pagamento em atraso.")
);

// ── novembro: retroativo ignorado; novo aparece como 'ainda não começou' ─
await page.click('button[aria-label="Mês anterior"]');
await page.waitForTimeout(800);
await shot("02-novembro.png");
body = await page.textContent("body");
check("novembro: aluno novo fora da lista de mensalidades", body.includes("Todos 1") || body.includes("Não aparecem neste mês"));
check(
  "novembro: caixa orientativa cita quem ainda não começou",
  body.includes("Não aparecem neste mês: Novo Hoje (começou em dezembro de 2026)")
);
check("novembro: aluno antigo segue atrasado", body.includes("Antigo Atrasado"));

// ── agosto: ninguém havia começado → estado vazio orientativo ────────────
await page.click('button[aria-label="Mês anterior"]');
await page.waitForTimeout(400);
await page.click('button[aria-label="Mês anterior"]');
await page.waitForTimeout(400);
await page.click('button[aria-label="Mês anterior"]');
await page.waitForTimeout(800);
await shot("03-agosto-vazio.png");
body = await page.textContent("body");
check(
  "agosto: estado vazio orientativo com o mês de início",
  body.includes("Nenhuma mensalidade neste mês") &&
    body.includes("setembro de 2026")
);
check("agosto: nenhum atraso exibido", !body.includes("Atrasado há"));

// ── volta a dezembro e configura multa percentual de 2% ──────────────────
for (let i = 0; i < 4; i++) {
  await page.click('button[aria-label="Mês seguinte"]');
  await page.waitForTimeout(300);
}
await page.waitForTimeout(600);
await page.click('button:has-text("Alterar")');
await page.waitForSelector("text=Multa por atraso", { timeout: 10000 });
await page.click("text=Percentual da mensalidade por mês de atraso");
await page.fill("#field-lateFeePercent", "2");
await page.waitForTimeout(300);
await shot("04-multa-percentual-modal.png");
body = await page.textContent("body");
check(
  "modal mostra o exemplo (R$ 120,00 → R$ 122,40)",
  body.includes("122,40")
);
await page.click('button[type="submit"]:has-text("Salvar")');
await page.waitForTimeout(1000);
await shot("05-dezembro-multa-percentual.png");
body = await page.textContent("body");
check(
  "resumo da multa vira 2% da mensalidade",
  body.includes("2% da mensalidade por mês de atraso")
);
check(
  "aluno antigo em dezembro: valor atualizado R$ 122,40",
  body.includes("122,40")
);

// ── registra o pagamento do aluno novo ───────────────────────────────────
await page
  .locator("div.flex.items-center.gap-4", { hasText: "Novo Hoje" })
  .locator('button:has-text("Registrar")')
  .click();
await page.waitForSelector("text=Registrar Pagamento", { timeout: 10000 });
body = await page.textContent("body");
check("modal de pagamento é do aluno novo", body.includes("Novo Hoje"));
await shot("06-registrar-pagamento.png");
await page.click('button[type="submit"]:has-text("Salvar")');
await page.waitForTimeout(1200);
await shot("07-dezembro-pago.png");
body = await page.textContent("body");
check("pagamento do aluno novo registrado", body.includes("Pago"));

// ── novembro de novo: navegação repetida sem efeitos colaterais ──────────
await page.click('button[aria-label="Mês anterior"]');
await page.waitForTimeout(800);
await shot("08-novembro-depois.png");
body = await page.textContent("body");
check(
  "novembro continua sem mensalidade do aluno novo",
  body.includes("Não aparecem neste mês: Novo Hoje")
);

await browser.close();
console.log(
  failures.length === 0
    ? "TODAS AS VERIFICAÇÕES PASSARAM"
    : `FALHAS: ${failures.join("; ")}`
);
process.exit(failures.length === 0 ? 0 : 1);
