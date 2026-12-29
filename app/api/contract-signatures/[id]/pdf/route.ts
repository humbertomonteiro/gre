import { NextResponse } from "next/server";
import { makeContractSignatureService } from "@/core/main/factories/contractSignature/makeContractSignatureService";
import { portalErrorResponse, requireOwner } from "../../../portal/_helpers";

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
    const { pdf, filename } =
      await makeContractSignatureService().downloadPdf(owner.ownerId, id);
    return new NextResponse(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    return portalErrorResponse(error);
  }
}
