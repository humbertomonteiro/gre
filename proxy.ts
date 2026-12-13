import { NextRequest, NextResponse } from "next/server";

const PUBLIC_ROUTES = ["/login", "/register"];

// Páginas sempre públicas, mesmo com sessão ativa: a Política de
// Privacidade precisa ser acessível a qualquer pessoa, logada ou não
// (inclusive a partir do link no cadastro de aluno). A Área do
// Responsável (/portal) também: ela tem autenticação própria por
// link mágico + cookie de sessão validado nas rotas de API — o
// cookie `gre-session` do painel não se aplica a ela.
const ALWAYS_PUBLIC_ROUTES = ["/privacidade", "/portal"];

// Rotas de API têm autenticação própria no handler (CRON_SECRET no
// cron; ID token do Firebase Auth verificado no servidor nas demais):
// o proxy não deve redirecioná-las para o login, pois o chamador pode
// não carregar o cookie de sessão — e o cookie é só um marcador de
// presença, nunca prova de identidade. Toda rota em /api/ precisa
// validar a própria autenticação.
const API_ROUTES_WITH_OWN_AUTH = ["/api/"];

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

  const hasOwnAuth = API_ROUTES_WITH_OWN_AUTH.some((route) =>
    pathname.startsWith(route)
  );
  if (hasOwnAuth) {
    return NextResponse.next();
  }

  const isAlwaysPublic = ALWAYS_PUBLIC_ROUTES.some((route) =>
    pathname.startsWith(route)
  );
  if (isAlwaysPublic) {
    return NextResponse.next();
  }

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
