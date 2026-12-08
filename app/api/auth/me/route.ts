import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/auth";

export async function GET() {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  const normalizedUser =
    session.role === "super_admin"
      ? { ...session, name: "Owner" }
      : session;
  return NextResponse.json(
    { ok: true, user: normalizedUser },
    { headers: { "Cache-Control": "no-store, private" } }
  );
}
