import { NextResponse } from "next/server";
import { makeContractSignatureService } from "@/core/main/factories/contractSignature/makeContractSignatureService";
import {
  appOrigin,
  clientIp,
  portalErrorResponse,
} from "../../../portal/_helpers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = {
  "Cache-Control": "no-store",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex, nofollow",
};

export async function GET(
  request: Request,
  { params }: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await params;
    const data = await makeContractSignatureService().getPublic(
      token,
      clientIp(request)
    );
    return NextResponse.json(data, { headers: NO_STORE });
  } catch (error) {
    const response = portalErrorResponse(error);
    for (const [key, value] of Object.entries(NO_STORE)) {
      response.headers.set(key, value);
    }
    return response;
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await params;
    const payload = (await request.json().catch(() => ({}))) as Record<
      string,
      unknown
    >;
    const data = await makeContractSignatureService().sign({
      token,
      ip: clientIp(request),
      userAgent: request.headers.get("user-agent") ?? "",
      origin: appOrigin(request),
      payload,
    });
    return NextResponse.json(data, { headers: NO_STORE });
  } catch (error) {
    const response = portalErrorResponse(error);
    for (const [key, value] of Object.entries(NO_STORE)) {
      response.headers.set(key, value);
    }
    return response;
  }
}
