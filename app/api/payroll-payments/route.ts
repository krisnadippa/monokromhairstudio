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
  if (!session || session.role === "capster") {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 403 });
  }

  const parsed = await readJsonWithLimit<{
    capsterId?: unknown;
    periodYm?: unknown;
    basePayNet?: unknown;
    commissionTotal?: unknown;
    totalPaid?: unknown;
  }>(req, 4096);
  if (!parsed.ok) return parsed.response;

  try {
    const body = parsed.data;
    const capsterId = String(body.capsterId || "").trim().slice(0, 20);
    const periodYm = String(body.periodYm || "").trim();
    if (!capsterId || !/^\d{4}-\d{2}$/.test(periodYm)) {
      return NextResponse.json(
        { ok: false, error: "ID Capster dan periode bulan (YYYY-MM) wajib valid." },
        { status: 400 }
      );
    }

    const sql = getDb();
    const capRows = await sql`
      SELECT id, name, branch_id FROM capsters WHERE UPPER(id) = UPPER(${capsterId}) LIMIT 1
    `;
    if (capRows.length === 0) {
      return NextResponse.json({ ok: false, error: "Capster tidak ditemukan." }, { status: 404 });
    }
    const cap = capRows[0];
    const branchId = String(cap.branch_id) === "cabang2" ? "cabang2" : "cabang1";

    if (session.role === "branch_admin" && branchId !== (session.branch === "cabang2" ? "cabang2" : "cabang1")) {
      return NextResponse.json({ ok: false, error: "Capster bukan dari cabang Anda." }, { status: 403 });
    }

    const basePayNet = Math.max(0, Math.round(Number(body.basePayNet) || 0));
    const commissionTotal = Math.max(0, Math.round(Number(body.commissionTotal) || 0));
    const totalPaid = Math.max(0, Math.round(Number(body.totalPaid) || 0));
    const id = `PAY-${Date.now().toString().slice(-6)}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;
    const paidBy = String(session.id).slice(0, 60);

    await sql`
      INSERT INTO payroll_payments (
        id, capster_id, capster_name, branch_id, period_ym, base_pay_net, commission_total, total_paid, paid_by, paid_at
      ) VALUES (
        ${id}, ${String(cap.id)}, ${String(cap.name)}, ${branchId}, ${periodYm}, ${basePayNet}, ${commissionTotal}, ${totalPaid}, ${paidBy}, NOW()
      )
      ON CONFLICT (capster_id, period_ym) DO UPDATE SET
        base_pay_net = EXCLUDED.base_pay_net,
        commission_total = EXCLUDED.commission_total,
        total_paid = EXCLUDED.total_paid,
        paid_by = EXCLUDED.paid_by,
        paid_at = NOW()
    `;

    return NextResponse.json({
      ok: true,
      payment: {
        id,
        capsterId: String(cap.id),
        capsterName: String(cap.name),
        branchId,
        periodYm,
        basePayNet,
        commissionTotal,
        totalPaid,
        paidBy,
        paidAtIso: new Date().toISOString(),
      },
    });
  } catch (err) {
    console.error("POST /api/payroll-payments error:", err);
    return NextResponse.json({ ok: false, error: "Gagal menyimpan status pembayaran gaji." }, { status: 500 });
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
    const capsterId = String(searchParams.get("capsterId") || "").trim().slice(0, 20);
    const periodYm = String(searchParams.get("periodYm") || "").trim();
    if (!capsterId || !/^\d{4}-\d{2}$/.test(periodYm)) {
      return NextResponse.json({ ok: false, error: "Parameter tidak valid." }, { status: 400 });
    }

    const sql = getDb();
    const deleted =
      session.role === "super_admin"
        ? await sql`DELETE FROM payroll_payments WHERE UPPER(capster_id) = UPPER(${capsterId}) AND period_ym = ${periodYm} RETURNING capster_id`
        : await sql`DELETE FROM payroll_payments WHERE UPPER(capster_id) = UPPER(${capsterId}) AND period_ym = ${periodYm} AND branch_id = ${session.branch === "cabang2" ? "cabang2" : "cabang1"} RETURNING capster_id`;

    if (deleted.length === 0) {
      return NextResponse.json({ ok: false, error: "Data pembayaran tidak ditemukan." }, { status: 404 });
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/payroll-payments error:", err);
    return NextResponse.json({ ok: false, error: "Gagal membatalkan status pembayaran gaji." }, { status: 500 });
  }
}
