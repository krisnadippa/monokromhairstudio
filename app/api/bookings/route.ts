import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getServerSession } from "@/lib/auth";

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
  try {
    const body = await req.json();
    const sql = getDb();

    const id = String(body.id || `BKG-${Date.now().toString().slice(-5)}`);
    const customerName = String(body.customerName || "Pelanggan Studio").trim();
    const phone = String(body.phone || "-").trim();
    const branchId = body.branchId === "cabang2" ? "cabang2" : "cabang1";
    const branchName = branchId === "cabang1" ? "Studio 1 — Syeh Quro" : "Studio 2 — Telukjambe";
    const serviceName = String(body.serviceName || "Haircut").trim();
    const capsterName = String(body.capsterName || "Menunggu Penentuan Studio").trim();
    const bookingDate = String(body.bookingDate || new Date().toISOString().split("T")[0]);
    const bookingTime = String(body.bookingTime || "10:00 WIB");
    const status = String(body.status || "Menunggu");
    const notes = String(body.notes || "").trim();

    await sql`
      INSERT INTO bookings (
        id, customer_name, phone, branch_id, branch_name, service_name,
        capster_name, booking_date, booking_time, status, notes
      ) VALUES (
        ${id}, ${customerName}, ${phone}, ${branchId}, ${branchName}, ${serviceName},
        ${capsterName}, ${bookingDate}, ${bookingTime}, ${status}, ${notes}
      )
    `;

    return NextResponse.json({ ok: true, id });
  } catch (err) {
    console.error("POST /api/bookings error:", err);
    return NextResponse.json({ ok: false, error: "Gagal menyimpan booking." }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  const session = await getServerSession();
  if (!session || session.role === "capster") {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 403 });
  }

  try {
    const body = await req.json();
    const id = String(body.id || "").trim();
    const status = String(body.status || "").trim();
    if (!id || !status) {
      return NextResponse.json({ ok: false, error: "ID dan status wajib diisi." }, { status: 400 });
    }
    const sql = getDb();
    await sql`UPDATE bookings SET status = ${status} WHERE id = ${id}`;
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("PATCH /api/bookings error:", err);
    return NextResponse.json({ ok: false, error: "Gagal memperbarui status booking." }, { status: 500 });
  }
}
