import crypto from "crypto";
import { NextResponse } from "next/server";
import { getPool } from "@/lib/db";
import { getServerSession } from "@/lib/auth";
import { readJsonWithLimit, verifyCsrfOrigin } from "@/lib/security";

const ALLOWED_PAYMENT_METHODS = new Set(["QRIS", "Tunai", "Transfer"]);

function parsePromoValidUntilYmd(raw: unknown): string | null {
  const s = String(raw || "").trim();
  if (!s) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const m = s.match(/(\d{1,2})\s+(Jan|Feb|Mar|Apr|Mei|Jun|Jul|Agu|Sep|Okt|Nov|Des)\s+(\d{4})/i);
  if (!m) return null;
  const months: Record<string, string> = {
    jan: "01", feb: "02", mar: "03", apr: "04", mei: "05", jun: "06",
    jul: "07", agu: "08", sep: "09", okt: "10", nov: "11", des: "12",
  };
  const mm = months[m[2].toLowerCase()];
  if (!mm) return null;
  return `${m[3]}-${mm}-${m[1].padStart(2, "0")}`;
}

function getTodayWibYmd(): string {
  return new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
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
    id?: unknown;
    invoiceNo?: unknown;
    branchId?: unknown;
    customerName?: unknown;
    customerPhone?: unknown;
    capsterId?: unknown;
    capsterName?: unknown;
    items?: unknown;
    promoCode?: unknown;
    redeemLoyaltyFree?: unknown;
    paymentMethod?: unknown;
    splitPayments?: unknown;
    bookingId?: unknown;
  }>(req, 32768);
  if (!parsed.ok) return parsed.response;

  const body = parsed.data;
  const bookingId = body.bookingId ? String(body.bookingId).trim().slice(0, 40) : null;
  const rawId = String(body.invoiceNo || body.id || "").trim();
  const id = /^INV-[A-Za-z0-9_-]{4,30}$/.test(rawId)
    ? rawId
    : `INV-${Date.now().toString().slice(-6)}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;
  const invoiceNo = id;

  const branchId =
    session.role === "branch_admin"
      ? session.branch === "cabang2"
        ? "cabang2"
        : "cabang1"
      : body.branchId === "cabang2"
      ? "cabang2"
      : "cabang1";
  const branchName =
    branchId === "cabang1" ? "Studio 1 — Syeh Quro" : "Studio 2 — Telukjambe";

  const customerName = String(body.customerName || "Pelanggan Studio").trim().slice(0, 120) || "Pelanggan Studio";
  const rawPhone = String(body.customerPhone || "").trim().slice(0, 30);
  const digitsPhone = rawPhone.replace(/\D/g, "");
  const customerPhone = digitsPhone.length >= 6 ? digitsPhone : rawPhone;
  const redeemLoyaltyFree = Boolean(body.redeemLoyaltyFree);
  const capsterIdInput = String(body.capsterId || "").trim().slice(0, 20);
  const capsterNameInput = String(body.capsterName || "").trim().slice(0, 120);
  const promoCode = body.promoCode ? String(body.promoCode).trim().toUpperCase().slice(0, 40) : null;
  const rawPayment = String(body.paymentMethod || "QRIS").trim();
  const isSplitPayment = rawPayment === "Split";
  let paymentMethod = ALLOWED_PAYMENT_METHODS.has(rawPayment) ? rawPayment : "QRIS";
  const parsedSplits: { method: string; amount: number }[] = [];
  if (isSplitPayment) {
    if (!Array.isArray(body.splitPayments) || body.splitPayments.length !== 2) {
      return NextResponse.json(
        { ok: false, error: "Split payment harus terdiri dari 2 metode pembayaran." },
        { status: 400 }
      );
    }
    for (const s of body.splitPayments) {
      if (!s || typeof s !== "object") {
        return NextResponse.json({ ok: false, error: "Format split payment tidak valid." }, { status: 400 });
      }
      const sObj = s as { method?: unknown; amount?: unknown };
      const m = String(sObj.method || "").trim();
      const amt = Math.round(Number(sObj.amount) || 0);
      if (!ALLOWED_PAYMENT_METHODS.has(m) || amt <= 0) {
        return NextResponse.json(
          { ok: false, error: "Metode dan nominal split payment harus valid dan lebih dari Rp 0." },
          { status: 400 }
        );
      }
      parsedSplits.push({ method: m, amount: amt });
    }
    if (parsedSplits[0].method === parsedSplits[1].method) {
      return NextResponse.json(
        { ok: false, error: "Pilih 2 metode pembayaran yang berbeda untuk split payment." },
        { status: 400 }
      );
    }
  }

  if (!Array.isArray(body.items) || body.items.length === 0 || body.items.length > 50) {
    return NextResponse.json(
      { ok: false, error: "Daftar item transaksi tidak valid." },
      { status: 400 }
    );
  }

  // Normalize and aggregate requested quantities by item key before locking
  const requestedItems: { id: string; name: string; quantity: number }[] = [];
  for (const rawItem of body.items) {
    if (!rawItem || typeof rawItem !== "object") {
      return NextResponse.json({ ok: false, error: "Format item tidak valid." }, { status: 400 });
    }
    const itemObj = rawItem as { id?: unknown; name?: unknown; quantity?: unknown };
    const itemId = String(itemObj.id || "").trim();
    const itemName = String(itemObj.name || "").trim();
    const qty = Math.floor(Number(itemObj.quantity) || 0);
    if (qty < 1 || qty > 99) {
      return NextResponse.json({ ok: false, error: "Jumlah item harus antara 1 dan 99." }, { status: 400 });
    }
    requestedItems.push({ id: itemId, name: itemName, quantity: qty });
  }

  // Aggregate product quantities per ST-* ID and sort ascending to prevent deadlocks
  const productQtyMap = new Map<string, number>();
  for (const item of requestedItems) {
    if (item.id.startsWith("ST-")) {
      productQtyMap.set(item.id, (productQtyMap.get(item.id) || 0) + item.quantity);
    }
  }
  const sortedProductIds = Array.from(productQtyMap.keys()).sort();

  const pool = getPool();
  await pool.query("ALTER TABLE inventory ADD COLUMN IF NOT EXISTS cost_price INTEGER NOT NULL DEFAULT 0");
  await pool.query(
    "ALTER TABLE transactions ADD COLUMN IF NOT EXISTS capster_id VARCHAR(20), ADD COLUMN IF NOT EXISTS capster_commission INTEGER, ADD COLUMN IF NOT EXISTS commission_snapshot JSONB"
  );
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    // 1. Idempotency check inside transaction
    const dupRes = await client.query(
      "SELECT id FROM transactions WHERE id = $1 LIMIT 1",
      [id]
    );
    if (dupRes.rows.length > 0) {
      await client.query("ROLLBACK");
      return NextResponse.json(
        { ok: false, error: "Transaksi duplikat terdeteksi." },
        { status: 409 }
      );
    }

    // 1b. Lock & validate linked booking row (FOR UPDATE) before other locks to prevent concurrent double-checkout and deadlocks
    if (bookingId) {
      const bkgLockRes = await client.query(
        `SELECT status
         FROM bookings
         WHERE id = $1 AND branch_id = $2
         LIMIT 1
         FOR UPDATE`,
        [bookingId, branchId]
      );
      if (bkgLockRes.rows.length === 0) {
        await client.query("ROLLBACK");
        return NextResponse.json(
          { ok: false, error: "Booking tidak ditemukan di cabang ini." },
          { status: 409 }
        );
      }
      const bkgStatus = String(bkgLockRes.rows[0].status || "");
      if (!["Menunggu", "Terkonfirmasi", "Sedang Dilayani"].includes(bkgStatus)) {
        await client.query("ROLLBACK");
        return NextResponse.json(
          { ok: false, error: `Booking sudah berstatus ${bkgStatus} dan tidak dapat di-checkout ulang.` },
          { status: 409 }
        );
      }
    }

    // 1c. Validate active capster against branch_id and load commission rules for snapshot
    const capRes = capsterIdInput
      ? await client.query(
          `SELECT id, name, branch_id, service_commission_rate, service_commission_type,
                  product_commission_rate, product_commission_type, treatment_commissions
           FROM capsters
           WHERE UPPER(id) = UPPER($1) AND branch_id = $2
           LIMIT 1`,
          [capsterIdInput, branchId]
        )
      : await client.query(
          `SELECT id, name, branch_id, service_commission_rate, service_commission_type,
                  product_commission_rate, product_commission_type, treatment_commissions
           FROM capsters
           WHERE LOWER(name) = LOWER($1) AND branch_id = $2
           LIMIT 1`,
          [capsterNameInput, branchId]
        );
    if (capRes.rows.length === 0) {
      await client.query("ROLLBACK");
      return NextResponse.json(
        { ok: false, error: "Capster tidak terdaftar atau tidak bertugas di cabang ini." },
        { status: 400 }
      );
    }
    const verifiedCapster = capRes.rows[0];
    const capsterId = String(verifiedCapster.id);
    const capsterName = String(verifiedCapster.name);

    // 2. Lock inventory rows in deterministic sorted order (FOR UPDATE)
    const invById = new Map<string, { id: string; name: string; stock: number; price: number; costPrice: number }>();
    if (sortedProductIds.length > 0) {
      const invLockRes = await client.query(
        `SELECT id, name, stock, price, COALESCE(cost_price, 0) AS cost_price
         FROM inventory
         WHERE id = ANY($1::text[]) AND branch_id = $2
         ORDER BY id ASC
         FOR UPDATE`,
        [sortedProductIds, branchId]
      );
      for (const row of invLockRes.rows) {
        invById.set(String(row.id), {
          id: String(row.id),
          name: String(row.name),
          stock: Number(row.stock) || 0,
          price: Math.max(0, Number(row.price) || 0),
          costPrice: Math.max(0, Number(row.cost_price) || 0),
        });
      }
      for (const prodId of sortedProductIds) {
        const neededQty = productQtyMap.get(prodId) || 0;
        const lockedInv = invById.get(prodId);
        if (!lockedInv) {
          await client.query("ROLLBACK");
          return NextResponse.json(
            { ok: false, error: `Produk ${prodId} tidak ditemukan di cabang ini.` },
            { status: 400 }
          );
        }
        if (lockedInv.stock < neededQty) {
          await client.query("ROLLBACK");
          return NextResponse.json(
            { ok: false, error: `Stok ${lockedInv.name} tidak mencukupi (tersisa ${lockedInv.stock}).` },
            { status: 409 }
          );
        }
      }
    }

    // 3. Fetch packages catalog inside transaction for service prices
    const pkgRes = await client.query("SELECT id, name, price FROM packages");
    const pkgById = new Map(pkgRes.rows.map((p) => [String(p.id), p]));
    const pkgByName = new Map(pkgRes.rows.map((p) => [String(p.name).toLowerCase(), p]));

    const verifiedItems: { id: string; name: string; price: number; costPrice: number; quantity: number; type: "service" | "product" }[] = [];
    let subtotal = 0;

    for (const reqItem of requestedItems) {
      if (reqItem.id.startsWith("ST-")) {
        const inv = invById.get(reqItem.id)!;
        subtotal += inv.price * reqItem.quantity;
        verifiedItems.push({
          id: inv.id,
          name: inv.name,
          price: inv.price,
          costPrice: inv.costPrice,
          quantity: reqItem.quantity,
          type: "product",
        });
      } else {
        const pkg = pkgById.get(reqItem.id) || pkgByName.get(reqItem.name.toLowerCase());
        if (!pkg) {
          await client.query("ROLLBACK");
          return NextResponse.json(
            { ok: false, error: `Layanan ${reqItem.name || reqItem.id} tidak ditemukan di katalog.` },
            { status: 400 }
          );
        }
        const unitPrice = Math.max(0, Number(pkg.price) || 0);
        subtotal += unitPrice * reqItem.quantity;
        verifiedItems.push({
          id: String(pkg.id),
          name: String(pkg.name),
          price: unitPrice,
          costPrice: 0,
          quantity: reqItem.quantity,
          type: "service",
        });
      }
    }

    // 4. Lock & validate promo_codes row inside transaction (FOR UPDATE)
    let promoDiscount = 0;
    let appliedPromoCode: string | null = null;
    let appliedPromoId: string | null = null;
    if (promoCode && promoCode !== "LOYALTY-6X-GRATIS" && promoCode !== "LOYALTY-GRATIS") {
      const promoRes = await client.query(
        `SELECT id, code, type, discount_value, min_order, max_discount, branch_id, is_active, valid_until
         FROM promo_codes
         WHERE UPPER(code) = $1
         LIMIT 1
         FOR UPDATE`,
        [promoCode]
      );
      if (promoRes.rows.length === 0) {
        await client.query("ROLLBACK");
        return NextResponse.json({ ok: false, error: "Kode promo tidak ditemukan." }, { status: 400 });
      }
      const promo = promoRes.rows[0];
      if (!promo.is_active) {
        await client.query("ROLLBACK");
        return NextResponse.json({ ok: false, error: "Kode promo sudah tidak aktif." }, { status: 400 });
      }
      const validUntilYmd = parsePromoValidUntilYmd(promo.valid_until);
      if (validUntilYmd && getTodayWibYmd() > validUntilYmd) {
        await client.query("ROLLBACK");
        return NextResponse.json(
          { ok: false, error: "Kode promo sudah kedaluwarsa (melewati masa berlaku)." },
          { status: 409 }
        );
      }
      if (promo.branch_id !== "all" && promo.branch_id !== branchId) {
        await client.query("ROLLBACK");
        return NextResponse.json({ ok: false, error: "Kode promo tidak berlaku di cabang ini." }, { status: 400 });
      }
      const minOrder = Number(promo.min_order) || 0;
      if (subtotal < minOrder) {
        await client.query("ROLLBACK");
        return NextResponse.json(
          { ok: false, error: `Minimal transaksi untuk promo ini Rp ${minOrder.toLocaleString("id-ID")}.` },
          { status: 400 }
        );
      }
      if (promo.type === "percentage") {
        const calc = Math.round((subtotal * (Number(promo.discount_value) || 0)) / 100);
        promoDiscount = promo.max_discount ? Math.min(calc, Number(promo.max_discount)) : calc;
      } else {
        promoDiscount = Math.min(Number(promo.discount_value) || 0, subtotal);
      }
      appliedPromoCode = String(promo.code);
      appliedPromoId = String(promo.id);
    }

    // 5. Lock & validate customer loyalty stamps inside transaction (FOR UPDATE)
    let loyaltyDiscount = 0;
    let verifiedRedeemLoyalty = false;
    let lockedCustomerExists = false;
    if (customerPhone && customerPhone !== "-") {
      // Advisory lock on customer phone handles concurrent first-time inserts as well as existing row FOR UPDATE
      await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`cust:${customerPhone}`]);
      const custRes = await client.query(
        "SELECT id, stamps_count FROM customers WHERE phone = $1 LIMIT 1 FOR UPDATE",
        [customerPhone]
      );
      lockedCustomerExists = custRes.rows.length > 0;
      const currentStamps = Number(custRes.rows[0]?.stamps_count) || 0;

      if (redeemLoyaltyFree) {
        const settingsRes = await client.query(
          "SELECT loyalty_target_cuts FROM studio_settings WHERE id = 'default' LIMIT 1"
        );
        const targetCuts = Math.max(1, Number(settingsRes.rows[0]?.loyalty_target_cuts) || 6);
        if (currentStamps < targetCuts) {
          await client.query("ROLLBACK");
          return NextResponse.json(
            { ok: false, error: `Cap loyalty belum mencukupi (${currentStamps}/${targetCuts}).` },
            { status: 400 }
          );
        }
        const firstService = verifiedItems.find((i) => i.type === "service") || verifiedItems[0];
        loyaltyDiscount = firstService
          ? Math.min(firstService.price, Math.max(0, subtotal - promoDiscount))
          : 0;
        verifiedRedeemLoyalty = true;
        if (!appliedPromoCode && loyaltyDiscount > 0) {
          appliedPromoCode = "LOYALTY-GRATIS";
        }
      }
    } else if (redeemLoyaltyFree) {
      await client.query("ROLLBACK");
      return NextResponse.json(
        { ok: false, error: "Nomor telepon pelanggan wajib diisi untuk klaim loyalty." },
        { status: 400 }
      );
    }

    const totalDiscount = promoDiscount + loyaltyDiscount;
    const totalAmount = Math.max(0, subtotal - totalDiscount);
    const status = "Lunas";

    if (isSplitPayment) {
      if (totalAmount === 0) {
        paymentMethod = "QRIS";
      } else {
        const splitSum = parsedSplits.reduce((sum, s) => sum + s.amount, 0);
        if (splitSum !== totalAmount) {
          await client.query("ROLLBACK");
          return NextResponse.json(
            {
              ok: false,
              error: `Total split payment (Rp ${splitSum.toLocaleString("id-ID")}) harus sama dengan total tagihan (Rp ${totalAmount.toLocaleString("id-ID")}).`,
            },
            { status: 400 }
          );
        }
        paymentMethod = `Split (${parsedSplits[0].method} Rp ${parsedSplits[0].amount.toLocaleString("id-ID")} + ${parsedSplits[1].method} Rp ${parsedSplits[1].amount.toLocaleString("id-ID")})`;
      }
    }

    // Compute authoritative capster commission snapshot at checkout time
    const settingsTimeRes = await client.query(
      "SELECT attendance_start_time, attendance_end_time FROM studio_settings WHERE id = 'default' LIMIT 1"
    );
    const startStr = String(settingsTimeRes.rows[0]?.attendance_start_time || "10:00");
    const endStr = String(settingsTimeRes.rows[0]?.attendance_end_time || "21:00");
    const [sH, sM] = startStr.split(":").map(Number);
    const [eH, eM] = endStr.split(":").map(Number);
    const startTotalMin = (sH || 10) * 60 + (sM || 0);
    const endTotalMin = (eH || 21) * 60 + (eM || 0);
    const nowWib = new Date(Date.now() + 7 * 60 * 60 * 1000);
    const nowWibMin = nowWib.getUTCHours() * 60 + nowWib.getUTCMinutes();
    const isOvertime = nowWibMin < startTotalMin || nowWibMin >= endTotalMin;

    const treatRules: { serviceName: string; type: "percent" | "fixed"; value: number }[] = Array.isArray(
      verifiedCapster.treatment_commissions
    )
      ? verifiedCapster.treatment_commissions
      : typeof verifiedCapster.treatment_commissions === "string"
      ? JSON.parse(verifiedCapster.treatment_commissions)
      : [];
    let treatmentComm = 0;
    let productComm = 0;
    let overtimeComm = 0;
    const productRate = Number(verifiedCapster.product_commission_rate) || 0;
    const productType = verifiedCapster.product_commission_type === "fixed" ? "fixed" : "percent";
    const serviceRate = Number(verifiedCapster.service_commission_rate) || 0;
    const serviceType = verifiedCapster.service_commission_type === "fixed" ? "fixed" : "percent";

    for (const vItem of verifiedItems) {
      if (vItem.type === "product") {
        productComm +=
          productType === "fixed"
            ? productRate * vItem.quantity
            : Math.round((vItem.price * vItem.quantity * productRate) / 100);
      } else {
        const itemLower = vItem.name.trim().toLowerCase();
        const matchedTreat =
          treatRules.find((r) => r.serviceName.trim().toLowerCase() === itemLower) ||
          treatRules.find(
            (r) =>
              itemLower.includes(r.serviceName.trim().toLowerCase()) ||
              r.serviceName.trim().toLowerCase().includes(itemLower)
          );
        if (matchedTreat) {
          treatmentComm +=
            matchedTreat.type === "fixed"
              ? (Number(matchedTreat.value) || 0) * vItem.quantity
              : Math.round((vItem.price * vItem.quantity * (Number(matchedTreat.value) || 0)) / 100);
        }
      }
    }
    if (isOvertime) {
      overtimeComm =
        serviceType === "fixed" ? serviceRate : Math.round((totalAmount * serviceRate) / 100);
    }
    const capsterCommission = treatmentComm + productComm + overtimeComm;
    const commissionSnapshot = {
      treatment: treatmentComm,
      product: productComm,
      overtime: overtimeComm,
      total: capsterCommission,
      serviceRate,
      serviceType,
      productRate,
      productType,
    };

    // 6. Execute writes atomically inside the locked transaction
    await client.query(
      `INSERT INTO transactions (
        id, invoice_no, branch_id, branch_name, customer_name, capster_id, capster_name,
        items, total_amount, discount_amount, promo_code, payment_method, status,
        capster_commission, commission_snapshot
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, $10, $11, $12, $13, $14, $15::jsonb)`,
      [
        id,
        invoiceNo,
        branchId,
        branchName,
        customerName,
        capsterId,
        capsterName,
        JSON.stringify(
          verifiedItems.map(({ id: itemId, name, price, costPrice, quantity, type }) => ({
            id: itemId,
            name,
            price,
            costPrice,
            quantity,
            type,
          }))
        ),
        totalAmount,
        totalDiscount,
        appliedPromoCode,
        paymentMethod,
        status,
        capsterCommission,
        JSON.stringify(commissionSnapshot),
      ]
    );

    for (const prodId of sortedProductIds) {
      const qty = productQtyMap.get(prodId) || 0;
      const updRes = await client.query(
        `UPDATE inventory
         SET stock = stock - $1, updated_at = NOW()
         WHERE id = $2 AND branch_id = $3 AND stock >= $1
         RETURNING id`,
        [qty, prodId, branchId]
      );
      if (updRes.rowCount !== 1) {
        throw new Error(`Concurrent stock failure for ${prodId}`);
      }
    }

    if (appliedPromoId) {
      await client.query(
        "UPDATE promo_codes SET used_count = used_count + 1 WHERE id = $1",
        [appliedPromoId]
      );
    }

    if (customerPhone && customerPhone !== "-") {
      const hasRegularHaircut = verifiedItems.some(
        (i) => i.type === "service" && i.name.trim().toLowerCase() === "haircut"
      );
      const stampIncrement = !verifiedRedeemLoyalty && hasRegularHaircut ? 1 : 0;

      if (lockedCustomerExists) {
        await client.query(
          `UPDATE customers
           SET name = $1,
               branch_id = $2,
               stamps_count = CASE WHEN $3::boolean THEN 0 ELSE stamps_count + $4::int END,
               total_spent = total_spent + $5,
               last_visit_at = NOW()
           WHERE phone = $6`,
          [
            customerName,
            branchId,
            verifiedRedeemLoyalty,
            stampIncrement,
            totalAmount,
            customerPhone,
          ]
        );
      } else {
        const custId = `CUST-${Date.now().toString().slice(-6)}-${crypto.randomBytes(2).toString("hex")}`;
        await client.query(
          `INSERT INTO customers (id, name, phone, branch_id, stamps_count, total_spent, last_visit_at)
           VALUES ($1, $2, $3, $4, $5, $6, NOW())`,
          [custId, customerName, customerPhone, branchId, stampIncrement, totalAmount]
        );
      }
    }

    let completedBookingId: string | null = null;
    if (bookingId) {
      const bkgUpdRes = await client.query(
        `UPDATE bookings
         SET status = 'Selesai'
         WHERE id = $1
           AND branch_id = $2
           AND status IN ('Menunggu', 'Terkonfirmasi', 'Sedang Dilayani')
         RETURNING id`,
        [bookingId, branchId]
      );
      if (bkgUpdRes.rowCount !== 1) {
        throw new Error(`Concurrent booking completion failure for ${bookingId}`);
      }
      completedBookingId = String(bkgUpdRes.rows[0].id);
    }

    await client.query("COMMIT");

    return NextResponse.json({
      ok: true,
      id,
      invoiceNo,
      capsterId,
      capsterName,
      capsterCommission,
      commissionSnapshot,
      totalAmount,
      discountAmount: totalDiscount,
      paymentMethod,
      promoCode: appliedPromoCode,
      completedBookingId,
      items: verifiedItems,
    });
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    const pgErr = err as { code?: string };
    if (pgErr?.code === "23505") {
      return NextResponse.json(
        { ok: false, error: "Transaksi duplikat terdeteksi." },
        { status: 409 }
      );
    }
    console.error("POST /api/transactions error:", err);
    return NextResponse.json({ ok: false, error: "Gagal menyimpan transaksi." }, { status: 500 });
  } finally {
    client.release();
  }
}
