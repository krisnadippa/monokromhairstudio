import { NextResponse } from "next/server";
import {
  SESSION_COOKIE_NAME,
  SESSION_MAX_AGE_SECONDS,
  getServerSession,
  getSessionCookieOptions,
  signSessionToken,
} from "@/lib/auth";

export async function GET() {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  const normalizedUser =
    session.role === "super_admin"
      ? { ...session, name: "Owner" }
      : session;
  const refreshedToken = signSessionToken({
    id: session.id,
    name: session.name,
    email: session.email,
    role: session.role,
    branch: session.branch,
    branchName: session.branchName,
    ...(session.capsterId ? { capsterId: session.capsterId } : {}),
    ...(session.position ? { position: session.position } : {}),
  });
  const res = NextResponse.json(
    { ok: true, user: normalizedUser },
    { headers: { "Cache-Control": "no-store, private" } }
  );
  res.cookies.set(SESSION_COOKIE_NAME, refreshedToken, getSessionCookieOptions(SESSION_MAX_AGE_SECONDS));
  return res;
}
