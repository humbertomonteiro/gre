import { NextResponse } from "next/server";
import { makePortalService } from "@/core/main/factories/portal/makePortalService";
import { portalErrorResponse, requireOwner } from "../../../_helpers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Remove uma publicação do portal (somente o dono). */
export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const owner = await requireOwner(request);
  if ("response" in owner) return owner.response;
  try {
    const { id } = await params;
    await makePortalService().deletePublication(owner.ownerId, id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return portalErrorResponse(error);
  }
}
