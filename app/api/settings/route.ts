import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getServerSession } from "@/lib/auth";
import { readJsonWithLimit, verifyCsrfOrigin } from "@/lib/security";

function normalizeWaDigits(raw: unknown): string {
  const digits = String(raw || "").replace(/\D/g, "").slice(0, 20);
  if (!digits) return "";
  return digits.startsWith("0") ? `62${digits.slice(1)}` : digits;
}

function parseClosedDates(raw: unknown): string[] {
  let arr: unknown[] = [];
  if (Array.isArray(raw)) {
    arr = raw;
  } else if (typeof raw === "string" && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) arr = parsed;
    } catch {
      arr = raw.split(",");
    }
  }
  const valid = new Set<string>();
  for (const item of arr) {
    const s = String(item || "").trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) valid.add(s);
  }
  return Array.from(valid).sort();
}

export async function GET() {
  try {
    const sql = getDb();
    const rows = await sql`
      SELECT *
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
        whatsappCabang1: String(row?.whatsapp_cabang1 || ""),
        whatsappCabang2: String(row?.whatsapp_cabang2 || ""),
        monthlyLeaveLimit: Math.max(0, Number(row?.monthly_leave_limit ?? 4)),
        absencePenaltyPerDay: Math.max(0, Number(row?.absence_penalty_per_day ?? 50000)),
        accumulateLeaveEnabled: row?.accumulate_leave_enabled !== false,
        latePenaltyPercent: Math.max(0, Math.min(100, Number(row?.late_penalty_percent ?? 25))),
        diagnosticsHeartbeatEnabled: row?.diagnostics_heartbeat_enabled !== false,
        closedDates: parseClosedDates(row?.closed_dates),
      },
    });
  } catch (err) {
    console.error("GET /api/settings error:", err);
    return NextResponse.json({
      ok: true,
      settings: {
        attendanceStartTime: "10:00",
        attendanceEndTime: "21:00",
        loyaltyTargetCuts: 6,
        maxKasbonAmount: 500000,
        whatsappCabang1: "",
        whatsappCabang2: "",
        monthlyLeaveLimit: 4,
        absencePenaltyPerDay: 50000,
        accumulateLeaveEnabled: true,
        latePenaltyPercent: 25,
        diagnosticsHeartbeatEnabled: true,
        closedDates: [],
      },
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
    const whatsappCabang1 = normalizeWaDigits(body.whatsappCabang1);
    const whatsappCabang2 = normalizeWaDigits(body.whatsappCabang2);
    const monthlyLeaveLimit = Math.max(0, Math.min(31, Math.floor(Number(body.monthlyLeaveLimit ?? 4))));
    const absencePenaltyPerDay = Math.max(0, Math.min(10000000, Math.round(Number(body.absencePenaltyPerDay ?? 50000))));
    const accumulateLeaveEnabled = body.accumulateLeaveEnabled !== false;
    const latePenaltyPercent = Math.max(0, Math.min(100, Math.round(Number(body.latePenaltyPercent ?? 25))));
    const diagnosticsHeartbeatEnabled = body.diagnosticsHeartbeatEnabled !== false;
    const closedDates = parseClosedDates(body.closedDates);
    const closedDatesJson = JSON.stringify(closedDates);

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
        whatsapp_cabang1 VARCHAR(30) NOT NULL DEFAULT '',
        whatsapp_cabang2 VARCHAR(30) NOT NULL DEFAULT '',
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
      )
    `;
    await sql`
      ALTER TABLE studio_settings
      ADD COLUMN IF NOT EXISTS diagnostics_heartbeat_enabled BOOLEAN NOT NULL DEFAULT TRUE
    `;
    await sql`
      ALTER TABLE studio_settings
      ADD COLUMN IF NOT EXISTS accumulate_leave_enabled BOOLEAN NOT NULL DEFAULT TRUE
    `;
    await sql`
      ALTER TABLE studio_settings
      ADD COLUMN IF NOT EXISTS late_penalty_percent INTEGER NOT NULL DEFAULT 25
    `;
    await sql`
      ALTER TABLE studio_settings
      ADD COLUMN IF NOT EXISTS closed_dates TEXT NOT NULL DEFAULT '[]'
    `;
    await sql`
      INSERT INTO studio_settings (id, attendance_start_time, attendance_end_time, loyalty_target_cuts, max_kasbon_amount, whatsapp_cabang1, whatsapp_cabang2, monthly_leave_limit, absence_penalty_per_day, accumulate_leave_enabled, late_penalty_percent, diagnostics_heartbeat_enabled, closed_dates, updated_at)
      VALUES ('default', ${startTime}, ${endTime}, ${loyaltyTargetCuts}, ${maxKasbonAmount}, ${whatsappCabang1}, ${whatsappCabang2}, ${monthlyLeaveLimit}, ${absencePenaltyPerDay}, ${accumulateLeaveEnabled}, ${latePenaltyPercent}, ${diagnosticsHeartbeatEnabled}, ${closedDatesJson}, NOW())
      ON CONFLICT (id) DO UPDATE SET
        attendance_start_time = EXCLUDED.attendance_start_time,
        attendance_end_time = EXCLUDED.attendance_end_time,
        loyalty_target_cuts = EXCLUDED.loyalty_target_cuts,
        max_kasbon_amount = EXCLUDED.max_kasbon_amount,
        whatsapp_cabang1 = EXCLUDED.whatsapp_cabang1,
        whatsapp_cabang2 = EXCLUDED.whatsapp_cabang2,
        monthly_leave_limit = EXCLUDED.monthly_leave_limit,
        absence_penalty_per_day = EXCLUDED.absence_penalty_per_day,
        accumulate_leave_enabled = EXCLUDED.accumulate_leave_enabled,
        late_penalty_percent = EXCLUDED.late_penalty_percent,
        diagnostics_heartbeat_enabled = EXCLUDED.diagnostics_heartbeat_enabled,
        closed_dates = EXCLUDED.closed_dates,
        updated_at = NOW()
    `;

    return NextResponse.json({
      ok: true,
      settings: { attendanceStartTime: startTime, attendanceEndTime: endTime, loyaltyTargetCuts, maxKasbonAmount, whatsappCabang1, whatsappCabang2, monthlyLeaveLimit, absencePenaltyPerDay, accumulateLeaveEnabled, latePenaltyPercent, diagnosticsHeartbeatEnabled, closedDates },
    });
  } catch (err) {
    console.error("POST /api/settings error:", err);
    return NextResponse.json({ ok: false, error: "Gagal menyimpan pengaturan." }, { status: 500 });
  }
}
