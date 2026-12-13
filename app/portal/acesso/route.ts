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
 * Destino do link mágico: troca o token (uso único) pela sessão do
 * portal e redireciona para o início, tirando o token da URL.
 * Token inválido/expirado/já usado volta para a tela de entrada
 * com um aviso genérico. Os redirecionamentos usam a origem pública
 * configurada para o cookie de sessão nascer no mesmo host.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const token = url.searchParams.get("token") ?? "";
  const origin = appOrigin(request);
  try {
    const result = await makePortalService().exchangeToken(token);
    if (!result) {
      return NextResponse.redirect(`${origin}/portal?erro=link`);
    }
    const response = NextResponse.redirect(`${origin}/portal/inicio`);
    response.cookies.set(PORTAL_SESSION_COOKIE, result.cookieValue, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: Math.floor(PORTAL_SESSION_TTL_MS / 1000),
    });
    return response;
  } catch {
    return NextResponse.redirect(`${origin}/portal?erro=indisponivel`);
  }
}
