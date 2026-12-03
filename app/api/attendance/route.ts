import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getServerSession } from "@/lib/auth";

export async function POST(req: Request) {
  const session = await getServerSession();
  if (!session || session.role !== "branch_admin") {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 403 });
  }

  try {
    const body = await req.json();
    const sql = getDb();
    const id = String(body.id || `ATT-${Date.now().toString().slice(-5)}`);
    const capsterId = String(body.capsterId || "").trim();
    const capsterName = String(body.capsterName || "").trim();
    const branchId = session.branch === "cabang2" ? "cabang2" : "cabang1";
    const role = String(body.role || "Barber");
    const clockIn = String(body.clockIn || "");
    const clockOut = String(body.clockOut || "Belum");
    const status = String(body.status || "Tepat Waktu");
    const date = String(body.date || "");
    const photoUrl = body.photoUrl ? String(body.photoUrl) : null;
    const lateMinutes = Number(body.lateMinutes) || 0;

    await sql`
      INSERT INTO attendance (id, capster_id, capster_name, branch_id, role, clock_in, clock_out, status, date, photo_url, late_minutes)
      VALUES (${id}, ${capsterId}, ${capsterName}, ${branchId}, ${role}, ${clockIn}, ${clockOut}, ${status}, ${date}, ${photoUrl}, ${lateMinutes})
    `;

    return NextResponse.json({ ok: true, id });
  } catch (err) {
    console.error("POST /api/attendance error:", err);
    return NextResponse.json({ ok: false, error: "Gagal menyimpan presensi." }, { status: 500 });
  }
}
