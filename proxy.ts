import { NextRequest, NextResponse } from "next/server";

const PUBLIC_ROUTES = ["/login", "/register"];

/**
 * Proxy (convenção do Next 16, substitui o antigo middleware).
 *
 * Isto é apenas conveniência de UX: o cookie `gre-session` é um
 * marcador de presença sem valor de autenticação. A barreira real de
 * segurança são as regras do Firestore (owner-only, versionadas em
 * firestore.rules) combinadas com o guard de sessão no cliente
 * (UserContext via onAuthStateChanged). Nenhum dado é liberado por
 * este arquivo.
 */
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  const isPublicRoute = PUBLIC_ROUTES.some((route) =>
    pathname.startsWith(route)
  );

  const hasSession = request.cookies.get("gre-session")?.value === "1";

  // Com sessão, páginas públicas redirecionam para o dashboard.
  if (isPublicRoute && hasSession) {
    return NextResponse.redirect(new URL("/dashboard", request.url));
  }

  // Sem sessão, rotas protegidas redirecionam para o login.
  if (!isPublicRoute && !hasSession) {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    /*
     * Aplica o proxy em todas as rotas exceto:
     * - _next/static (arquivos estáticos)
     * - _next/image (otimização de imagens)
     * - favicon.ico
     * - arquivos com extensão (ex: .svg, .png)
     */
    "/((?!_next/static|_next/image|favicon.ico|.*\\..*).+)",
  ],
};
