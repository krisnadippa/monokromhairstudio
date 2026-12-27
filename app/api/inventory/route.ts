import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getServerSession } from "@/lib/auth";
import { readJsonWithLimit, verifyCsrfOrigin } from "@/lib/security";

export async function POST(req: Request) {
  if (!verifyCsrfOrigin(req)) {
    return NextResponse.json({ ok: false, error: "Forbidden origin." }, { status: 403 });
  }

  const session = await getServerSession();
  if (!session || session.role === "capster") {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 403 });
  }

  const parsed = await readJsonWithLimit<{
    id?: unknown;
    name?: unknown;
    branchId?: unknown;
    category?: unknown;
    stock?: unknown;
    minStock?: unknown;
    unit?: unknown;
    price?: unknown;
    costPrice?: unknown;
  }>(req, 8192);
  if (!parsed.ok) return parsed.response;

  try {
    const body = parsed.data;
    const sql = getDb();
    await sql`
      ALTER TABLE inventory
      ADD COLUMN IF NOT EXISTS cost_price INTEGER NOT NULL DEFAULT 0
    `;

    const id = String(body.id || `ST-${Date.now().toString().slice(-4)}`).trim().slice(0, 30);
    const name = String(body.name || "").trim().slice(0, 120);
    if (!name) {
      return NextResponse.json({ ok: false, error: "Nama barang wajib diisi." }, { status: 400 });
    }

    const branchId =
      session.role === "branch_admin"
        ? session.branch === "cabang2"
          ? "cabang2"
          : "cabang1"
        : body.branchId === "cabang2"
        ? "cabang2"
        : "cabang1";
    const category = String(body.category || "Produk Styling").slice(0, 60);
    const stock = Math.max(0, Math.floor(Number(body.stock) || 0));
    const minStock = Math.max(0, Math.floor(Number(body.minStock) || 3));
    const unit = String(body.unit || "Pcs").slice(0, 30);
    const price = Math.max(0, Math.floor(Number(body.price) || 0));
    const costPrice = Math.max(0, Math.floor(Number(body.costPrice) || 0));

    // Prevent branch_admin from overwriting another branch's inventory item by ID
    if (session.role === "branch_admin") {
      const existing = await sql`SELECT branch_id FROM inventory WHERE id = ${id} LIMIT 1`;
      if (existing.length > 0 && existing[0].branch_id !== branchId) {
        return NextResponse.json({ ok: false, error: "Tidak berwenang mengubah barang cabang lain." }, { status: 403 });
      }
    }

    await sql`
      INSERT INTO inventory (id, name, branch_id, category, stock, min_stock, unit, price, cost_price)
      VALUES (${id}, ${name}, ${branchId}, ${category}, ${stock}, ${minStock}, ${unit}, ${price}, ${costPrice})
      ON CONFLICT (id) DO UPDATE SET
        name = EXCLUDED.name,
        branch_id = EXCLUDED.branch_id,
        category = EXCLUDED.category,
        stock = EXCLUDED.stock,
        min_stock = EXCLUDED.min_stock,
        unit = EXCLUDED.unit,
        price = EXCLUDED.price,
        cost_price = EXCLUDED.cost_price,
        updated_at = NOW()
    `;

    return NextResponse.json({ ok: true, id });
  } catch (err) {
    console.error("POST /api/inventory error:", err);
    return NextResponse.json({ ok: false, error: "Gagal menyimpan barang." }, { status: 500 });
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

  const parsed = await readJsonWithLimit<{ id?: unknown; delta?: unknown }>(req, 4096);
  if (!parsed.ok) return parsed.response;

  try {
    const id = String(parsed.data.id || "").trim();
    const delta = Math.floor(Number(parsed.data.delta) || 0);
    if (!id) {
      return NextResponse.json({ ok: false, error: "ID barang wajib diisi." }, { status: 400 });
    }

    const sql = getDb();
    const updated =
      session.role === "super_admin"
        ? await sql`
            UPDATE inventory
            SET stock = GREATEST(0, stock + ${delta}), updated_at = NOW()
            WHERE id = ${id}
            RETURNING id
          `
        : await sql`
            UPDATE inventory
            SET stock = GREATEST(0, stock + ${delta}), updated_at = NOW()
            WHERE id = ${id} AND branch_id = ${session.branch}
            RETURNING id
          `;

    if (updated.length === 0) {
      return NextResponse.json({ ok: false, error: "Barang tidak ditemukan atau di luar akses cabang Anda." }, { status: 404 });
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("PATCH /api/inventory error:", err);
    return NextResponse.json({ ok: false, error: "Gagal memperbarui stok." }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  if (!verifyCsrfOrigin(req)) {
    return NextResponse.json({ ok: false, error: "Forbidden origin." }, { status: 403 });
  }

  const session = await getServerSession();
  if (!session || session.role === "capster") {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 403 });
  }

  try {
    const { searchParams } = new URL(req.url);
    const id = String(searchParams.get("id") || "").trim();
    if (!id) {
      return NextResponse.json({ ok: false, error: "ID barang wajib diisi." }, { status: 400 });
    }

    const sql = getDb();
    const deleted =
      session.role === "super_admin"
        ? await sql`DELETE FROM inventory WHERE id = ${id} RETURNING id`
        : await sql`DELETE FROM inventory WHERE id = ${id} AND branch_id = ${session.branch} RETURNING id`;

    if (deleted.length === 0) {
      return NextResponse.json({ ok: false, error: "Barang tidak ditemukan atau di luar akses cabang Anda." }, { status: 404 });
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/inventory error:", err);
    return NextResponse.json({ ok: false, error: "Gagal menghapus barang." }, { status: 500 });
  }
}
