import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getServerSession, hashPassword } from "@/lib/auth";

export async function GET() {
  try {
    const session = await getServerSession();
    const sql = getDb();

    if (session?.role === "super_admin") {
      const rows = await sql`
        SELECT id, name, branch_id, branch_name, role, username, nik_ktp, address, phone,
               base_monthly_pay, service_commission_rate, service_commission_type, product_commission_rate, product_commission_type, treatment_commissions
        FROM capsters
        ORDER BY id ASC
      `;
      return NextResponse.json({
        ok: true,
        capsters: rows.map((r) => ({
          id: r.id,
          name: r.name,
          branchId: r.branch_id,
          branchName: r.branch_name,
          role: r.role,
          username: r.username,
          nikKtp: r.nik_ktp,
          address: r.address,
          phone: r.phone,
          baseMonthlyPay: r.base_monthly_pay,
          serviceCommissionRate: r.service_commission_rate,
          serviceCommissionType: r.service_commission_type || "percent",
          productCommissionRate: r.product_commission_rate,
          productCommissionType: r.product_commission_type || "percent",
          treatmentCommissions: Array.isArray(r.treatment_commissions)
            ? r.treatment_commissions
            : typeof r.treatment_commissions === "string"
            ? JSON.parse(r.treatment_commissions)
            : [],
        })),
      });
    }

    // Public / branch_admin / capster safe projection (no KTP/address/password)
    const rows = await sql`
      SELECT id, name, branch_id, branch_name, role
      FROM capsters
      ORDER BY id ASC
    `;
    return NextResponse.json({
      ok: true,
      capsters: rows.map((r) => ({
        id: r.id,
        name: r.name,
        branchId: r.branch_id,
        branchName: r.branch_name,
        role: r.role,
      })),
    });
  } catch (err) {
    console.error("GET /api/capsters error:", err);
    return NextResponse.json({ ok: false, error: "Gagal mengambil data capster." }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const session = await getServerSession();
  if (!session || session.role !== "super_admin") {
    return NextResponse.json({ ok: false, error: "Hanya Super Admin yang dapat menambah capster." }, { status: 403 });
  }

  try {
    const body = await req.json();
    const sql = getDb();

    const id = String(body.id || "").trim();
    const name = String(body.name || "").trim();
    const branchId = body.branchId === "cabang2" ? "cabang2" : "cabang1";
    const branchName = branchId === "cabang1" ? "Studio 1 — Syeh Quro" : "Studio 2 — Telukjambe";
    const role = String(body.role || "Senior Barber").trim();
    const username = String(body.username || "").trim().toLowerCase();
    const rawPassword = String(body.password || `${username}123`).trim();
    const hashedPassword = hashPassword(rawPassword);
    const treatmentCommissions = Array.isArray(body.treatmentCommissions) ? body.treatmentCommissions : [];

    const serviceCommissionType = body.serviceCommissionType === "fixed" ? "fixed" : "percent";
    const productCommissionType = body.productCommissionType === "fixed" ? "fixed" : "percent";

    await sql`
      INSERT INTO capsters (
        id, name, branch_id, branch_name, role, username, password,
        nik_ktp, address, phone, base_monthly_pay, service_commission_rate, service_commission_type, product_commission_rate, product_commission_type, treatment_commissions
      ) VALUES (
        ${id}, ${name}, ${branchId}, ${branchName}, ${role}, ${username}, ${hashedPassword},
        ${String(body.nikKtp || "")}, ${String(body.address || "")}, ${String(body.phone || "")},
        ${Number(body.baseMonthlyPay) || 1300000}, ${Number(body.serviceCommissionRate) || 40}, ${serviceCommissionType}, ${Number(body.productCommissionRate) || 10}, ${productCommissionType}, ${JSON.stringify(treatmentCommissions)}::jsonb
      )
      ON CONFLICT (id) DO UPDATE SET
        name = EXCLUDED.name,
        branch_id = EXCLUDED.branch_id,
        branch_name = EXCLUDED.branch_name,
        role = EXCLUDED.role,
        nik_ktp = EXCLUDED.nik_ktp,
        address = EXCLUDED.address,
        phone = EXCLUDED.phone,
        base_monthly_pay = EXCLUDED.base_monthly_pay,
        service_commission_rate = EXCLUDED.service_commission_rate,
        service_commission_type = EXCLUDED.service_commission_type,
        product_commission_rate = EXCLUDED.product_commission_rate,
        product_commission_type = EXCLUDED.product_commission_type,
        treatment_commissions = EXCLUDED.treatment_commissions
    `;

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("POST /api/capsters error:", err);
    return NextResponse.json({ ok: false, error: "Gagal menyimpan data capster ke database." }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  const session = await getServerSession();
  if (!session || session.role !== "super_admin") {
    return NextResponse.json({ ok: false, error: "Hanya Super Admin yang dapat menghapus capster." }, { status: 403 });
  }

  try {
    const { searchParams } = new URL(req.url);
    const id = String(searchParams.get("id") || "").trim();
    if (!id) {
      return NextResponse.json({ ok: false, error: "ID capster wajib diisi." }, { status: 400 });
    }
    const sql = getDb();
    await sql`DELETE FROM capsters WHERE id = ${id}`;
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/capsters error:", err);
    return NextResponse.json({ ok: false, error: "Gagal menghapus capster." }, { status: 500 });
  }
}
