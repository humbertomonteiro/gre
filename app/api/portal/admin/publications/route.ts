import { NextResponse } from "next/server";
import { makePortalService } from "@/core/main/factories/portal/makePortalService";
import { portalErrorResponse, requireOwner } from "../../_helpers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Publicações do portal (comunicados e relatórios) do professor. */
export async function GET(request: Request) {
  const owner = await requireOwner(request);
  if ("response" in owner) return owner.response;
  try {
    const publications =
      await makePortalService().listAdminPublications(owner.ownerId);
    return NextResponse.json({ publications });
  } catch (error) {
    return portalErrorResponse(error);
  }
}

export async function POST(request: Request) {
  const owner = await requireOwner(request);
  if ("response" in owner) return owner.response;
  try {
    let payload: {
      kind?: unknown;
      title?: unknown;
      body?: unknown;
      studentId?: unknown;
      classId?: unknown;
    };
    try {
      payload = (await request.json()) as typeof payload;
    } catch {
      payload = {};
    }
    const publication = await makePortalService().createPublication(
      owner.ownerId,
      {
        kind: payload.kind === "relatorio" ? "relatorio" : "comunicado",
        title: typeof payload.title === "string" ? payload.title : "",
        body: typeof payload.body === "string" ? payload.body : "",
        studentId:
          typeof payload.studentId === "string" ? payload.studentId : null,
        classId: typeof payload.classId === "string" ? payload.classId : null,
      }
    );
    return NextResponse.json(publication, { status: 201 });
  } catch (error) {
    return portalErrorResponse(error);
  }
}
