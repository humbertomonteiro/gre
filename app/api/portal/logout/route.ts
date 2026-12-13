import { NextResponse } from "next/server";
import { PORTAL_SESSION_COOKIE } from "@/core/application/portal/portalTypes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Encerra a sessão do portal apagando o cookie. */
export async function POST() {
  const response = NextResponse.json({ ok: true });
  response.cookies.set(PORTAL_SESSION_COOKIE, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return response;
}
