// Verificação do fix do botão de conversão "que não fazia nada"
// (fix/conversao-visivel), reproduzindo o print do Humberto em
// produção (14/12/2026): no celular, o toque em "Converter para
// parcelas do semestre" abria o painel abaixo da área visível
// do modal, sem rolagem nem foco. Aqui, em viewport mobile
// (390px), tocamos no botão SEM rolar manualmente e conferimos
// que o painel aparece na tela e recebe o foco — o mesmo para
// Editar, Renovar e Rescindir. Uso local (emulador) apenas.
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
const OUT = path.join(__dirname, "..", "..", "screenshots-fix-conversao");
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
  viewport: { width: 390, height: 844 },
  hasTouch: true,
  isMobile: true,
  userAgent:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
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

// Screenshot da viewport (não da página inteira): é o que o
// usuário realmente vê no celular.
async function shot(name) {
  await page.screenshot({ path: path.join(OUT, name), fullPage: false });
}

async function bodyText() {
  const raw = await page.evaluate(() => document.body.innerText);
  return raw.replace(/ /g, " ");
}

/**
 * O título do painel aberto está dentro da viewport e focado?
 * Retorna também o scrollTop do contêiner rolável do modal.
 */
async function panelVisibility(title) {
  return page.evaluate((panelTitle) => {
    const titles = [...document.querySelectorAll("p[tabindex='-1']")].filter(
      (el) => el.textContent.trim() === panelTitle
    );
    const title = titles[0] ?? null;
    if (!title) return { found: false };
    const rect = title.getBoundingClientRect();
    const inViewport =
      rect.top >= 0 && rect.top < window.innerHeight && rect.bottom > 0;
    const centerX = rect.left + rect.width / 2;
    const centerY = Math.min(
      Math.max(rect.top + rect.height / 2, 1),
      window.innerHeight - 1
    );
    const hit = document.elementFromPoint(centerX, centerY);
    const hitInPanel = hit !== null && title.parentElement.contains(hit);
    let scroller = title.parentElement;
    while (scroller && scroller.scrollHeight <= scroller.clientHeight) {
      scroller = scroller.parentElement;
    }
    return {
      found: true,
      inViewport,
      hitInPanel,
      focused: document.activeElement === title,
      rectTop: Math.round(rect.top),
      scrollTop: scroller ? Math.round(scroller.scrollTop) : null,
    };
  }, title);
}

async function expectPanelVisible(actionLabel, title) {
  // Espera a rolagem suave assentar, sem nenhuma rolagem manual.
  await page.waitForTimeout(1200);
  const visibility = await panelVisibility(title);
  check(
    `${actionLabel}: painel aparece na tela sem rolar manualmente`,
    visibility.found && visibility.inViewport && visibility.hitInPanel,
    JSON.stringify(visibility)
  );
  check(
    `${actionLabel}: foco no título do painel`,
    visibility.focused === true,
    JSON.stringify(visibility)
  );
  check(
    `${actionLabel}: modal rolou até o painel`,
    (visibility.scrollTop ?? 0) > 0,
    `scrollTop=${visibility.scrollTop}`
  );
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
await page.fill("#field-email", "conversao@demo.local");
await page.fill("#field-password", "senha-demo-123");
await page.click('button[type="submit"]');
await page.waitForURL("**/dashboard", { timeout: 60000 });
await page.waitForTimeout(1200);

// ── Cenário do print: aviso âmbar no topo da aba Contrato ───────────────
scenario = "contrato-legado";
await page.goto(BASE + "/dashboard/student", { waitUntil: "domcontentloaded" });
await page.waitForTimeout(1500);
await openStudentDetails("Cauê Demo");
await page.getByRole("tab", { name: /Contrato/ }).click();
await page.waitForTimeout(700);
let text = await bodyText();
check(
  "aviso de contrato no modo mensalidades",
  text.includes("Este contrato ainda está no modo mensalidades")
);
await shot("01-aviso-conversao-mobile.png");

// ── Toque em Converter, sem rolar manualmente ───────────────────────────
scenario = "converter";
await page
  .getByRole("button", { name: /Converter para parcelas do semestre/ })
  .tap();
await expectPanelVisible("Converter", "Converter para parcelas do semestre");
await shot("02-painel-conversao-visivel.png");
text = await bodyText();
check(
  "painel de conversão em modo parcelas",
  text.includes("Semestre letivo") && text.includes("Valor da parcela (R$)")
);

// Fecha o painel e volta ao topo da aba para o próximo toque.
await page.getByRole("button", { name: /^Cancelar$/ }).tap();
await page.waitForTimeout(500);
await page.evaluate(() => {
  const scroller = document.querySelector(
    "[role='tabpanel']"
  )?.parentElement;
  if (scroller) scroller.scrollTop = 0;
});
await page.waitForTimeout(400);

// ── Editar ───────────────────────────────────────────────────────────────
scenario = "editar";
await page.getByRole("button", { name: /Editar contrato/ }).tap();
await expectPanelVisible("Editar", "Editar contrato");
await shot("03-painel-editar-visivel.png");
await page.getByRole("button", { name: /^Cancelar$/ }).tap();
await page.waitForTimeout(500);
await page.evaluate(() => {
  const scroller = document.querySelector(
    "[role='tabpanel']"
  )?.parentElement;
  if (scroller) scroller.scrollTop = 0;
});
await page.waitForTimeout(400);

// ── Renovar ──────────────────────────────────────────────────────────────
scenario = "renovar";
await page.getByRole("button", { name: /^Renovar$/ }).tap();
await expectPanelVisible("Renovar", "Renovar contrato");
await shot("04-painel-renovar-visivel.png");
await page.getByRole("button", { name: /^Cancelar$/ }).tap();
await page.waitForTimeout(500);
await page.evaluate(() => {
  const scroller = document.querySelector(
    "[role='tabpanel']"
  )?.parentElement;
  if (scroller) scroller.scrollTop = 0;
});
await page.waitForTimeout(400);

// ── Rescindir ────────────────────────────────────────────────────────────
scenario = "rescindir";
await page.getByRole("button", { name: /^Rescindir$/ }).tap();
await expectPanelVisible("Rescindir", "Rescindir contrato");
await shot("05-painel-rescindir-visivel.png");

log("");
if (consoleErrors.length > 0) {
  log(`Erros de console (${consoleErrors.length}):`);
  for (const e of consoleErrors.slice(0, 10)) log(`  [${e.scenario}] ${e.text}`);
}
if (failures.length > 0) {
  log(`FALHAS (${failures.length}): ${failures.join("; ")}`);
  process.exitCode = 1;
} else {
  log("Verificação do fix de conversão concluída sem falhas.");
}
await browser.close();
