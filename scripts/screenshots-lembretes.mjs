// Screenshots da verificação da integração de lembretes (emulador).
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
const OUT = path.join(__dirname, "..", "..", "screenshots-lembretes");
const BASE = "http://127.0.0.1:3200";
fs.mkdirSync(OUT, { recursive: true });

const trail = [];
const log = (s) => {
  trail.push(s);
  console.log(s);
};

const browser = await chromium.launch({ executablePath: EXE });
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
const consoleErrors = [];
page.on("console", (m) => {
  if (m.type() === "error") consoleErrors.push(m.text());
});
page.on("pageerror", (e) => consoleErrors.push(String(e)));

// Login
await page.goto(BASE + "/login", { waitUntil: "domcontentloaded" });
await page.fill('input[type="email"]', "professora@demo.local");
await page.fill('input[type="password"]', "senha-demo-123");
await page.click('button[type="submit"]');
await page.waitForURL("**/dashboard", { timeout: 15000 });
log("login ok -> dashboard");

// Financeiro (multa/atraso visíveis)
await page.goto(BASE + "/dashboard/finans", { waitUntil: "domcontentloaded" });
await page.waitForTimeout(1500);
await page.screenshot({ path: path.join(OUT, "finans-mobile.png"), fullPage: true });
log("screenshot finans-mobile.png");

// Alunos -> detalhes da Carla -> aba Pagamentos (histórico)
await page.goto(BASE + "/dashboard/student", { waitUntil: "domcontentloaded" });
await page.waitForTimeout(1500);
await page.evaluate(() => {
  const els = [...document.querySelectorAll("*")].filter(
    (e) => e.children.length === 0 && e.textContent?.trim() === "Carla Atrasada"
  );
  let node = els[0];
  let btn = null;
  while (node) {
    btn = [...node.querySelectorAll("button")].find(
      (b) => b.textContent?.trim() === "Ver detalhes"
    );
    if (btn) break;
    node = node.parentElement;
  }
  btn?.click();
});
await page.waitForTimeout(1200);
const tab = page.getByRole("button", { name: /pagamentos/i }).first();
await tab.click();
await page.waitForTimeout(1500);
await page.screenshot({
  path: path.join(OUT, "historico-pagamentos-mobile.png"),
  fullPage: true,
});
log("screenshot historico-pagamentos-mobile.png");

log(`erros de console: ${consoleErrors.length}`);
for (const e of consoleErrors) log("  console-error: " + e);
fs.writeFileSync(path.join(OUT, "verificacao.txt"), trail.join("\n") + "\n");
await browser.close();
