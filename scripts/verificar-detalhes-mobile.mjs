// Reprodução: abas do modal de detalhes do aluno no mobile.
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
const OUT = path.join(__dirname, "..", "..", "screenshots-detalhes-mobile");
const BASE = "http://127.0.0.1:3200";
const PHASE = process.argv[2] ?? "antes";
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

async function openStudentDetails(page) {
  await page.goto(BASE + "/login", { waitUntil: "domcontentloaded" });
  await page.fill("#field-email", "professora@demo.local");
  await page.fill("#field-password", "senha-demo-123");
  await page.click('button[type="submit"]');
  await page.waitForURL("**/dashboard", { timeout: 20000 });
  await page.goto(BASE + "/dashboard/student", { waitUntil: "domcontentloaded" });
  // Abre os detalhes da Maria Silva (botão/link com o nome ou "Ver detalhes")
  const target = page
    .locator("button, a")
    .filter({ hasText: /Maria Silva|Ver detalhes/ })
    .first();
  await target.waitFor({ timeout: 20000 });
  await target.click();
  await page.waitForSelector('[role="tablist"]', { timeout: 20000 });
  await page.waitForTimeout(600);
}

async function measure(page, label) {
  const data = await page.evaluate(() => {
    const tablist = document.querySelector('[role="tablist"]');
    const panel = document.querySelector('[role="dialog"]');
    const tabs = Array.from(document.querySelectorAll('[role="tab"]'));
    const r = (el) => {
      const b = el.getBoundingClientRect();
      return {
        top: Math.round(b.top),
        bottom: Math.round(b.bottom),
        left: Math.round(b.left),
        right: Math.round(b.right),
        width: Math.round(b.width),
        height: Math.round(b.height),
      };
    };
    return {
      tablist: tablist ? r(tablist) : null,
      panel: panel ? r(panel) : null,
      tabs: tabs.map((t) => ({
        label: t.textContent.trim(),
        rect: r(t),
        selected: t.getAttribute("aria-selected"),
      })),
      tablistScrollWidth: tablist?.scrollWidth,
      tablistClientWidth: tablist?.clientWidth,
      viewport: { w: innerWidth, h: innerHeight },
    };
  });
  log(`[${label}] viewport ${data.viewport.w}x${data.viewport.h}`);
  log(`[${label}] painel: ${JSON.stringify(data.panel)}`);
  log(`[${label}] tablist: ${JSON.stringify(data.tablist)} scrollW=${data.tablistScrollWidth} clientW=${data.tablistClientWidth}`);
  for (const t of data.tabs) log(`[${label}] aba "${t.label}" selected=${t.selected} rect=${JSON.stringify(t.rect)}`);
  return data;
}

for (const vp of [
  { name: "390x844", width: 390, height: 844 },
  { name: "360x740", width: 360, height: 740 },
  { name: "1280x800", width: 1280, height: 800 },
]) {
  const context = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    hasTouch: vp.width < 600,
    isMobile: vp.width < 600,
  });
  const page = await context.newPage();
  await openStudentDetails(page);
  const data = await measure(page, vp.name);
  await page.screenshot({ path: path.join(OUT, `${PHASE}-${vp.name}-detalhes.png`) });

  if (vp.width < 600) {
    check(
      `${vp.name}: tablist com altura >= 44px`,
      data.tablist && data.tablist.height >= 44,
      `altura=${data.tablist?.height}`
    );
    check(
      `${vp.name}: todas as abas com altura >= 44px`,
      data.tabs.every((t) => t.rect.height >= 44),
      data.tabs.map((t) => `${t.label}:${t.rect.height}`).join(", ")
    );
    check(
      `${vp.name}: tablist dentro do painel`,
      data.tablist &&
        data.panel &&
        data.tablist.top >= data.panel.top &&
        data.tablist.bottom <= data.panel.bottom
    );
    // Troca de aba por toque/clique
    const anot = page.locator('[role="tab"]', { hasText: "Anotações" });
    await anot.click();
    await page.waitForTimeout(400);
    const selected = await anot.getAttribute("aria-selected");
    const panelVisible = await page
      .locator("#student-panel-anotacoes")
      .isVisible()
      .catch(() => false);
    check(`${vp.name}: toque troca para Anotações`, selected === "true" && panelVisible);
    await page.screenshot({ path: path.join(OUT, `${PHASE}-${vp.name}-anotacoes.png`) });
    const pag = page.locator('[role="tab"]', { hasText: "Pagamentos" });
    await pag.click();
    await page.waitForTimeout(400);
    const sel2 = await pag.getAttribute("aria-selected");
    check(`${vp.name}: toque troca para Pagamentos`, sel2 === "true");
    await page.screenshot({ path: path.join(OUT, `${PHASE}-${vp.name}-pagamentos.png`) });
    // Teclado: setas continuam funcionando
    await pag.focus();
    await page.keyboard.press("ArrowLeft");
    await page.waitForTimeout(300);
    const sel3 = await anot.getAttribute("aria-selected");
    check(`${vp.name}: ArrowLeft volta para Anotações`, sel3 === "true");
    // Rodapé: rola o conteúdo até o fim e confere respiro
    await page.evaluate(() => {
      const scroller = document.querySelector('[role="dialog"] .overflow-y-auto');
      if (scroller) scroller.scrollTop = scroller.scrollHeight;
    });
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(OUT, `${PHASE}-${vp.name}-fim-conteudo.png`) });
  }
  await context.close();
}

await browser.close();
fs.writeFileSync(path.join(OUT, `verificacao-${PHASE}.txt`), trail.join("\n") + "\n");
log(failures.length ? `FALHAS: ${failures.join("; ")}` : "TODAS AS CHECAGENS PASSARAM");
process.exit(failures.length ? 1 : 0);
