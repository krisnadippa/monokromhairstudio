import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getServerSession } from "@/lib/auth";
import { splitAllPackagesToBranches, sortPackagesList } from "@/lib/packages";

export async function GET(req: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(req.url);
    const trxCursorIso = String(searchParams.get("trxCursorIso") || "").trim();
    const trxCursorId = String(searchParams.get("trxCursorId") || "").trim();
    const trxLimit = Math.max(50, Math.min(1000, Math.floor(Number(searchParams.get("trxLimit")) || 500)));
    const isTrxCursorMode = Boolean(trxCursorIso && trxCursorId);

    const sql = getDb();
    const isSuperAdmin = session.role === "super_admin";
    const isBranchAdmin = session.role === "branch_admin";
    const isCapster = session.role === "capster";
    const branch = session.branch;

    const safeQuery = async <T,>(label: string, fn: () => Promise<T[]>): Promise<T[]> => {
      try {
        return await fn();
      } catch (e) {
        console.error(`GET /api/workspace [${label}] error:`, e);
        return [];
      }
    };

    const [
      bookingsRows,
      trxRowsRaw,
      stockRows,
      promoRows,
      packageRowsRaw,
      attendanceRows,
      kasbonRows,
      reviewRows,
      capsterRows,
      capsterCommRows,
      customerRows,
      settingsRows,
      attendanceCountRows,
      expenseRows,
      payrollPaymentRows,
    ] = await Promise.all([
      safeQuery("bookings", () =>
        isTrxCursorMode
          ? Promise.resolve([])
          : isSuperAdmin
          ? sql`SELECT * FROM bookings ORDER BY created_at DESC, id DESC LIMIT 500`
          : sql`SELECT * FROM bookings WHERE branch_id = ${branch} ORDER BY created_at DESC, id DESC LIMIT 500`
      ),
      safeQuery("transactions", () => {
        const fetchLimit = trxLimit + 1;
        if (isTrxCursorMode) {
          return isSuperAdmin
            ? sql`SELECT * FROM transactions WHERE (created_at < ${trxCursorIso}::timestamptz OR (created_at = ${trxCursorIso}::timestamptz AND id < ${trxCursorId})) ORDER BY created_at DESC, id DESC LIMIT ${fetchLimit}`
            : sql`SELECT * FROM transactions WHERE branch_id = ${branch} AND (created_at < ${trxCursorIso}::timestamptz OR (created_at = ${trxCursorIso}::timestamptz AND id < ${trxCursorId})) ORDER BY created_at DESC, id DESC LIMIT ${fetchLimit}`;
        }
        return isSuperAdmin
          ? sql`SELECT * FROM transactions ORDER BY created_at DESC, id DESC LIMIT ${fetchLimit}`
          : sql`SELECT * FROM transactions WHERE branch_id = ${branch} ORDER BY created_at DESC, id DESC LIMIT ${fetchLimit}`;
      }),
      safeQuery("inventory", () =>
        isSuperAdmin
          ? sql`SELECT * FROM inventory ORDER BY id DESC`
          : isBranchAdmin
          ? sql`SELECT * FROM inventory WHERE branch_id = ${branch} ORDER BY id DESC`
          : Promise.resolve([])
      ),
      safeQuery("promo_codes", () =>
        isCapster
          ? Promise.resolve([])
          : isSuperAdmin
          ? sql`SELECT * FROM promo_codes ORDER BY created_at DESC`
          : sql`SELECT * FROM promo_codes WHERE is_active = TRUE ORDER BY created_at DESC`
      ),
      safeQuery("packages", () => sql`SELECT * FROM packages ORDER BY price ASC, id ASC`),
      safeQuery("attendance", () =>
        isTrxCursorMode
          ? Promise.resolve([])
          : isSuperAdmin
          ? sql`SELECT id, capster_id, capster_name, branch_id, role, clock_in, clock_out, status, date, (photo_url IS NOT NULL AND photo_url <> '') AS has_photo, late_minutes FROM attendance ORDER BY created_at DESC, id DESC LIMIT 600`
          : isBranchAdmin
          ? sql`SELECT id, capster_id, capster_name, branch_id, role, clock_in, clock_out, status, date, (photo_url IS NOT NULL AND photo_url <> '') AS has_photo, late_minutes FROM attendance WHERE branch_id = ${branch} ORDER BY created_at DESC, id DESC LIMIT 600`
          : sql`SELECT id, capster_id, capster_name, branch_id, role, clock_in, clock_out, status, date, (photo_url IS NOT NULL AND photo_url <> '') AS has_photo, late_minutes FROM attendance WHERE capster_id = ${session.capsterId || session.id} ORDER BY created_at DESC, id DESC LIMIT 600`
      ),
      safeQuery("kasbon", () =>
        isSuperAdmin
          ? sql`SELECT * FROM kasbon ORDER BY created_at DESC`
          : isBranchAdmin
          ? sql`SELECT * FROM kasbon WHERE branch_id = ${branch} ORDER BY created_at DESC`
          : sql`SELECT * FROM kasbon WHERE LOWER(capster_name) = LOWER(${session.name}) ORDER BY created_at DESC`
      ),
      safeQuery("capster_reviews", () =>
        isSuperAdmin
          ? sql`SELECT * FROM capster_reviews ORDER BY created_at DESC`
          : isBranchAdmin
          ? sql`SELECT * FROM capster_reviews WHERE branch_id = ${branch} ORDER BY created_at DESC`
          : sql`SELECT * FROM capster_reviews WHERE capster_id = ${session.capsterId || session.id} ORDER BY created_at DESC`
      ),
      safeQuery("capsters", () =>
        isSuperAdmin
          ? sql`SELECT id, name, branch_id, branch_name, role, username, nik_ktp, address, phone, base_monthly_pay, service_commission_rate, service_commission_type, product_commission_rate, product_commission_type, treatment_commissions, photo_url FROM capsters ORDER BY id ASC`
          : isBranchAdmin
          ? sql`SELECT id, name, branch_id, branch_name, role, photo_url FROM capsters WHERE branch_id = ${branch} ORDER BY id ASC`
          : sql`SELECT id, name, branch_id, branch_name, role, base_monthly_pay, service_commission_rate, service_commission_type, product_commission_rate, product_commission_type, treatment_commissions, photo_url FROM capsters WHERE id = ${session.capsterId || session.id} ORDER BY id ASC`
      ),
      safeQuery("capster_comm_rules", () =>
        isCapster
          ? Promise.resolve([])
          : sql`SELECT id, name, service_commission_rate, service_commission_type, product_commission_rate, product_commission_type, treatment_commissions FROM capsters`
      ),
      safeQuery("customers", () =>
        isCapster || isTrxCursorMode
          ? Promise.resolve([])
          : isSuperAdmin
          ? sql`SELECT id, name, phone, branch_id, stamps_count, total_spent, last_visit_at FROM customers ORDER BY last_visit_at DESC, id DESC LIMIT 1000`
          : sql`SELECT id, name, phone, branch_id, stamps_count, last_visit_at FROM customers ORDER BY last_visit_at DESC, id DESC LIMIT 1000`
      ),
      safeQuery("studio_settings", () =>
        sql`SELECT * FROM studio_settings WHERE id = 'default' LIMIT 1`
      ),
      safeQuery("attendance_counts", () =>
        isSuperAdmin
          ? sql`SELECT capster_id, COUNT(*)::int AS total_days FROM attendance GROUP BY capster_id`
          : isBranchAdmin
          ? sql`SELECT capster_id, COUNT(*)::int AS total_days FROM attendance WHERE branch_id = ${branch} GROUP BY capster_id`
          : sql`SELECT capster_id, COUNT(*)::int AS total_days FROM attendance WHERE capster_id = ${session.capsterId || session.id} GROUP BY capster_id`
      ),
      safeQuery("expenses", () =>
        isCapster
          ? Promise.resolve([])
          : isSuperAdmin
          ? sql`SELECT id, branch_id, branch_name, category, description, amount, expense_date, created_by, created_at FROM expenses ORDER BY expense_date DESC, created_at DESC LIMIT 300`
          : sql`SELECT id, branch_id, branch_name, category, description, amount, expense_date, created_by, created_at FROM expenses WHERE branch_id = ${branch} ORDER BY expense_date DESC, created_at DESC LIMIT 300`
      ),
      safeQuery("payroll_payments", () =>
        isSuperAdmin
          ? sql`SELECT id, capster_id, capster_name, branch_id, period_ym, base_pay_net, commission_total, total_paid, paid_by, paid_at FROM payroll_payments ORDER BY paid_at DESC LIMIT 300`
          : isBranchAdmin
          ? sql`SELECT id, capster_id, capster_name, branch_id, period_ym, base_pay_net, commission_total, total_paid, paid_by, paid_at FROM payroll_payments WHERE branch_id = ${branch} ORDER BY paid_at DESC LIMIT 300`
          : sql`SELECT id, capster_id, capster_name, branch_id, period_ym, base_pay_net, commission_total, total_paid, paid_by, paid_at FROM payroll_payments WHERE capster_id = ${session.capsterId || session.id} ORDER BY paid_at DESC LIMIT 100`
      ),
    ]);

    let packageRows = packageRowsRaw;
    if (packageRows.length > 0 && packageRows.every((p) => !p.branch_id || p.branch_id === "all")) {
      const migrated = await splitAllPackagesToBranches(sql);
      if (migrated) {
        packageRows = await safeQuery("packages_migrated", () => sql`SELECT * FROM packages ORDER BY price ASC, id ASC`);
      }
    }

    const attendanceStartTime = String(settingsRows[0]?.attendance_start_time || "10:00");
    const attendanceEndTime = String(settingsRows[0]?.attendance_end_time || "21:00");
    const loyaltyTargetCuts = Math.max(1, Number(settingsRows[0]?.loyalty_target_cuts) || 6);
    const maxKasbonAmount = Number(settingsRows[0]?.max_kasbon_amount) || 500000;
    const whatsappCabang1 = String(settingsRows[0]?.whatsapp_cabang1 || "");
    const whatsappCabang2 = String(settingsRows[0]?.whatsapp_cabang2 || "");
    const monthlyLeaveLimit = Math.max(0, Number(settingsRows[0]?.monthly_leave_limit ?? 4));
    const absencePenaltyPerDay = Math.max(0, Number(settingsRows[0]?.absence_penalty_per_day ?? 50000));
    const accumulateLeaveEnabled = settingsRows[0]?.accumulate_leave_enabled !== false;
    const latePenaltyPercent = Math.max(0, Math.min(100, Number(settingsRows[0]?.late_penalty_percent ?? 25)));
    const diagnosticsHeartbeatEnabled = settingsRows[0]?.diagnostics_heartbeat_enabled === true;
    let closedDates: string[] = [];
    try {
      const rawClosed = settingsRows[0]?.closed_dates;
      const parsedClosed = Array.isArray(rawClosed)
        ? rawClosed
        : typeof rawClosed === "string" && rawClosed.trim()
        ? JSON.parse(rawClosed)
        : [];
      if (Array.isArray(parsedClosed)) {
        closedDates = Array.from(
          new Set(parsedClosed.map((d) => String(d || "").trim()).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)))
        ).sort();
      }
    } catch {
      closedDates = [];
    }
    const [startH, startM] = attendanceStartTime.split(":").map(Number);
    const [endH, endM] = attendanceEndTime.split(":").map(Number);
    const startTotalMin = (startH || 10) * 60 + (startM || 0);
    const endTotalMin = (endH || 21) * 60 + (endM || 0);

    const hasMoreTransactions = trxRowsRaw.length > trxLimit;
    const trxRows = hasMoreTransactions ? trxRowsRaw.slice(0, trxLimit) : trxRowsRaw;
    const lastTrxRow = trxRows.length > 0 ? trxRows[trxRows.length - 1] : null;
    const nextTransactionsCursor =
      hasMoreTransactions && lastTrxRow?.created_at
        ? {
            createdAtIso: new Date(String(lastTrxRow.created_at)).toISOString(),
            id: String(lastTrxRow.id),
          }
        : null;

    return NextResponse.json({
      ok: true,
      bookings: bookingsRows.map((b) => ({
        id: b.id,
        customerName: b.customer_name,
        phone: b.phone,
        branchId: b.branch_id,
        branchName: b.branch_name,
        serviceName: b.service_name,
        capsterName: b.capster_name,
        bookingDate: b.booking_date,
        bookingTime: b.booking_time,
        status: b.status,
        notes: b.notes || "",
        createdAtIso: b.created_at ? new Date(String(b.created_at)).toISOString() : "",
        createdAt: b.created_at
          ? new Date(String(b.created_at)).toLocaleString("id-ID", {
              timeZone: "Asia/Jakarta",
              day: "numeric",
              month: "short",
              year: "numeric",
              hour: "2-digit",
              minute: "2-digit",
            }) + " WIB"
          : "Hari Ini",
      })),
      transactions: trxRows.map((t) => {
        const createdDt = t.created_at ? new Date(String(t.created_at)) : new Date();
        const wibHour = (createdDt.getUTCHours() + 7) % 24;
        const wibMin = createdDt.getUTCMinutes();
        const trxTotalMin = wibHour * 60 + wibMin;
        const isOvertime = trxTotalMin < startTotalMin || trxTotalMin >= endTotalMin;
        const parsedItems: { id?: string; name: string; price: number; costPrice?: number; quantity: number; type?: "service" | "product" }[] =
          typeof t.items === "string" ? JSON.parse(t.items) : t.items || [];
        const totalAmt = Number(t.total_amount) || 0;
        const parsedSnapshot =
          t.commission_snapshot && typeof t.commission_snapshot === "object"
            ? (t.commission_snapshot as { treatment?: number; product?: number; overtime?: number; total?: number })
            : typeof t.commission_snapshot === "string" && t.commission_snapshot.trim()
            ? (JSON.parse(t.commission_snapshot) as { treatment?: number; product?: number; overtime?: number; total?: number })
            : undefined;
        let capsterCommission =
          t.capster_commission !== null && t.capster_commission !== undefined
            ? Number(t.capster_commission) || 0
            : 0;
        if (t.capster_commission === null || t.capster_commission === undefined) {
          const capIdStr = String(t.capster_id || "").trim().toUpperCase();
          const capNameLower = String(t.capster_name || "").trim().toLowerCase();
          const capRule = capIdStr
            ? capsterCommRows.find((c) => String(c.id || "").trim().toUpperCase() === capIdStr)
            : capsterCommRows.find((c) => String(c.name || "").trim().toLowerCase() === capNameLower);
          if (capRule && t.status === "Lunas") {
            const treatRules: { serviceName: string; type: "percent" | "fixed"; value: number }[] = Array.isArray(capRule.treatment_commissions)
              ? capRule.treatment_commissions
              : typeof capRule.treatment_commissions === "string"
              ? JSON.parse(capRule.treatment_commissions)
              : [];
            for (const item of parsedItems) {
              const qty = Number(item.quantity) || 1;
              const price = Number(item.price) || 0;
              const isProduct = item.type === "product" || String(item.id || "").startsWith("ST-");
              if (isProduct) {
                const pRate = Number(capRule.product_commission_rate) || 0;
                capsterCommission +=
                  capRule.product_commission_type === "fixed"
                    ? pRate * qty
                    : Math.round((price * qty * pRate) / 100);
              } else {
                const itemLower = item.name.trim().toLowerCase();
                const matchedTreat =
                  treatRules.find((r) => r.serviceName.trim().toLowerCase() === itemLower) ||
                  treatRules.find(
                    (r) =>
                      itemLower.includes(r.serviceName.trim().toLowerCase()) ||
                      r.serviceName.trim().toLowerCase().includes(itemLower)
                  );
                if (matchedTreat) {
                  capsterCommission +=
                    matchedTreat.type === "fixed"
                      ? (Number(matchedTreat.value) || 0) * qty
                      : Math.round((price * qty * (Number(matchedTreat.value) || 0)) / 100);
                }
              }
            }
            if (isOvertime) {
              const sRate = Number(capRule.service_commission_rate) || 0;
              capsterCommission +=
                capRule.service_commission_type === "fixed"
                  ? sRate
                  : Math.round((totalAmt * sRate) / 100);
            }
          }
        }
        return {
          id: t.id,
          invoiceNo: t.invoice_no,
          branchId: t.branch_id,
          branchName: t.branch_name,
          customerName: t.customer_name,
          capsterId: t.capster_id ? String(t.capster_id) : undefined,
          capsterName: t.capster_name,
          items: parsedItems,
          totalAmount: totalAmt,
          capsterCommission,
          commissionSnapshot: parsedSnapshot,
          discountAmount: t.discount_amount ? Number(t.discount_amount) : undefined,
          promoCode: t.promo_code || undefined,
          isOvertime,
          paymentMethod: t.payment_method,
          status: t.status,
          createdAtIso: createdDt.toISOString(),
          timestamp: t.created_at
            ? createdDt.toLocaleString("id-ID", {
                timeZone: "Asia/Jakarta",
                day: "numeric",
                month: "short",
                year: "numeric",
                hour: "2-digit",
                minute: "2-digit",
              }) + " WIB"
            : "Hari Ini",
        };
      }),
      inventory: stockRows.map((s) => ({
        id: s.id,
        name: s.name,
        branchId: s.branch_id,
        category: s.category,
        stock: Number(s.stock),
        minStock: Number(s.min_stock),
        unit: s.unit,
        price: Number(s.price),
        costPrice: Math.max(0, Number(s.cost_price) || 0),
      })),
      promos: promoRows.map((p) => ({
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
      packages: sortPackagesList(
        packageRows.map((pkg) => ({
          id: pkg.id,
          name: pkg.name,
          desc: pkg.description || "",
          duration: pkg.duration,
          price: Number(pkg.price),
          branchId: String(pkg.branch_id || "all"),
        }))
      ),
      attendance: attendanceRows.map((a) => ({
        id: a.id,
        capsterId: a.capster_id,
        capsterName: a.capster_name,
        branchId: a.branch_id,
        role: a.role,
        clockIn: a.clock_in,
        clockOut: a.clock_out,
        status: a.status,
        date: a.date,
        hasPhoto: Boolean(a.has_photo),
        lateMinutes: Number(a.late_minutes || 0),
      })),
      attendanceCounts: Object.fromEntries(
        attendanceCountRows.map((r) => [String(r.capster_id), Number(r.total_days) || 0])
      ),
      kasbon: kasbonRows.map((k) => ({
        id: k.id,
        capsterName: k.capster_name,
        branchId: k.branch_id,
        nominal: Number(k.nominal),
        reason: k.reason,
        date: k.date,
        status: k.status,
      })),
      reviews: reviewRows.map((r) => ({
        id: r.id,
        capsterId: r.capster_id,
        capsterName: r.capster_name,
        branchId: r.branch_id,
        customerName: r.customer_name,
        rating: Number(r.rating),
        date: r.date,
        serviceName: r.service_name,
        comment: r.comment,
        tags: typeof r.tags === "string" ? JSON.parse(r.tags) : r.tags || [],
      })),
      capsters: capsterRows.map((c) => ({
        id: c.id,
        name: c.name,
        branchId: c.branch_id,
        branchName: c.branch_name,
        role: c.role,
        username: c.username,
        nikKtp: c.nik_ktp,
        address: c.address,
        phone: c.phone,
        baseMonthlyPay: isBranchAdmin ? undefined : Number(c.base_monthly_pay || 1300000),
        serviceCommissionRate: isBranchAdmin ? undefined : Number(c.service_commission_rate || 40),
        serviceCommissionType: isBranchAdmin ? undefined : c.service_commission_type === "fixed" ? "fixed" : "percent",
        productCommissionRate: isBranchAdmin ? undefined : Number(c.product_commission_rate || 10),
        productCommissionType: isBranchAdmin ? undefined : c.product_commission_type === "fixed" ? "fixed" : "percent",
        treatmentCommissions: isBranchAdmin
          ? []
          : Array.isArray(c.treatment_commissions)
          ? c.treatment_commissions
          : typeof c.treatment_commissions === "string"
          ? JSON.parse(c.treatment_commissions)
          : [],
        photoUrl: c.photo_url || null,
      })),
      customers: customerRows.map((c) => ({
        id: c.id,
        name: c.name,
        phone: c.phone,
        branchId: c.branch_id,
        stampsCount: Number(c.stamps_count) || 0,
        totalSpent: isSuperAdmin ? Number(c.total_spent) || 0 : 0,
        lastVisitAt: c.last_visit_at
          ? new Date(String(c.last_visit_at)).toLocaleString("id-ID", {
              timeZone: "Asia/Jakarta",
              day: "numeric",
              month: "short",
              year: "numeric",
              hour: "2-digit",
              minute: "2-digit",
            }) + " WIB"
          : "-",
      })),
      expenses: expenseRows.map((e) => ({
        id: String(e.id),
        branchId: e.branch_id === "cabang2" ? "cabang2" : "cabang1",
        branchName: String(e.branch_name),
        category: String(e.category),
        description: String(e.description),
        amount: Number(e.amount) || 0,
        expenseDate: String(e.expense_date),
        createdBy: String(e.created_by),
        createdAtIso: e.created_at ? new Date(String(e.created_at)).toISOString() : undefined,
      })),
      payrollPayments: payrollPaymentRows.map((p) => ({
        id: String(p.id),
        capsterId: String(p.capster_id),
        capsterName: String(p.capster_name),
        branchId: p.branch_id === "cabang2" ? "cabang2" : "cabang1",
        periodYm: String(p.period_ym),
        basePayNet: Number(p.base_pay_net) || 0,
        commissionTotal: Number(p.commission_total) || 0,
        totalPaid: Number(p.total_paid) || 0,
        paidBy: String(p.paid_by),
        paidAtIso: p.paid_at ? new Date(String(p.paid_at)).toISOString() : undefined,
      })),
      settings: {
        attendanceStartTime,
        attendanceEndTime,
        loyaltyTargetCuts,
        maxKasbonAmount,
        whatsappCabang1,
        whatsappCabang2,
        monthlyLeaveLimit,
        absencePenaltyPerDay,
        accumulateLeaveEnabled,
        latePenaltyPercent,
        diagnosticsHeartbeatEnabled,
        closedDates,
      },
      pagination: {
        bookingsLimit: 500,
        transactionsLimit: trxLimit,
        hasMoreTransactions,
        nextTransactionsCursor,
        customersLimit: 1000,
        attendanceLimit: 600,
      },
    },
    {
      headers: {
        "Cache-Control": "no-store, no-cache, must-revalidate, private",
      },
    });
  } catch (err) {
    console.error("GET /api/workspace error:", err);
    return NextResponse.json({ ok: false, error: "Gagal memuat data workspace." }, { status: 500 });
  }
}
