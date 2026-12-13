import { NextResponse } from "next/server";
import { makePortalService } from "@/core/main/factories/portal/makePortalService";
import {
  appOrigin,
  portalErrorResponse,
  requireOwner,
} from "../../../_helpers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Gestão do acesso do responsável (professor dono):
 * - GET: estado atual (habilitado, último acesso, acessos recentes)
 * - POST { action: "enable" | "disable" | "revoke" | "send-link" | "copy-link" }
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const owner = await requireOwner(request);
  if ("response" in owner) return owner.response;
  try {
    const { id } = await params;
    const status = await makePortalService().getAdminStatus(owner.ownerId, id);
    return NextResponse.json(status);
  } catch (error) {
    return portalErrorResponse(error);
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const owner = await requireOwner(request);
  if ("response" in owner) return owner.response;
  try {
    const { id } = await params;
    let payload: { action?: unknown };
    try {
      payload = (await request.json()) as { action?: unknown };
    } catch {
      payload = {};
    }
    const service = makePortalService();
    switch (payload.action) {
      case "enable":
        return NextResponse.json(
          await service.setEnabled(owner.ownerId, id, true)
        );
      case "disable":
        return NextResponse.json(
          await service.setEnabled(owner.ownerId, id, false)
        );
      case "revoke":
        return NextResponse.json(
          await service.revokeAccess(owner.ownerId, id)
        );
      case "send-link":
        await service.sendLink(owner.ownerId, id, appOrigin(request));
        return NextResponse.json({ ok: true });
      case "copy-link":
        return NextResponse.json(
          await service.createShareableLink(owner.ownerId, id, appOrigin(request))
        );
      default:
        return NextResponse.json({ error: "Ação inválida." }, { status: 400 });
    }
  } catch (error) {
    return portalErrorResponse(error);
  }
}
