import { NextResponse } from "next/server";
import { makePortalService } from "@/core/main/factories/portal/makePortalService";
import { requirePortalSession, portalErrorResponse } from "../../_helpers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Detalhe completo do aluno vinculado (somente leitura). */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await requirePortalSession();
  if ("response" in session) return session.response;
  try {
    const { id } = await params;
    const detail = await makePortalService().getStudentDetail(
      session.context,
      id
    );
    return NextResponse.json(detail);
  } catch (error) {
    return portalErrorResponse(error);
  }
}
