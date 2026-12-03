import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getServerSession } from "@/lib/auth";

export async function GET() {
  try {
    const sql = getDb();
    const rows = await sql`SELECT * FROM packages ORDER BY created_at DESC`;
    return NextResponse.json({
      ok: true,
      packages: rows.map((pkg) => ({
        id: pkg.id,
        name: pkg.name,
        desc: pkg.description || "",
        duration: pkg.duration,
        price: Number(pkg.price),
      })),
    });
  } catch (err) {
    console.error("GET /api/packages error:", err);
    return NextResponse.json({ ok: false, error: "Gagal memuat paket." }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const session = await getServerSession();
  if (!session || session.role === "capster") {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 403 });
  }

  try {
    const body = await req.json();
    const sql = getDb();
    const id = String(body.id || `PKG-${Date.now().toString().slice(-4)}`);
    const name = String(body.name || "").trim();
    const desc = String(body.desc || "").trim();
    const duration = String(body.duration || "45 Min").trim();
    const price = Number(body.price) || 0;

    await sql`
      INSERT INTO packages (id, name, description, duration, price)
      VALUES (${id}, ${name}, ${desc}, ${duration}, ${price})
      ON CONFLICT (id) DO UPDATE SET
        name = EXCLUDED.name,
        description = EXCLUDED.description,
        duration = EXCLUDED.duration,
        price = EXCLUDED.price
    `;

    return NextResponse.json({ ok: true, id });
  } catch (err) {
    console.error("POST /api/packages error:", err);
    return NextResponse.json({ ok: false, error: "Gagal menyimpan paket." }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  const session = await getServerSession();
  if (!session || session.role === "capster") {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 403 });
  }

  try {
    const { searchParams } = new URL(req.url);
    const id = String(searchParams.get("id") || "").trim();
    const sql = getDb();
    await sql`DELETE FROM packages WHERE id = ${id}`;
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/packages error:", err);
    return NextResponse.json({ ok: false, error: "Gagal menghapus paket." }, { status: 500 });
  }
}
