import { NextResponse } from "next/server";
import { verifyFirebaseIdToken } from "@/core/infra/firebase-admin/verifyIdToken";
import { makeAdminDeleteAccountUseCase } from "@/core/main/factories/user/admin/makeAdminDeleteAccountUseCase";

// Requer Node.js (Firebase Admin SDK não roda em Edge runtime).
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Exclui a conta do professor autenticado e todos os dados dele
 * (LGPD — eliminação). O uid vem exclusivamente do ID token
 * verificado no servidor: não é possível excluir a conta de outra
 * pessoa por esta rota. Se o corpo trouxer um `uid` diferente do
 * token, a requisição é recusada (403) em vez de ignorada em
 * silêncio. A interface exige reautenticação com a senha antes de
 * chamar esta rota.
 */
export async function POST(request: Request) {
  const authHeader = request.headers.get("authorization");
  const idToken = authHeader?.startsWith("Bearer ")
    ? authHeader.slice("Bearer ".length)
    : null;
  if (!idToken) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  let uid: string;
  try {
    const decoded = await verifyFirebaseIdToken(idToken);
    uid = decoded.uid;
  } catch {
    return NextResponse.json({ error: "Sessão inválida." }, { status: 401 });
  }

  const payload = (await request.json().catch(() => null)) as {
    uid?: unknown;
  } | null;
  if (
    payload &&
    typeof payload.uid === "string" &&
    payload.uid !== uid
  ) {
    return NextResponse.json(
      { error: "Não é possível excluir a conta de outro usuário." },
      { status: 403 }
    );
  }

  const useCase = makeAdminDeleteAccountUseCase();
  const result = await useCase.execute(uid);

  if (!result.isSuccess || !result.value) {
    return NextResponse.json(
      { error: result.error?.message ?? "Erro ao excluir a conta." },
      { status: result.error?.statusCode ?? 500 }
    );
  }

  return NextResponse.json({
    ok: true,
    deletedByCollection: result.value.deletedByCollection,
  });
}
