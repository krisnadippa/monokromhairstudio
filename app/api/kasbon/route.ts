import crypto from "crypto";
import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getServerSession } from "@/lib/auth";
import { readJsonWithLimit, verifyCsrfOrigin } from "@/lib/security";

export async function POST(req: Request) {
  if (!verifyCsrfOrigin(req)) {
    return NextResponse.json({ ok: false, error: "Forbidden origin." }, { status: 403 });
  }

  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const parsed = await readJsonWithLimit<{
    capsterName?: unknown;
    branchId?: unknown;
    nominal?: unknown;
    reason?: unknown;
    date?: unknown;
  }>(req, 8192);
  if (!parsed.ok) return parsed.response;

  try {
    const body = parsed.data;
    const sql = getDb();
    const id = `KB-${Date.now().toString().slice(-4)}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;
    const capsterName =
      session.role === "capster" ? session.name : String(body.capsterName || "").trim().slice(0, 120);
    const branchId =
      session.role === "super_admin"
        ? (body.branchId === "cabang2" ? "cabang2" : "cabang1")
        : session.branch;
    const nominal = Math.floor(Number(body.nominal) || 0);
    const reason = String(body.reason || "").trim().slice(0, 300);
    const date = String(body.date || "Hari Ini").slice(0, 60);

    if (nominal <= 0 || !reason || !capsterName) {
      return NextResponse.json({ ok: false, error: "Nominal, nama, dan alasan kasbon wajib valid." }, { status: 400 });
    }

    const settingsRows = await sql`
      SELECT max_kasbon_amount FROM studio_settings WHERE id = 'default' LIMIT 1
    `;
    const maxKasbonAmount = Number(settingsRows[0]?.max_kasbon_amount) || 500000;

    const existingRows = await sql`
      SELECT COALESCE(SUM(nominal), 0)::int AS active_total
      FROM kasbon
      WHERE LOWER(capster_name) = LOWER(${capsterName})
        AND status IN ('Menunggu', 'Disetujui')
    `;
    const activeTotal = Number(existingRows[0]?.active_total) || 0;

    if (maxKasbonAmount > 0 && activeTotal + nominal > maxKasbonAmount) {
      const remaining = Math.max(0, maxKasbonAmount - activeTotal);
      return NextResponse.json(
        {
          ok: false,
          error: `Batas maksimal kasbon Rp ${maxKasbonAmount.toLocaleString("id-ID")} terlampaui. Sisa limit Anda: Rp ${remaining.toLocaleString("id-ID")}.`,
        },
        { status: 400 }
      );
    }

    await sql`
      INSERT INTO kasbon (id, capster_name, branch_id, nominal, reason, date, status)
      VALUES (${id}, ${capsterName}, ${branchId}, ${nominal}, ${reason}, ${date}, 'Menunggu')
    `;

    return NextResponse.json({ ok: true, id });
  } catch (err) {
    console.error("POST /api/kasbon error:", err);
    return NextResponse.json({ ok: false, error: "Gagal mengajukan kasbon." }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  if (!verifyCsrfOrigin(req)) {
    return NextResponse.json({ ok: false, error: "Forbidden origin." }, { status: 403 });
  }

  const session = await getServerSession();
  if (!session || session.role !== "super_admin") {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 403 });
  }

  const parsed = await readJsonWithLimit<{ id?: unknown; status?: unknown }>(req, 4096);
  if (!parsed.ok) return parsed.response;

  try {
    const body = parsed.data;
    const id = String(body.id || "").trim();
    const status = body.status === "Disetujui" ? "Disetujui" : "Ditolak";
    const sql = getDb();
    await sql`UPDATE kasbon SET status = ${status} WHERE id = ${id}`;
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("PATCH /api/kasbon error:", err);
    return NextResponse.json({ ok: false, error: "Gagal memperbarui status kasbon." }, { status: 500 });
  }
}
