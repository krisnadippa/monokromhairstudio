import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getServerSession } from "@/lib/auth";
import { readJsonWithLimit, verifyCsrfOrigin } from "@/lib/security";
import { splitAllPackagesToBranches, sortPackagesList } from "@/lib/packages";

export async function GET() {
  try {
    const sql = getDb();
    let rows = await sql`SELECT * FROM packages ORDER BY price ASC, id ASC`;
    if (rows.length > 0 && rows.every((pkg) => !pkg.branch_id || pkg.branch_id === "all")) {
      await splitAllPackagesToBranches(sql);
      rows = await sql`SELECT * FROM packages ORDER BY price ASC, id ASC`;
    }
    return NextResponse.json({
      ok: true,
      packages: sortPackagesList(
        rows.map((pkg) => ({
          id: pkg.id,
          name: pkg.name,
          desc: pkg.description || "",
          duration: pkg.duration,
          price: Number(pkg.price),
          branchId: String(pkg.branch_id || "all"),
        }))
      ),
    });
  } catch (err) {
    console.error("GET /api/packages error:", err);
    return NextResponse.json({ ok: false, error: "Gagal memuat paket." }, { status: 500 });
  }
}

export async function POST(req: Request) {
  if (!verifyCsrfOrigin(req)) {
    return NextResponse.json({ ok: false, error: "Forbidden origin." }, { status: 403 });
  }

  const session = await getServerSession();
  if (!session || session.role !== "super_admin") {
    return NextResponse.json(
      { ok: false, error: "Hanya Super Admin yang dapat mengubah katalog layanan." },
      { status: 403 }
    );
  }

  const parsed = await readJsonWithLimit<{
    id?: unknown;
    name?: unknown;
    desc?: unknown;
    duration?: unknown;
    price?: unknown;
    branchId?: unknown;
  }>(req, 8192);
  if (!parsed.ok) return parsed.response;

  try {
    const body = parsed.data;
    const sql = getDb();
    await sql`
      ALTER TABLE packages
      ADD COLUMN IF NOT EXISTS branch_id VARCHAR(20) NOT NULL DEFAULT 'all'
    `;
    const id = String(body.id || `PKG-${Date.now().toString().slice(-4)}`).trim().slice(0, 30);
    const name = String(body.name || "").trim().slice(0, 120);
    const desc = String(body.desc || "").trim().slice(0, 300);
    const duration = String(body.duration || "45 Min").trim().slice(0, 30);
    const price = Math.max(0, Math.floor(Number(body.price) || 0));
    const branchId =
      body.branchId === "cabang1" || body.branchId === "cabang2" ? body.branchId : "all";

    if (!name) {
      return NextResponse.json({ ok: false, error: "Nama paket wajib diisi." }, { status: 400 });
    }

    await sql`
      INSERT INTO packages (id, name, description, duration, price, branch_id)
      VALUES (${id}, ${name}, ${desc}, ${duration}, ${price}, ${branchId})
      ON CONFLICT (id) DO UPDATE SET
        name = EXCLUDED.name,
        description = EXCLUDED.description,
        duration = EXCLUDED.duration,
        price = EXCLUDED.price,
        branch_id = EXCLUDED.branch_id
    `;

    return NextResponse.json({ ok: true, id });
  } catch (err) {
    console.error("POST /api/packages error:", err);
    return NextResponse.json({ ok: false, error: "Gagal menyimpan paket." }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  if (!verifyCsrfOrigin(req)) {
    return NextResponse.json({ ok: false, error: "Forbidden origin." }, { status: 403 });
  }

  const session = await getServerSession();
  if (!session || session.role !== "super_admin") {
    return NextResponse.json(
      { ok: false, error: "Hanya Super Admin yang dapat menghapus katalog layanan." },
      { status: 403 }
    );
  }

  try {
    const { searchParams } = new URL(req.url);
    const id = String(searchParams.get("id") || "").trim();
    if (!id) {
      return NextResponse.json({ ok: false, error: "ID paket wajib diisi." }, { status: 400 });
    }
    const sql = getDb();
    await sql`DELETE FROM packages WHERE id = ${id}`;
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/packages error:", err);
    return NextResponse.json({ ok: false, error: "Gagal menghapus paket." }, { status: 500 });
  }
}
