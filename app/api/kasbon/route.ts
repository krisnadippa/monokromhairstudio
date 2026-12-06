import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getServerSession } from "@/lib/auth";

export async function POST(req: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const sql = getDb();
    const id = String(body.id || `KB-${Date.now().toString().slice(-4)}`);
    const capsterName =
      session.role === "capster" ? session.name : String(body.capsterName || "").trim();
    const branchId =
      session.role === "super_admin"
        ? (body.branchId === "cabang2" ? "cabang2" : "cabang1")
        : session.branch;
    const nominal = Number(body.nominal) || 0;
    const reason = String(body.reason || "").trim();
    const date = String(body.date || "Hari Ini");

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
  const session = await getServerSession();
  if (!session || session.role !== "super_admin") {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 403 });
  }

  try {
    const body = await req.json();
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
