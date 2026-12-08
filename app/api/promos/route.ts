import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getServerSession } from "@/lib/auth";
import { readJsonWithLimit, verifyCsrfOrigin } from "@/lib/security";

export async function GET() {
  try {
    const sql = getDb();
    const rows = await sql`
      SELECT * FROM promo_codes WHERE is_active = TRUE ORDER BY created_at DESC
    `;
    return NextResponse.json({
      ok: true,
      promos: rows.map((p) => ({
        id: p.id,
        code: p.code,
        title: p.title,
        type: p.type,
        discountValue: Number(p.discount_value),
        minOrder: Number(p.min_order),
        maxDiscount: p.max_discount ? Number(p.max_discount) : undefined,
        branchId: p.branch_id,
        isActive: Boolean(p.is_active),
        usedCount: Number(p.used_count),
        validUntil: p.valid_until,
      })),
    });
  } catch (err) {
    console.error("GET /api/promos error:", err);
    return NextResponse.json({ ok: false, error: "Gagal memuat kode promo." }, { status: 500 });
  }
}

export async function POST(req: Request) {
  if (!verifyCsrfOrigin(req)) {
    return NextResponse.json({ ok: false, error: "Forbidden origin." }, { status: 403 });
  }

  const session = await getServerSession();
  if (!session || session.role !== "super_admin") {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 403 });
  }

  const parsed = await readJsonWithLimit<Record<string, unknown>>(req, 8192);
  if (!parsed.ok) return parsed.response;

  try {
    const body = parsed.data;
    const sql = getDb();
    const id = String(body.id || `PR-${Date.now().toString().slice(-4)}`);
    const code = String(body.code || "").trim().toUpperCase();
    const title = String(body.title || "").trim();
    const type = body.type === "fixed" ? "fixed" : "percentage";
    const discountValue = Number(body.discountValue) || 10;
    const minOrder = Number(body.minOrder) || 0;
    const maxDiscount = body.maxDiscount ? Number(body.maxDiscount) : null;
    const branchId = String(body.branchId || "all");
    const validUntil = String(body.validUntil || "31 Des 2026");

    await sql`
      INSERT INTO promo_codes (id, code, title, type, discount_value, min_order, max_discount, branch_id, is_active, used_count, valid_until)
      VALUES (${id}, ${code}, ${title}, ${type}, ${discountValue}, ${minOrder}, ${maxDiscount}, ${branchId}, TRUE, 0, ${validUntil})
    `;

    return NextResponse.json({ ok: true, id });
  } catch (err) {
    console.error("POST /api/promos error:", err);
    return NextResponse.json({ ok: false, error: "Gagal membuat kode promo." }, { status: 500 });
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

  const parsed = await readJsonWithLimit<{ id?: unknown }>(req, 4096);
  if (!parsed.ok) return parsed.response;

  try {
    const body = parsed.data;
    const id = String(body.id || "").trim();
    const sql = getDb();
    await sql`UPDATE promo_codes SET is_active = NOT is_active WHERE id = ${id}`;
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("PATCH /api/promos error:", err);
    return NextResponse.json({ ok: false, error: "Gagal mengubah status promo." }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  if (!verifyCsrfOrigin(req)) {
    return NextResponse.json({ ok: false, error: "Forbidden origin." }, { status: 403 });
  }

  const session = await getServerSession();
  if (!session || session.role !== "super_admin") {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 403 });
  }

  try {
    const { searchParams } = new URL(req.url);
    const id = String(searchParams.get("id") || "").trim();
    const sql = getDb();
    await sql`DELETE FROM promo_codes WHERE id = ${id}`;
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/promos error:", err);
    return NextResponse.json({ ok: false, error: "Gagal menghapus promo." }, { status: 500 });
  }
}
