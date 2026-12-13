// Verificação do financeiro profissional no emulador
// (feat/financeiro-profissional), viewport mobile: busca sem
// acento, filtros, detalhe da cobrança, registrar pagamento com
// desconto + Pix, desfazer, rescisão com percentual sobre o
// restante (com troca para manual e volta), taxa no financeiro
// e termo de rescisão. Pré-requisito: seed-financeiro-pro.mjs.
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
const OUT = path.join(__dirname, "..", "..", "screenshots-financeiro-pro");
const BASE = "http://127.0.0.1:3300";
fs.mkdirSync(OUT, { recursive: true });

const failures = [];
const check = (name, ok, detail = "") => {
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures.push(name);
};

const browser = await chromium.launch({ executablePath: EXE });
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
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

// ── Login ────────────────────────────────────────────────────────────────
scenario = "login";
await page.goto(BASE + "/login", { waitUntil: "domcontentloaded" });
await page.waitForTimeout(800);
await page.fill("#field-email", "finpro@demo.local");
await page.fill("#field-password", "senha-demo-123");
await page.click('button[type="submit"]');
await page.waitForURL("**/dashboard", { timeout: 20000 });

// ── Financeiro: resumo, busca, filtros ───────────────────────────────────
scenario = "financeiro-lista";
await page.goto(BASE + "/dashboard/finans", { waitUntil: "domcontentloaded" });
await page.waitForSelector("text=João Pedro Almeida", { timeout: 20000 });
await page.waitForTimeout(800);
let text = await bodyText();
check("resumo do mês com os 5 cartões", ["Previsto no mês", "Recebido", "Em aberto", "Atrasado", "Descontos concedidos"].every((s) => text.includes(s)));
check("regra de cancelamento exibida (percentual 10%)", text.includes("Taxa de cancelamento:") && text.includes("10% do valor restante"));
check("João atrasado com multa (R$ 220,00)", text.includes("João Pedro Almeida") && text.includes("R$ 220,00"));
check("Maria pendente com desconto (R$ 160,00)", text.includes("Maria Clara Souza") && text.includes("R$ 160,00 com desconto"));
await shot("01-financeiro-mobile.png");

// Busca sem acento
await page.fill("#finance-search", "joao");
await page.waitForTimeout(600);
text = await bodyText();
check("busca 'joao' encontra João e esconde os demais", text.includes("João Pedro Almeida") && !text.includes("Maria Clara Souza"));
await shot("02-busca-sem-acento.png");

// Busca sem resultado
await page.fill("#finance-search", "zzzninguem");
await page.waitForTimeout(600);
text = await bodyText();
check("busca sem resultado mostra estado orientativo", text.includes("Nenhum aluno encontrado para"));
await page.getByRole("button", { name: "Limpar busca e filtros" }).click();
await page.waitForTimeout(600);

// Filtro por turma
await page.selectOption("#finance-class", { label: "Turma da Tarde" });
await page.waitForTimeout(600);
text = await bodyText();
check("filtro Turma da Tarde mostra só a Maria", text.includes("Maria Clara Souza") && !text.includes("João Pedro Almeida"));
await page.selectOption("#finance-class", "");
await page.waitForTimeout(600);

// ── Detalhe da Maria + registrar pagamento ───────────────────────────────
scenario = "detalhe-pagamento";
await page.getByRole("button", { name: "Ver detalhes da cobrança de Maria Clara Souza" }).click();
await page.waitForTimeout(900);
text = await bodyText();
check("detalhe mostra cobrança, aluno e contrato", text.includes("Cobrança") && text.includes("Paula Souza") && text.includes("Contrato"));
check("detalhe mostra valor com desconto", text.includes("Com desconto até o vencimento") && text.includes("R$ 160,00"));
await shot("03-detalhe-cobranca.png");

await page
  .getByRole("dialog")
  .getByRole("button", { name: "Registrar pagamento" })
  .click();
await page.waitForTimeout(700);
const paidValue = await page.evaluate(
  () => document.querySelector("#field-paidValue")?.value ?? ""
);
check("pagamento pré-preenchido com desconto (160,00)", paidValue === "160,00", paidValue);
await page.selectOption("#field-paymentMethod", "pix");
await shot("04-registrar-pagamento.png");
await page.getByRole("button", { name: "Confirmar pagamento" }).click();
await page.waitForTimeout(2000);
text = await bodyText();
check("pagamento registrado (toast + linha paga)", text.includes("Pagamento registrado.") && text.includes("Pago: R$ 160,00"));
await shot("05-pagamento-registrado.png");

// Detalhe de novo: histórico com Pix + desfazer
await page.getByRole("button", { name: "Ver detalhes da cobrança de Maria Clara Souza" }).click();
await page.waitForTimeout(1200);
text = await bodyText();
check("histórico mostra o pagamento via Pix", text.includes("Histórico de pagamentos") && text.includes("Pix") && text.includes("Recibo"));
await page.getByRole("button", { name: "Desfazer pagamento" }).click();
await page.waitForTimeout(500);
await page.getByRole("button", { name: "Desfazer", exact: true }).click();
await page.waitForTimeout(2000);
text = await bodyText();
check("desfazer volta a cobrança para em aberto", text.includes("Pagamento desfeito") && text.includes("R$ 160,00 com desconto"));

// Registra de novo pelo detalhe (um toque)
await page.getByRole("button", { name: "Ver detalhes da cobrança de Maria Clara Souza" }).click();
await page.waitForTimeout(900);
await page
  .getByRole("dialog")
  .getByRole("button", { name: "Registrar pagamento" })
  .click();
await page.waitForTimeout(600);
// Após desfazer, o registro existe: o botão vira "Salvar".
await page
  .getByRole("dialog")
  .getByRole("button", { name: /Confirmar pagamento|Salvar/ })
  .click();
await page.waitForTimeout(2000);
text = await bodyText();
check("registrar pela linha funciona de novo", text.includes("Pago: R$ 160,00"));

// ── Rescisão da Ana com percentual sobre o restante ──────────────────────
scenario = "rescisao-percentual";
await page.goto(BASE + "/dashboard/student", { waitUntil: "domcontentloaded" });
await page.waitForTimeout(1500);
await openStudentDetails("Ana Beatriz Lima");
await page.getByRole("tab", { name: /Contrato/ }).click();
await page.waitForTimeout(600);
await page.getByRole("button", { name: "Rescindir" }).click();
await page.waitForTimeout(600);
text = await bodyText();
check("percentual pré-selecionado pela configuração da escola", text.includes("Regra padrão da escola: Percentual sobre o valor restante"));
check("prévia: 6 de 7 meses, restante R$ 140,00, taxa R$ 14,00", text.includes("Prévia do cálculo") && text.includes("R$ 140,00") && text.includes("R$ 14,00"));
await shot("06-rescisao-previa-percentual.png");

// Troca para manual e volta
await page.evaluate(() => {
  const radios = [...document.querySelectorAll('input[name="cancellation-rule"]')];
  radios[4]?.click();
});
await page.waitForTimeout(400);
await page.fill("#field-feeManual", "50,00");
await page.waitForTimeout(400);
text = await bodyText();
check("troca para manual atualiza a prévia (R$ 50,00)", text.includes("R$ 50,00"));
await page.evaluate(() => {
  const radios = [...document.querySelectorAll('input[name="cancellation-rule"]')];
  radios[2]?.click();
});
await page.waitForTimeout(400);
text = await bodyText();
check("volta ao percentual (R$ 14,00)", text.includes("R$ 14,00"));
await page.getByRole("button", { name: "Confirmar rescisão" }).click();
await page.waitForTimeout(2500);
text = await bodyText();
check("rescisão gera a taxa no financeiro", text.includes("Taxa de cancelamento de R$ 14,00 gerada no financeiro"));
await shot("07-rescindida-com-taxa.png");

// ── Financeiro janeiro/2027: a taxa ──────────────────────────────────────
scenario = "financeiro-taxa";
await page.goto(BASE + "/dashboard/finans", { waitUntil: "domcontentloaded" });
await page.waitForTimeout(1500);
await page.getByRole("button", { name: "Mês seguinte" }).click();
await page.waitForTimeout(1000);
await page.getByRole("button", { name: /Taxas de cancelamento/ }).click();
await page.waitForTimeout(600);
text = await bodyText();
check("janeiro mostra a taxa de cancelamento da Ana", text.includes("Ana Beatriz Lima") && text.includes("Taxa de cancelamento") && text.includes("R$ 14,00"));
await shot("08-financeiro-taxa.png");

await page.getByRole("button", { name: "Ver detalhes da taxa de cancelamento de Ana Beatriz Lima" }).click();
await page.waitForTimeout(900);
text = await bodyText();
check("detalhe da taxa traz o demonstrativo", text.includes("Percentual sobre o valor restante do contrato") && text.includes("Valor restante do contrato") && text.includes("R$ 140,00"));
await shot("09-detalhe-taxa.png");
await page.getByRole("button", { name: "Fechar" }).last().click();
await page.waitForTimeout(400);

// ── Termo de rescisão ────────────────────────────────────────────────────
scenario = "termo";
await page.goto(BASE + "/dashboard/student/aluno-ana/documentos?doc=rescisao", {
  waitUntil: "domcontentloaded",
});
await page.waitForTimeout(2500);
text = await bodyText();
check("termo registra regra e demonstrativo", text.includes("Percentual sobre o valor restante do contrato") && text.includes("R$ 14,00") && text.includes("Vencimento da taxa"));
await shot("10-termo-rescisao.png");

const relevantErrors = consoleErrors.filter(
  (e) => !/401|Failed to load resource/.test(e.text)
);
check("sem erros de console relevantes", relevantErrors.length === 0, JSON.stringify(relevantErrors.slice(0, 3)));

await browser.close();
console.log(
  failures.length === 0
    ? "\nTODAS AS CHECAGENS PASSARAM"
    : `\nFALHAS: ${failures.join("; ")}`
);
process.exit(failures.length === 0 ? 0 : 1);
