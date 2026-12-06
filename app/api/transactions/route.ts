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

    const id = String(body.id || `INV-${Date.now().toString().slice(-6)}`);
    const invoiceNo = String(body.invoiceNo || id);
    const branchId = session.role === "branch_admin" ? session.branch : (body.branchId === "cabang2" ? "cabang2" : "cabang1");
    const branchName = branchId === "cabang1" ? "Studio 1 — Syeh Quro" : "Studio 2 — Telukjambe";
    const customerName = String(body.customerName || "Pelanggan Studio").trim();
    const customerPhone = String(body.customerPhone || "").trim();
    const redeemLoyaltyFree = Boolean(body.redeemLoyaltyFree);
    const capsterName = String(body.capsterName || "").trim();
    const items = Array.isArray(body.items) ? body.items : [];
    const totalAmount = Number(body.totalAmount) || 0;
    const discountAmount = Number(body.discountAmount) || 0;
    const promoCode = body.promoCode ? String(body.promoCode).trim().toUpperCase() : null;
    const paymentMethod = String(body.paymentMethod || "QRIS");
    const status = String(body.status || "Lunas");

    await sql`
      INSERT INTO transactions (
        id, invoice_no, branch_id, branch_name, customer_name, capster_name,
        items, total_amount, discount_amount, promo_code, payment_method, status
      ) VALUES (
        ${id}, ${invoiceNo}, ${branchId}, ${branchName}, ${customerName}, ${capsterName},
        ${JSON.stringify(items)}::jsonb, ${totalAmount}, ${discountAmount}, ${promoCode}, ${paymentMethod}, ${status}
      )
    `;

    // Decrement stock for any retail products in items
    for (const item of items) {
      if (item.id && String(item.id).startsWith("ST-")) {
        const qty = Number(item.quantity) || 1;
        await sql`
          UPDATE inventory
          SET stock = GREATEST(0, stock - ${qty}), updated_at = NOW()
          WHERE id = ${String(item.id)}
        `;
      }
    }

    // Increment promo usage count if promoCode used
    if (promoCode) {
      await sql`
        UPDATE promo_codes
        SET used_count = used_count + 1
        WHERE UPPER(code) = ${promoCode}
      `;
    }

    // Auto-stamp loyalty customer if phone number is provided
    if (customerPhone && customerPhone !== "-") {
      const custId = `CUST-${Date.now().toString().slice(-6)}`;
      if (redeemLoyaltyFree) {
        await sql`
          INSERT INTO customers (id, name, phone, branch_id, stamps_count, total_spent, last_visit_at)
          VALUES (${custId}, ${customerName}, ${customerPhone}, ${branchId}, 0, ${totalAmount}, NOW())
          ON CONFLICT (phone) DO UPDATE SET
            name = EXCLUDED.name,
            branch_id = EXCLUDED.branch_id,
            stamps_count = 0,
            total_spent = customers.total_spent + EXCLUDED.total_spent,
            last_visit_at = NOW()
        `;
      } else {
        await sql`
          INSERT INTO customers (id, name, phone, branch_id, stamps_count, total_spent, last_visit_at)
          VALUES (${custId}, ${customerName}, ${customerPhone}, ${branchId}, 1, ${totalAmount}, NOW())
          ON CONFLICT (phone) DO UPDATE SET
            name = EXCLUDED.name,
            branch_id = EXCLUDED.branch_id,
            stamps_count = customers.stamps_count + 1,
            total_spent = customers.total_spent + EXCLUDED.total_spent,
            last_visit_at = NOW()
        `;
      }
    }

    return NextResponse.json({ ok: true, id, invoiceNo });
  } catch (err) {
    console.error("POST /api/transactions error:", err);
    return NextResponse.json({ ok: false, error: "Gagal menyimpan transaksi." }, { status: 500 });
  }
}
