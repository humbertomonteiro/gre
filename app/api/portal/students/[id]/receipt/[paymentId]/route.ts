import { NextResponse } from "next/server";
import { makePortalService } from "@/core/main/factories/portal/makePortalService";
import {
  requirePortalSession,
  portalErrorResponse,
} from "../../../../_helpers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Recibo de uma mensalidade paga do aluno vinculado. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string; paymentId: string }> }
) {
  const session = await requirePortalSession();
  if ("response" in session) return session.response;
  try {
    const { id, paymentId } = await params;
    const receipt = await makePortalService().getReceipt(
      session.context,
      id,
      paymentId
    );
    return NextResponse.json(receipt);
  } catch (error) {
    return portalErrorResponse(error);
  }
}
