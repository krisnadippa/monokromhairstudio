import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getServerSession } from "@/lib/auth";
import { readJsonWithLimit, verifyCsrfOrigin } from "@/lib/security";

export async function GET() {
  try {
    const sql = getDb();
    const rows = await sql`
      SELECT attendance_start_time, attendance_end_time, loyalty_target_cuts, max_kasbon_amount
      FROM studio_settings
      WHERE id = 'default'
      LIMIT 1
    `;
    const row = rows[0];
    return NextResponse.json({
      ok: true,
      settings: {
        attendanceStartTime: row?.attendance_start_time || "10:00",
        attendanceEndTime: row?.attendance_end_time || "21:00",
        loyaltyTargetCuts: Number(row?.loyalty_target_cuts) || 6,
        maxKasbonAmount: Number(row?.max_kasbon_amount) || 500000,
      },
    });
  } catch (err) {
    console.error("GET /api/settings error:", err);
    return NextResponse.json({
      ok: true,
      settings: { attendanceStartTime: "10:00", attendanceEndTime: "21:00", loyaltyTargetCuts: 6, maxKasbonAmount: 500000 },
    });
  }
}

export async function POST(req: Request) {
  if (!verifyCsrfOrigin(req)) {
    return NextResponse.json({ ok: false, error: "Forbidden origin." }, { status: 403 });
  }

  const session = await getServerSession();
  if (!session || session.role !== "super_admin") {
    return NextResponse.json({ ok: false, error: "Hanya Super Admin yang dapat mengubah pengaturan." }, { status: 403 });
  }

  const parsed = await readJsonWithLimit<Record<string, unknown>>(req, 4096);
  if (!parsed.ok) return parsed.response;

  try {
    const body = parsed.data;
    const startTime = String(body.attendanceStartTime || "").trim();
    const endTime = String(body.attendanceEndTime || "").trim();
    const loyaltyTargetCuts = Math.max(1, Number(body.loyaltyTargetCuts) || 6);
    const maxKasbonAmount = Math.max(0, Number(body.maxKasbonAmount) ?? 500000);

    if (!/^\d{2}:\d{2}$/.test(startTime) || !/^\d{2}:\d{2}$/.test(endTime)) {
      return NextResponse.json({ ok: false, error: "Format jam harus HH:MM (contoh: 10:00)." }, { status: 400 });
    }

    const sql = getDb();
    await sql`
      CREATE TABLE IF NOT EXISTS studio_settings (
        id VARCHAR(30) PRIMARY KEY,
        attendance_start_time VARCHAR(10) NOT NULL DEFAULT '10:00',
        attendance_end_time VARCHAR(10) NOT NULL DEFAULT '21:00',
        loyalty_target_cuts INTEGER NOT NULL DEFAULT 6,
        max_kasbon_amount INTEGER NOT NULL DEFAULT 500000,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
      )
    `;
    await sql`
      INSERT INTO studio_settings (id, attendance_start_time, attendance_end_time, loyalty_target_cuts, max_kasbon_amount, updated_at)
      VALUES ('default', ${startTime}, ${endTime}, ${loyaltyTargetCuts}, ${maxKasbonAmount}, NOW())
      ON CONFLICT (id) DO UPDATE SET
        attendance_start_time = EXCLUDED.attendance_start_time,
        attendance_end_time = EXCLUDED.attendance_end_time,
        loyalty_target_cuts = EXCLUDED.loyalty_target_cuts,
        max_kasbon_amount = EXCLUDED.max_kasbon_amount,
        updated_at = NOW()
    `;

    return NextResponse.json({
      ok: true,
      settings: { attendanceStartTime: startTime, attendanceEndTime: endTime, loyaltyTargetCuts, maxKasbonAmount },
    });
  } catch (err) {
    console.error("POST /api/settings error:", err);
    return NextResponse.json({ ok: false, error: "Gagal menyimpan pengaturan." }, { status: 500 });
  }
}
