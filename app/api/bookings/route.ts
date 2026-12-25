import crypto from "crypto";
import { NextResponse } from "next/server";
import { getDb, getPool } from "@/lib/db";
import { getServerSession } from "@/lib/auth";
import {
  checkRateLimit,
  getClientIp,
  rateLimitErrorResponse,
  readJsonWithLimit,
  verifyCsrfOrigin,
} from "@/lib/security";

const ALLOWED_BOOKING_STATUSES = new Set([
  "Menunggu",
  "Terkonfirmasi",
  "Sedang Dilayani",
  "Selesai",
  "Dibatalkan",
]);

export async function GET() {
  try {
    const sql = getDb();
    const rows = await sql`
      SELECT id, branch_id, booking_date, booking_time, status
      FROM bookings
      WHERE status != 'Dibatalkan'
      ORDER BY created_at DESC
    `;
    return NextResponse.json({
      ok: true,
      bookings: rows.map((b) => ({
        id: b.id,
        branchId: b.branch_id,
        bookingDate: b.booking_date,
        bookingTime: b.booking_time,
        status: b.status,
      })),
    });
  } catch (err) {
    console.error("GET /api/bookings error:", err);
    return NextResponse.json({ ok: false, error: "Gagal memuat slot booking." }, { status: 500 });
  }
}

export async function POST(req: Request) {
  if (!verifyCsrfOrigin(req)) {
    return NextResponse.json({ ok: false, error: "Forbidden origin." }, { status: 403 });
  }

  const ip = getClientIp(req);
  const rateCheck = await checkRateLimit("booking_ip", ip);
  if (!rateCheck.allowed) {
    return rateLimitErrorResponse(rateCheck, "Terlalu banyak permintaan booking.");
  }

  const parsed = await readJsonWithLimit<{
    customerName?: unknown;
    phone?: unknown;
    branchId?: unknown;
    serviceName?: unknown;
    capsterName?: unknown;
    bookingDate?: unknown;
    bookingTime?: unknown;
    notes?: unknown;
  }>(req, 8192);
  if (!parsed.ok) return parsed.response;

  try {
    const body = parsed.data;
    const customerName = String(body.customerName || "").trim().slice(0, 100);
    const rawPhone = String(body.phone || "").trim();
    const cleanPhoneDigits = rawPhone.replace(/\D/g, "");
    const branchId = body.branchId === "cabang2" ? "cabang2" : body.branchId === "cabang1" ? "cabang1" : null;
    const serviceName = String(body.serviceName || "Haircut").trim().slice(0, 120);
    const capsterName = "Menunggu Penentuan Studio";
    const bookingDate = String(body.bookingDate || "").trim();
    const bookingTime = String(body.bookingTime || "").trim();
    const notes = String(body.notes || "").trim().slice(0, 300);

    if (customerName.length < 2) {
      return NextResponse.json({ ok: false, error: "Nama pelanggan minimal 2 karakter." }, { status: 400 });
    }
    if (cleanPhoneDigits.length < 9 || cleanPhoneDigits.length > 16) {
      return NextResponse.json({ ok: false, error: "Nomor WhatsApp tidak valid." }, { status: 400 });
    }
    if (!branchId) {
      return NextResponse.json({ ok: false, error: "Cabang tidak valid." }, { status: 400 });
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(bookingDate)) {
      return NextResponse.json({ ok: false, error: "Format tanggal booking tidak valid (YYYY-MM-DD)." }, { status: 400 });
    }

    // Reject past dates (compare against today in WIB UTC+7)
    const nowWib = new Date(Date.now() + 7 * 60 * 60 * 1000);
    const todayWib = nowWib.toISOString().split("T")[0];
    if (bookingDate < todayWib) {
      return NextResponse.json({ ok: false, error: "Tidak dapat membuat booking untuk tanggal yang sudah lewat." }, { status: 400 });
    }

    // Reject dates marked as barbershop closed/holiday in studio_settings
    try {
      const sql = getDb();
      const setRows = await sql`SELECT closed_dates FROM studio_settings WHERE id = 'default' LIMIT 1`;
      const rawClosed = setRows[0]?.closed_dates;
      const parsedClosed = Array.isArray(rawClosed)
        ? rawClosed
        : typeof rawClosed === "string" && rawClosed.trim()
        ? JSON.parse(rawClosed)
        : [];
      if (Array.isArray(parsedClosed) && parsedClosed.includes(bookingDate)) {
        return NextResponse.json(
          { ok: false, error: "Maaf, barbershop sedang tutup/libur pada tanggal tersebut. Silakan pilih tanggal lain." },
          { status: 400 }
        );
      }
    } catch {
      // Column/table may not exist yet; allow booking if not configured
    }

    if (!/^\d{2}:\d{2}(\s*WIB)?$/.test(bookingTime)) {
      return NextResponse.json({ ok: false, error: "Format jam booking tidak valid." }, { status: 400 });
    }
    const normalizedTime = bookingTime.endsWith("WIB") ? bookingTime : `${bookingTime} WIB`;

    // Enforce minimum 2-hour lead time for same-day bookings (avoid walk-in queue overlap)
    if (bookingDate === todayWib) {
      const [slotH, slotM] = normalizedTime.slice(0, 5).split(":").map(Number);
      const slotMinutes = (slotH || 0) * 60 + (slotM || 0);
      const nowMinutesWib = nowWib.getUTCHours() * 60 + nowWib.getUTCMinutes();
      if (slotMinutes < nowMinutesWib + 120) {
        return NextResponse.json(
          {
            ok: false,
            error: "Booking hari ini minimal 2 jam dari waktu sekarang (untuk menghindari antrean walk-in).",
          },
          { status: 400 }
        );
      }
    }

    const pool = getPool();
    const client = await pool.connect();

    try {
      await client.query("BEGIN");

      // Slot-specific advisory lock (only serializes concurrent requests for the exact same branch+date+time)
      const lockKey = `${branchId}|${bookingDate}|${normalizedTime}`;
      await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [lockKey]);

      // Determine branch seat capacity from registered capsters (same rule as UI: min fallback 2)
      const capRes = await client.query(
        "SELECT COUNT(*)::int AS total FROM capsters WHERE branch_id = $1",
        [branchId]
      );
      const capCount = Number(capRes.rows[0]?.total) || 0;
      const maxSlotCapacity = capCount > 0 ? capCount : 2;

      // Recount active bookings for this locked slot (excluding Dibatalkan)
      const activeRes = await client.query(
        `SELECT COUNT(*)::int AS active_count
         FROM bookings
         WHERE branch_id = $1
           AND booking_date = $2
           AND booking_time = $3
           AND status != 'Dibatalkan'`,
        [branchId, bookingDate, normalizedTime]
      );
      const activeCount = Number(activeRes.rows[0]?.active_count) || 0;

      if (activeCount >= maxSlotCapacity) {
        await client.query("ROLLBACK");
        return NextResponse.json(
          { ok: false, error: "Maaf, slot jam tersebut sudah penuh. Silakan pilih jam lain." },
          { status: 409 }
        );
      }

      // Server-generated ID and forced initial status 'Menunggu'
      const id = `BKG-${Date.now().toString().slice(-5)}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;
      const branchName = branchId === "cabang1" ? "Studio 1 — Syeh Quro" : "Studio 2 — Telukjambe";
      const status = "Menunggu";

      await client.query(
        `INSERT INTO bookings (
          id, customer_name, phone, branch_id, branch_name, service_name,
          capster_name, booking_date, booking_time, status, notes
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
        [
          id,
          customerName,
          rawPhone.slice(0, 30),
          branchId,
          branchName,
          serviceName,
          capsterName,
          bookingDate,
          normalizedTime,
          status,
          notes,
        ]
      );

      await client.query("COMMIT");
      return NextResponse.json({ ok: true, id });
    } catch (txErr) {
      await client.query("ROLLBACK").catch(() => {});
      throw txErr;
    } finally {
      client.release();
    }
  } catch (err) {
    console.error("POST /api/bookings error:", err);
    return NextResponse.json({ ok: false, error: "Gagal menyimpan booking." }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  if (!verifyCsrfOrigin(req)) {
    return NextResponse.json({ ok: false, error: "Forbidden origin." }, { status: 403 });
  }

  const session = await getServerSession();
  if (!session || session.role === "capster") {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 403 });
  }

  const parsed = await readJsonWithLimit<{ id?: unknown; status?: unknown }>(req, 4096);
  if (!parsed.ok) return parsed.response;

  try {
    const id = String(parsed.data.id || "").trim();
    const status = String(parsed.data.status || "").trim();
    if (!id || !ALLOWED_BOOKING_STATUSES.has(status)) {
      return NextResponse.json({ ok: false, error: "ID atau status booking tidak valid." }, { status: 400 });
    }

    const sql = getDb();
    const updated =
      session.role === "super_admin"
        ? await sql`UPDATE bookings SET status = ${status} WHERE id = ${id} RETURNING id`
        : await sql`UPDATE bookings SET status = ${status} WHERE id = ${id} AND branch_id = ${session.branch} RETURNING id`;

    if (updated.length === 0) {
      return NextResponse.json({ ok: false, error: "Booking tidak ditemukan atau di luar akses cabang Anda." }, { status: 404 });
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("PATCH /api/bookings error:", err);
    return NextResponse.json({ ok: false, error: "Gagal memperbarui status booking." }, { status: 500 });
  }
}
