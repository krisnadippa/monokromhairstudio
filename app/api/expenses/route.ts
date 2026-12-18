import crypto from "crypto";
import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getServerSession } from "@/lib/auth";
import { readJsonWithLimit, verifyCsrfOrigin } from "@/lib/security";

const ALLOWED_CATEGORIES = new Set([
  "Perlengkapan Studio",
  "Listrik & Air",
  "Kebersihan",
  "Sewa & Perawatan",
  "Operasional Lainnya",
]);

function getTodayWibDate(): string {
  const wib = new Date(Date.now() + 7 * 60 * 60 * 1000);
  return wib.toISOString().slice(0, 10);
}

export async function POST(req: Request) {
  if (!verifyCsrfOrigin(req)) {
    return NextResponse.json({ ok: false, error: "Forbidden origin." }, { status: 403 });
  }

  const session = await getServerSession();
  if (!session || session.role === "capster") {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 403 });
  }

  const parsed = await readJsonWithLimit<{
    branchId?: unknown;
    category?: unknown;
    description?: unknown;
    amount?: unknown;
    expenseDate?: unknown;
  }>(req, 8192);
  if (!parsed.ok) return parsed.response;

  try {
    const body = parsed.data;
    const branchId: "cabang1" | "cabang2" =
      session.role === "branch_admin"
        ? session.branch === "cabang2"
          ? "cabang2"
          : "cabang1"
        : body.branchId === "cabang2"
        ? "cabang2"
        : "cabang1";
    const branchName =
      branchId === "cabang1" ? "Studio 1 — Syeh Quro" : "Studio 2 — Telukjambe";

    const rawCategory = String(body.category || "").trim();
    const category = ALLOWED_CATEGORIES.has(rawCategory)
      ? rawCategory
      : "Operasional Lainnya";

    const description = String(body.description || "").trim().slice(0, 250);
    if (description.length < 2) {
      return NextResponse.json(
        { ok: false, error: "Keterangan pengeluaran wajib diisi (minimal 2 karakter)." },
        { status: 400 }
      );
    }

    const amount = Math.round(Number(body.amount) || 0);
    if (amount < 100 || amount > 500_000_000) {
      return NextResponse.json(
        { ok: false, error: "Nominal pengeluaran tidak valid (minimal Rp 100)." },
        { status: 400 }
      );
    }

    const rawDate = String(body.expenseDate || "").trim();
    const expenseDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : getTodayWibDate();

    const id = `EXP-${Date.now().toString().slice(-6)}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;
    const createdBy = String(session.id).slice(0, 60);

    const sql = getDb();
    await sql`
      INSERT INTO expenses (
        id, branch_id, branch_name, category, description, amount, expense_date, created_by
      ) VALUES (
        ${id}, ${branchId}, ${branchName}, ${category}, ${description}, ${amount}, ${expenseDate}, ${createdBy}
      )
    `;

    return NextResponse.json({
      ok: true,
      expense: {
        id,
        branchId,
        branchName,
        category,
        description,
        amount,
        expenseDate,
        createdBy,
        createdAtIso: new Date().toISOString(),
      },
    });
  } catch (err) {
    console.error("POST /api/expenses error:", err);
    return NextResponse.json({ ok: false, error: "Gagal menyimpan pengeluaran." }, { status: 500 });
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
    const id = String(searchParams.get("id") || "").trim().slice(0, 40);
    if (!id) {
      return NextResponse.json({ ok: false, error: "ID pengeluaran wajib diisi." }, { status: 400 });
    }

    const sql = getDb();
    const deleted =
      session.role === "super_admin"
        ? await sql`DELETE FROM expenses WHERE id = ${id} RETURNING id`
        : await sql`DELETE FROM expenses WHERE id = ${id} AND branch_id = ${session.branch === "cabang2" ? "cabang2" : "cabang1"} RETURNING id`;

    if (deleted.length === 0) {
      return NextResponse.json({ ok: false, error: "Data pengeluaran tidak ditemukan." }, { status: 404 });
    }

    return NextResponse.json({ ok: true, id });
  } catch (err) {
    console.error("DELETE /api/expenses error:", err);
    return NextResponse.json({ ok: false, error: "Gagal menghapus pengeluaran." }, { status: 500 });
  }
}
