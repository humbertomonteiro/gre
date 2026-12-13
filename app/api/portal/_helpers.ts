import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { AppError } from "@/core/errors";
import { verifyFirebaseIdToken } from "@/core/infra/firebase-admin/verifyIdToken";
import { PORTAL_SESSION_COOKIE } from "@/core/application/portal/portalTypes";
import { makePortalService } from "@/core/main/factories/portal/makePortalService";
import type { PortalSessionContext } from "@/core/application/portal/portalService";

/** Helpers compartilhados das rotas do portal (somente servidor). */

export function portalErrorResponse(error: unknown): NextResponse {
  if (error instanceof AppError) {
    return NextResponse.json(
      { error: error.message },
      { status: error.statusCode ?? 500 }
    );
  }
  console.error("[portal] erro inesperado", error);
  return NextResponse.json(
    { error: "Algo deu errado. Tente novamente." },
    { status: 500 }
  );
}

/** Origem pública do app para montar links (env tem prioridade). */
export function appOrigin(request: Request): string {
  const fromEnv = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (fromEnv) return fromEnv.replace(/\/$/, "");
  return new URL(request.url).origin;
}

export function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return request.headers.get("x-real-ip") ?? "unknown";
}

/**
 * Valida a sessão do portal a partir do cookie. Retorna o contexto
 * ou uma resposta de erro pronta (401 genérico / 503 sem segredo).
 */
export async function requirePortalSession(): Promise<
  { context: PortalSessionContext } | { response: NextResponse }
> {
  try {
    const cookieStore = await cookies();
    const value = cookieStore.get(PORTAL_SESSION_COOKIE)?.value;
    const context = await makePortalService().getSessionContext(value);
    if (!context) {
      return {
        response: NextResponse.json(
          { error: "Sessão expirada. Peça um novo link de acesso." },
          { status: 401 }
        ),
      };
    }
    return { context };
  } catch (error) {
    return { response: portalErrorResponse(error) };
  }
}

/**
 * Autentica o professor (gestão do portal) pelo ID token do
 * Firebase Auth, como nas demais rotas administrativas.
 */
export async function requireOwner(
  request: Request
): Promise<{ ownerId: string } | { response: NextResponse }> {
  const authHeader = request.headers.get("authorization");
  const idToken = authHeader?.startsWith("Bearer ")
    ? authHeader.slice("Bearer ".length)
    : null;
  if (!idToken) {
    return {
      response: NextResponse.json({ error: "Não autenticado." }, { status: 401 }),
    };
  }
  try {
    const decoded = await verifyFirebaseIdToken(idToken);
    return { ownerId: decoded.uid };
  } catch {
    return {
      response: NextResponse.json({ error: "Sessão inválida." }, { status: 401 }),
    };
  }
}
