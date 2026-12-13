import { NextResponse } from "next/server";
import { PORTAL_GENERIC_LINK_MESSAGE } from "@/core/application/portal/portalTypes";
import { makePortalService } from "@/core/main/factories/portal/makePortalService";
import { appOrigin, clientIp, portalErrorResponse } from "../_helpers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Pedido de link mágico. A resposta é sempre a mesma mensagem
 * genérica — exista ou não o e-mail — para não permitir enumerar
 * responsáveis cadastrados.
 */
export async function POST(request: Request) {
  try {
    let payload: { email?: unknown };
    try {
      payload = (await request.json()) as { email?: unknown };
    } catch {
      payload = {};
    }
    const email = typeof payload.email === "string" ? payload.email : "";
    const result = await makePortalService().requestLink(
      email,
      clientIp(request),
      appOrigin(request)
    );
    if (result.rateLimited) {
      return NextResponse.json(
        {
          ok: true,
          message:
            "Muitos pedidos em pouco tempo. Aguarde alguns minutos e tente novamente.",
        },
        { status: 429 }
      );
    }
    return NextResponse.json({ ok: true, message: PORTAL_GENERIC_LINK_MESSAGE });
  } catch (error) {
    return portalErrorResponse(error);
  }
}
