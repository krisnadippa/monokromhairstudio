import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getServerSession } from "@/lib/auth";

export async function POST(req: Request) {
  const session = await getServerSession();
  if (!session || session.role === "capster") {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 403 });
  }

  try {
    const body = await req.json();
    const sql = getDb();

    const id = String(body.id || `ST-${Date.now().toString().slice(-4)}`);
    const name = String(body.name || "").trim();
    const branchId = session.role === "branch_admin" ? session.branch : (body.branchId === "cabang2" ? "cabang2" : "cabang1");
    const category = String(body.category || "Produk Styling");
    const stock = Number(body.stock) || 0;
    const minStock = Number(body.minStock) || 3;
    const unit = String(body.unit || "Pcs");
    const price = Number(body.price) || 0;

    await sql`
      INSERT INTO inventory (id, name, branch_id, category, stock, min_stock, unit, price)
      VALUES (${id}, ${name}, ${branchId}, ${category}, ${stock}, ${minStock}, ${unit}, ${price})
      ON CONFLICT (id) DO UPDATE SET
        name = EXCLUDED.name,
        branch_id = EXCLUDED.branch_id,
        category = EXCLUDED.category,
        stock = EXCLUDED.stock,
        min_stock = EXCLUDED.min_stock,
        unit = EXCLUDED.unit,
        price = EXCLUDED.price,
        updated_at = NOW()
    `;

    return NextResponse.json({ ok: true, id });
  } catch (err) {
    console.error("POST /api/inventory error:", err);
    return NextResponse.json({ ok: false, error: "Gagal menyimpan barang." }, { status: 500 });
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
    const delta = Number(body.delta) || 0;
    const sql = getDb();
    await sql`
      UPDATE inventory
      SET stock = GREATEST(0, stock + ${delta}), updated_at = NOW()
      WHERE id = ${id}
    `;
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("PATCH /api/inventory error:", err);
    return NextResponse.json({ ok: false, error: "Gagal memperbarui stok." }, { status: 500 });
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
    await sql`DELETE FROM inventory WHERE id = ${id}`;
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/inventory error:", err);
    return NextResponse.json({ ok: false, error: "Gagal menghapus barang." }, { status: 500 });
  }
}
