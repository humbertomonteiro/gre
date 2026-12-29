import { NextResponse } from "next/server";
import { makeContractSignatureService } from "@/core/main/factories/contractSignature/makeContractSignatureService";
import { isContractGuardianRole } from "@/core/application/contractSignature/contractSignature";
import {
  appOrigin,
  portalErrorResponse,
  requireOwner,
} from "../../../portal/_helpers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const owner = await requireOwner(request);
  if ("response" in owner) return owner.response;
  try {
    const { id } = await params;
    return NextResponse.json(
      await makeContractSignatureService().getAdminStatus(owner.ownerId, id),
      { headers: { "Cache-Control": "no-store" } }
    );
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
    const payload = (await request.json().catch(() => ({}))) as Record<
      string,
      unknown
    >;
    const service = makeContractSignatureService();
    switch (payload.action) {
      case "send": {
        if (!isContractGuardianRole(payload.role)) {
          return NextResponse.json({ error: "Responsável inválido." }, { status: 400 });
        }
        return NextResponse.json(
          await service.prepareSend({
            ownerId: owner.ownerId,
            studentId: id,
            role: payload.role,
            guardianName: payload.guardianName,
            guardianPhone: payload.guardianPhone,
            origin: appOrigin(request),
          }),
          { headers: { "Cache-Control": "no-store" } }
        );
      }
      case "mark-sent":
        return NextResponse.json(
          await service.markSent(owner.ownerId, String(payload.envelopeId ?? ""))
        );
      case "mark-copy-sent":
        return NextResponse.json(
          await service.markSent(owner.ownerId, String(payload.envelopeId ?? ""), true)
        );
      case "revoke":
        return NextResponse.json(
          await service.revoke(owner.ownerId, String(payload.envelopeId ?? ""))
        );
      case "resend-copy":
        return NextResponse.json(
          await service.resendCopy(
            owner.ownerId,
            String(payload.envelopeId ?? ""),
            appOrigin(request)
          ),
          { headers: { "Cache-Control": "no-store" } }
        );
      default:
        return NextResponse.json({ error: "Ação inválida." }, { status: 400 });
    }
  } catch (error) {
    return portalErrorResponse(error);
  }
}
