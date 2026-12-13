import { NextResponse } from "next/server";
import {
  PORTAL_SESSION_COOKIE,
  PORTAL_SESSION_TTL_MS,
} from "@/core/application/portal/portalTypes";
import { makePortalService } from "@/core/main/factories/portal/makePortalService";
import { appOrigin } from "@/app/api/portal/_helpers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Destino do link mágico, protegido contra pré-carregamento:
 * aplicativos de mensagens e scanners de e-mail fazem GET no link
 * para gerar pré-visualização — se o GET consumisse o token de uso
 * único, o link chegaria usado à família. Por isso o GET apenas
 * mostra uma página de confirmação (sem tocar no banco) e só o
 * POST do botão "Entrar" troca o token pela sessão do portal,
 * redirecionando para o início e tirando o token da URL. Token
 * inválido/expirado/já usado volta para a tela de entrada com um
 * aviso genérico. Os redirecionamentos usam a origem pública
 * configurada para o cookie de sessão nascer no mesmo host.
 */

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Página de confirmação autossuficiente: sem scripts nem recursos
 * externos (nada para um pré-carregamento disparar), formulário
 * HTML puro que posta o token para esta mesma rota.
 */
function confirmationPage(token: string): string {
  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<meta name="robots" content="noindex">
<title>Área do Responsável — Seu GRE</title>
<style>
  * { box-sizing: border-box; }
  body {
    margin: 0;
    min-height: 100dvh;
    background: #f8fafc;
    color: #0f172a;
    font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
    display: flex;
    align-items: flex-start;
    justify-content: center;
    padding: 24px 16px;
  }
  main {
    width: 100%;
    max-width: 28rem;
    background: #ffffff;
    border: 1px solid #e2e8f0;
    border-radius: 16px;
    padding: 24px;
  }
  h1 { font-size: 1.5rem; line-height: 2rem; margin: 0; font-weight: 600; }
  p { color: #475569; line-height: 1.5; margin: 12px 0 0; }
  form { margin-top: 24px; }
  button {
    width: 100%;
    min-height: 48px;
    border: 0;
    border-radius: 12px;
    background: #1d4ed8;
    color: #ffffff;
    font-size: 1rem;
    font-weight: 600;
    cursor: pointer;
  }
  button:focus-visible { outline: 2px solid #1d4ed8; outline-offset: 2px; }
  .nota { font-size: 0.875rem; color: #64748b; }
</style>
</head>
<body>
<main>
  <h1>Área do Responsável</h1>
  <p>Você recebeu um link de acesso ao Seu GRE. Toque em
  <strong>Entrar</strong> para concluir o acesso — o link vale por
  30 minutos e só pode ser usado uma vez.</p>
  <form method="post" action="/portal/acesso">
    <input type="hidden" name="token" value="${escapeHtml(token)}">
    <button type="submit">Entrar</button>
  </form>
  <p class="nota">Se você não pediu este acesso, feche esta página e
  avise a escola.</p>
</main>
</body>
</html>`;
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const token = url.searchParams.get("token") ?? "";
  if (!token) {
    return NextResponse.redirect(`${appOrigin(request)}/portal`, 303);
  }
  // GET nunca consome o token: pré-carregamentos de apps de
  // mensagens e scanners de e-mail recebem só esta confirmação.
  return new NextResponse(confirmationPage(token), {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Referrer-Policy": "no-referrer",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export async function POST(request: Request) {
  const origin = appOrigin(request);
  let token = "";
  try {
    const form = await request.formData();
    token = String(form.get("token") ?? "");
  } catch {
    token = "";
  }
  if (!token) {
    token = new URL(request.url).searchParams.get("token") ?? "";
  }
  try {
    const result = await makePortalService().exchangeToken(token);
    if (!result) {
      return NextResponse.redirect(`${origin}/portal?erro=link`, 303);
    }
    const response = NextResponse.redirect(`${origin}/portal/inicio`, 303);
    response.cookies.set(PORTAL_SESSION_COOKIE, result.cookieValue, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: Math.floor(PORTAL_SESSION_TTL_MS / 1000),
    });
    return response;
  } catch {
    return NextResponse.redirect(`${origin}/portal?erro=indisponivel`, 303);
  }
}
