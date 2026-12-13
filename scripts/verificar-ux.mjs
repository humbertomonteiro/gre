// Verificação de UX/acessibilidade no emulador (feat/ux-acessibilidade).
// Screenshots + trilha de teclado + medições de contraste e alvos de toque.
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
const OUT = path.join(__dirname, "..", "..", "screenshots-ux");
const BASE = "http://127.0.0.1:3200";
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
  viewport: { width: 1280, height: 800 },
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

async function login(email) {
  await page.goto(BASE + "/login", { waitUntil: "domcontentloaded" });
  await page.fill("#field-email", email);
  await page.fill("#field-password", "senha-demo-123");
  await page.click('button[type="submit"]');
  await page.waitForURL("**/dashboard", { timeout: 20000 });
}

async function logout() {
  await page.click('button[aria-label="Sair"]');
  await page.waitForURL("**/login", { timeout: 15000 });
}

// ── 1. Login inválido: erros por campo + foco no primeiro erro ──────────────
scenario = "login-invalido";
await page.goto(BASE + "/login", { waitUntil: "networkidle" });
await page.waitForTimeout(500);
await page.click('button[type="submit"]');
await page.waitForSelector("#field-email-error", { timeout: 5000 });
const loginFocus = await page.evaluate(() => document.activeElement?.id);
check("login inválido foca o e-mail", loginFocus === "field-email", loginFocus);
const loginAria = await page.evaluate(() => {
  const el = document.getElementById("field-email");
  return {
    invalid: el?.getAttribute("aria-invalid"),
    describedBy: el?.getAttribute("aria-describedby"),
  };
});
check(
  "login: aria-invalid/describedby ligados",
  loginAria.invalid === "true" && loginAria.describedBy === "field-email-error",
  JSON.stringify(loginAria)
);
await page.screenshot({ path: path.join(OUT, "01-login-erros.png") });

// ── 2. Usuária vazia: estados vazios ────────────────────────────────────────
scenario = "estados-vazios";
await login("vazia@demo.local");
await page.goto(BASE + "/dashboard/student", { waitUntil: "domcontentloaded" });
await page.waitForSelector("text=Nenhum estudante cadastrado", { timeout: 15000 });
check("estado vazio de alunos com orientação", true);
await page.screenshot({ path: path.join(OUT, "02-alunos-vazio.png") });
await page.goto(BASE + "/dashboard", { waitUntil: "domcontentloaded" });
await page.waitForSelector("text=Bem-vindo ao Seu GRE!", { timeout: 15000 });
check("dashboard mostra boas-vindas só após carregar", true);
await page.screenshot({ path: path.join(OUT, "03-dashboard-vazio.png") });
await logout();

// ── 3. Skeleton de carregamento (Firestore atrasado) ────────────────────────
// A sessão depende do perfil no Firestore, então o atraso é aplicado
// depois do login, numa recarga sob demanda (troca de mês no Financeiro).
scenario = "skeleton";
await login("professora@demo.local");
await page.goto(BASE + "/dashboard/finans", { waitUntil: "domcontentloaded" });
await page.waitForSelector("text=Maria Silva", { timeout: 20000 });
await page.route("**://127.0.0.1:8080/**", async (route) => {
  await new Promise((r) => setTimeout(r, 3000));
  await route.continue().catch(() => {});
});
await page.click('button[aria-label="Mês seguinte"]');
await page.waitForTimeout(1000);
const skeletonVisible = await page.evaluate(() =>
  Boolean(document.querySelector(".animate-pulse"))
);
check("skeleton visível durante o carregamento", skeletonVisible);
await page.screenshot({ path: path.join(OUT, "04-finans-carregando.png") });
await page.unroute("**://127.0.0.1:8080/**");
await page.waitForSelector("text=Maria Silva", { timeout: 30000 });
check("lista carrega após o atraso", true);
await page.click('button[aria-label="Mês anterior"]');
await page.waitForTimeout(800);

// ── 4. Erro de leitura com retry ────────────────────────────────────────────
scenario = "erro-leitura";
await page.route("**://127.0.0.1:8080/**", (route) => route.abort());
await page.click('button[aria-label="Mês seguinte"]');
await page.waitForSelector("text=Tentar novamente", { timeout: 120000 });
check("erro de leitura mostra 'Tentar novamente'", true);
await page.screenshot({ path: path.join(OUT, "05-finans-erro.png") });
await page.unroute("**://127.0.0.1:8080/**");
await page.click("text=Tentar novamente");
await page.waitForSelector("text=Maria Silva", { timeout: 30000 });
check("retry recupera o financeiro", true);
await page.click('button[aria-label="Mês anterior"]');
await page.waitForTimeout(800);

// ── 5. Nova turma: toast de sucesso ─────────────────────────────────────────
scenario = "toast-sucesso";
await page.goto(BASE + "/dashboard/classes/new-class", {
  waitUntil: "domcontentloaded",
});
await page.waitForSelector("#field-name", { timeout: 15000 });
await page.fill("#field-name", "Turma da Tarde");
await page.fill("#field-time", "Ter e Qui, 14h");
await page.click('button[type="submit"]');
await page.waitForSelector('[role="status"]:has-text("Turma criada")', {
  timeout: 15000,
});
check("toast de sucesso ao criar turma (role=status)", true);
await page.screenshot({ path: path.join(OUT, "06-toast-sucesso.png") });

// ── 6. Novo aluno inválido: erros por campo + foco ──────────────────────────
scenario = "aluno-invalido";
await page.goto(BASE + "/dashboard/student/new-student", {
  waitUntil: "domcontentloaded",
});
await page.waitForSelector("#field-name", { timeout: 15000 });
await page.click('button[type="submit"]');
await page.waitForSelector("#field-name-error", { timeout: 5000 });
const studentFocus = await page.evaluate(() => document.activeElement?.id);
check("formulário inválido foca o primeiro erro", studentFocus === "field-name", studentFocus);
const errorCount = await page.evaluate(
  () => document.querySelectorAll('[role="alert"]').length
);
check("erros por campo visíveis", errorCount >= 5, `${errorCount} alertas`);
await page.screenshot({ path: path.join(OUT, "07-aluno-erros.png") });

// ── 7. Modal do aluno: Esc, retorno de foco e abas por teclado ──────────────
scenario = "modal-aluno";
await page.goto(BASE + "/dashboard/student", { waitUntil: "domcontentloaded" });
await page.waitForSelector("text=Maria Silva", { timeout: 15000 });
// Botão "Ver detalhes" do cartão da Maria (a anotação é dela)
const mariaBtnIndex = await page.evaluate(() => {
  const buttons = [...document.querySelectorAll("button")].filter(
    (b) => b.textContent?.trim() === "Ver detalhes"
  );
  return buttons.findIndex((b) =>
    b.closest(".group")?.textContent?.includes("Maria Silva")
  );
});
const detailsBtn = page
  .getByRole("button", { name: "Ver detalhes" })
  .nth(mariaBtnIndex);
await detailsBtn.focus();
await page.keyboard.press("Enter");
await page.waitForSelector('[role="dialog"]', { timeout: 10000 });
check("modal abre por teclado (Enter no botão)", true);
await page.screenshot({ path: path.join(OUT, "08-modal-aluno.png") });

// Abas: seta direita move para Anotações
await page.keyboard.press("Tab"); // sai do botão fechar para as abas (aprox.)
const tabDados = page.locator("#student-tab-dados");
await tabDados.focus();
await page.keyboard.press("ArrowRight");
const selectedTab = await page.evaluate(
  () => document.querySelector('[role="tab"][aria-selected="true"]')?.id
);
check("seta direita troca de aba", selectedTab === "student-tab-anotacoes", selectedTab);
await page.waitForSelector("text=Evoluiu bem na leitura", { timeout: 10000 });
check("anotações carregam na aba", true);
await page.screenshot({ path: path.join(OUT, "09-modal-anotacoes.png") });

// Trap: Tab a partir do último focável permanece no diálogo
await page.evaluate(() => {
  const dialog = document.querySelector('[role="dialog"]');
  const focusables = dialog.querySelectorAll(
    'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled])'
  );
  focusables[focusables.length - 1]?.focus();
});
await page.keyboard.press("Tab");
const focusInDialog = await page.evaluate(() => {
  const dialog = document.querySelector('[role="dialog"]');
  return dialog?.contains(document.activeElement) ?? false;
});
check("Tab preso dentro do modal", focusInDialog);

await page.keyboard.press("Escape");
await page.waitForTimeout(400);
const dialogGone = await page.evaluate(
  () => !document.querySelector('[role="dialog"]')
);
const focusBack = await page.evaluate(
  () => document.activeElement?.textContent?.trim()
);
check("Esc fecha o modal", dialogGone);
check("foco volta ao botão que abriu", focusBack === "Ver detalhes", focusBack);

// ── 8. Financeiro: pagamento inválido e válido ──────────────────────────────
scenario = "pagamento";
await page.goto(BASE + "/dashboard/finans", { waitUntil: "domcontentloaded" });
await page.waitForSelector("text=João Santos", { timeout: 15000 });
await page.getByRole("button", { name: "Registrar" }).first().click();
await page.waitForSelector('[role="dialog"]', { timeout: 10000 });
await page.fill("#field-paidValue", "");
await page.click('[role="dialog"] button[type="submit"]');
await page.waitForSelector("#field-paidValue-error", { timeout: 5000 });
const payFocus = await page.evaluate(() => document.activeElement?.id);
check("pagamento inválido foca o valor", payFocus === "field-paidValue", payFocus);
await page.screenshot({ path: path.join(OUT, "10-pagamento-erro.png") });
await page.fill("#field-paidValue", "300");
await page.click('[role="dialog"] button[type="submit"]');
await page.waitForSelector('[role="status"]:has-text("Pagamento registrado")', {
  timeout: 15000,
});
check("toast de sucesso ao registrar pagamento", true);
await page.screenshot({ path: path.join(OUT, "11-pagamento-toast.png") });

// ── 9. Toast de erro: exportação com rede bloqueada ─────────────────────────
// Leituras usam getDocsFromServer: com a rede bloqueada elas rejeitam
// e a exportação mostra o toast de erro (role=alert).
scenario = "toast-erro";
await page.goto(BASE + "/dashboard/student", { waitUntil: "domcontentloaded" });
await page.waitForSelector("text=Maria Silva", { timeout: 15000 });
await page.getByRole("button", { name: "Ver detalhes" }).nth(mariaBtnIndex).click();
await page.waitForSelector('[role="dialog"]', { timeout: 10000 });
await page.route("**://127.0.0.1:8080/**", (route) => route.abort());
await page.getByRole("button", { name: /Exportar dados/ }).click();
await page.waitForSelector('[role="alert"]:has-text("Não foi possível exportar")', {
  timeout: 90000,
});
check("toast de erro na exportação (role=alert)", true);
await page.screenshot({ path: path.join(OUT, "12-toast-erro.png") });
await page.unroute("**://127.0.0.1:8080/**");
await page.keyboard.press("Escape");
await page.waitForTimeout(300);

// ── 10. Contraste medido no navegador ───────────────────────────────────────
scenario = "contraste";
await page.goto(BASE + "/dashboard/finans", { waitUntil: "domcontentloaded" });
await page.waitForSelector("text=Maria Silva", { timeout: 15000 });
const ratios = await page.evaluate(() => {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  function parseRgb(s) {
    // Normaliza qualquer formato (rgb/oklch/etc.) para sRGB via canvas
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = s;
    ctx.fillRect(0, 0, 1, 1);
    const d = ctx.getImageData(0, 0, 1, 1).data;
    return [d[0], d[1], d[2]];
  }
  function luminance([r, g, b]) {
    const f = (c) => {
      const v = c / 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  }
  function ratio(fg, bg) {
    const l1 = luminance(parseRgb(fg));
    const l2 = luminance(parseRgb(bg));
    const [hi, lo] = l1 > l2 ? [l1, l2] : [l2, l1];
    return Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100;
  }
  function bgOf(el) {
    let node = el;
    while (node) {
      const bg = getComputedStyle(node).backgroundColor;
      if (bg && bg !== "rgba(0, 0, 0, 0)" && bg !== "transparent") return bg;
      node = node.parentElement;
    }
    return "rgb(255, 255, 255)";
  }
  const results = {};
  // texto secundário da linha (Esperado/Vencimento)
  const secondary = [...document.querySelectorAll("p")].find((p) =>
    p.textContent?.includes("Esperado")
  );
  if (secondary) {
    results.textoSecundario = ratio(
      getComputedStyle(secondary).color,
      bgOf(secondary)
    );
  }
  // badge Pago
  const badge = [...document.querySelectorAll("span")].find(
    (s) => s.textContent?.trim() === "Pago"
  );
  if (badge) {
    results.badgePago = ratio(
      getComputedStyle(badge).color,
      getComputedStyle(badge).backgroundColor
    );
  }
  // placeholder do campo de busca (página de alunos)
  return results;
});
await page.goto(BASE + "/dashboard/student", { waitUntil: "domcontentloaded" });
await page.waitForSelector("#students-search", { timeout: 15000 });
const placeholderRatio = await page.evaluate(() => {
  const input = document.getElementById("students-search");
  const color = getComputedStyle(input, "::placeholder").color;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, 1, 1);
  const m = ctx.getImageData(0, 0, 1, 1).data;
  const f = (c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  const l = 0.2126 * f(m[0]) + 0.7152 * f(m[1]) + 0.0722 * f(m[2]);
  return Math.round(((1 + 0.05) / (l + 0.05)) * 100) / 100;
});
log(`contraste texto secundário: ${ratios.textoSecundario}:1`);
log(`contraste badge Pago: ${ratios.badgePago}:1`);
log(`contraste placeholder: ${placeholderRatio}:1`);
check("texto secundário ≥ 4.5:1", ratios.textoSecundario >= 4.5);
check("badge Pago ≥ 4.5:1", ratios.badgePago >= 4.5);
check("placeholder ≥ 4.5:1", placeholderRatio >= 4.5);

// ── 11. Alvos de toque ≥ 44px ───────────────────────────────────────────────
scenario = "alvos-toque";
await page.waitForSelector("text=Maria Silva", { timeout: 15000 });
const targets = await page.evaluate(() => {
  const measure = (el) => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { w: Math.round(r.width), h: Math.round(r.height) };
  };
  return {
    sino: measure(document.querySelector('button[aria-label^="Notificações"]')),
    menuAluno: measure(
      document.querySelector('button[aria-label^="Opções de"]')
    ),
    verDetalhes: measure(
      [...document.querySelectorAll("button")].find(
        (b) => b.textContent?.trim() === "Ver detalhes"
      )
    ),
    sair: measure(document.querySelector('button[aria-label="Sair"]')),
  };
});
for (const [name, size] of Object.entries(targets)) {
  check(
    `alvo ${name} ≥ 44px`,
    Boolean(size) && size.w >= 44 && size.h >= 44,
    size ? `${size.w}x${size.h}` : "não encontrado"
  );
}

// ── 12. Mobile: menu e modal ────────────────────────────────────────────────
scenario = "mobile";
const mobile = await context.newPage();
await mobile.setViewportSize({ width: 390, height: 844 });
await mobile.goto(BASE + "/dashboard/student", { waitUntil: "domcontentloaded" });
await mobile.waitForSelector("text=Maria Silva", { timeout: 15000 });
await mobile.screenshot({ path: path.join(OUT, "13-mobile-alunos.png") });
await mobile.click('button[aria-label="Abrir menu"]');
await mobile.waitForSelector('[role="dialog"][aria-label="Menu"]', {
  timeout: 5000,
});
check("menu mobile abre como diálogo", true);
await mobile.screenshot({ path: path.join(OUT, "14-mobile-menu.png") });
await mobile.keyboard.press("Escape");
await mobile.waitForTimeout(300);
const menuClosed = await mobile.evaluate(
  () => !document.querySelector('[role="dialog"][aria-label="Menu"]')
);
check("Esc fecha o menu mobile", menuClosed);
await mobile.getByRole("button", { name: "Ver detalhes" }).first().click();
await mobile.waitForSelector('[role="dialog"]', { timeout: 10000 });
await mobile.screenshot({ path: path.join(OUT, "15-mobile-modal.png") });

// ── Erros de console ────────────────────────────────────────────────────────
scenario = "fim";
const unexpected = consoleErrors.filter(
  (e) => e.scenario !== "erro-leitura" && e.scenario !== "toast-erro"
);
log(`erros de console (total): ${consoleErrors.length}`);
log(`erros de console fora dos cenários de falha forçada: ${unexpected.length}`);
for (const e of unexpected) log(`  [${e.scenario}] ${e.text.slice(0, 200)}`);
check("sem erros de console inesperados", unexpected.length === 0);

log(failures.length === 0 ? "RESULTADO: todas as verificações passaram" : `RESULTADO: ${failures.length} falha(s): ${failures.join("; ")}`);
fs.writeFileSync(path.join(OUT, "verificacao.txt"), trail.join("\n") + "\n");
await browser.close();
process.exit(failures.length === 0 ? 0 : 1);
