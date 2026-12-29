import { NextResponse } from "next/server";
import { makeContractSignatureService } from "@/core/main/factories/contractSignature/makeContractSignatureService";
import { clientIp, portalErrorResponse } from "../../../portal/_helpers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await params;
    const { pdf, filename } =
      await makeContractSignatureService().downloadCopy(token, clientIp(request));
    return new NextResponse(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "private, no-store",
        "Referrer-Policy": "no-referrer",
        "X-Robots-Tag": "noindex, nofollow",
      },
    });
  } catch (error) {
    return portalErrorResponse(error);
  }
}
