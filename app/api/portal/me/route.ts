import { NextResponse } from "next/server";
import { makePortalService } from "@/core/main/factories/portal/makePortalService";
import { requirePortalSession, portalErrorResponse } from "../_helpers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Dados da sessão atual: responsável e alunos vinculados acessíveis. */
export async function GET() {
  const session = await requirePortalSession();
  if ("response" in session) return session.response;
  try {
    const view = await makePortalService().getSessionView(session.context);
    return NextResponse.json(view);
  } catch (error) {
    return portalErrorResponse(error);
  }
}
