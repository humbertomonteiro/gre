import { NextResponse } from "next/server";
import { verifyFirebaseIdToken } from "@/core/infra/firebase-admin/verifyIdToken";
import { makeAdminSendGuardianEmailUseCase } from "@/core/main/factories/student/admin/makeAdminSendGuardianEmailUseCase";

// Requer Node.js (Firebase Admin SDK não roda em Edge runtime).
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Envia um aviso por e-mail ao responsável de um aluno.
 *
 * Autenticação: ID token do Firebase Auth no header
 * `Authorization: Bearer <idToken>`, verificado no servidor
 * (assinatura RS256 + claims, sem o firebase-admin/auth). O caso de uso ainda confere se o aluno pertence ao
 * professor autenticado e se há e-mail + consentimento registrados.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const authHeader = request.headers.get("authorization");
  const idToken = authHeader?.startsWith("Bearer ")
    ? authHeader.slice("Bearer ".length)
    : null;
  if (!idToken) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  let ownerId: string;
  try {
    const decoded = await verifyFirebaseIdToken(idToken);
    ownerId = decoded.uid;
  } catch {
    return NextResponse.json({ error: "Sessão inválida." }, { status: 401 });
  }

  let payload: { subject?: unknown; body?: unknown };
  try {
    payload = (await request.json()) as { subject?: unknown; body?: unknown };
  } catch {
    return NextResponse.json({ error: "Corpo inválido." }, { status: 400 });
  }

  const { id: studentId } = await params;
  const useCase = makeAdminSendGuardianEmailUseCase();
  const result = await useCase.execute({
    studentId,
    ownerId,
    subject: typeof payload.subject === "string" ? payload.subject : "",
    body: typeof payload.body === "string" ? payload.body : "",
  });

  if (!result.isSuccess || !result.value) {
    return NextResponse.json(
      { error: result.error?.message ?? "Erro ao enviar o aviso." },
      { status: result.error?.statusCode ?? 500 }
    );
  }

  return NextResponse.json({ ok: true, sent: result.value.sent });
}
