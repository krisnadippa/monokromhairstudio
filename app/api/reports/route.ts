import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getServerSession } from "@/lib/auth";

function getWibYmd(dateVal: string | Date): string {
  const dt = dateVal instanceof Date ? dateVal : new Date(dateVal);
  if (Number.isNaN(dt.getTime())) return "";
  return new Date(dt.getTime() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function getWibWeekBounds(selectedDateYmd: string): { startYmd: string; endYmd: string } {
  const [y, m, d] = selectedDateYmd.split("-").map(Number);
  const dt = new Date(Date.UTC(y || 2026, (m || 1) - 1, d || 1, 12, 0, 0));
  const day = dt.getUTCDay();
  const diffToMon = day === 0 ? -6 : 1 - day;
  const mon = new Date(dt.getTime() + diffToMon * 86400000);
  const sun = new Date(mon.getTime() + 6 * 86400000);
  return {
    startYmd: mon.toISOString().slice(0, 10),
    endYmd: sun.toISOString().slice(0, 10),
  };
}

function parseIndoShortDateToYmd(dateStr: string): string {
  const m = String(dateStr || "").match(/(\d{1,2})\s+(Jan|Feb|Mar|Apr|Mei|Jun|Jul|Agu|Sep|Okt|Nov|Des)\s+(\d{4})/i);
  if (!m) return "";
  const months: Record<string, string> = {
    jan: "01", feb: "02", mar: "03", apr: "04", mei: "05", jun: "06",
    jul: "07", agu: "08", sep: "09", okt: "10", nov: "11", des: "12",
  };
  const mm = months[m[2].toLowerCase()];
  if (!mm) return "";
  return `${m[3]}-${mm}-${m[1].padStart(2, "0")}`;
}

function normName(s: unknown): string {
  return String(s || "").trim().replace(/\s+/g, " ").toLowerCase();
}

export async function GET(req: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(req.url);
    const reqBranch = String(searchParams.get("branch") || "all");
    const effectiveBranch =
      session.role === "super_admin"
        ? reqBranch === "cabang1" || reqBranch === "cabang2"
          ? reqBranch
          : "all"
        : session.branch === "cabang2"
        ? "cabang2"
        : "cabang1";

    const periodMode = String(searchParams.get("periodMode") || "monthly");
    const todayWib = getWibYmd(new Date());
    const selectedDate = /^\d{4}-\d{2}-\d{2}$/.test(String(searchParams.get("selectedDate") || ""))
      ? String(searchParams.get("selectedDate"))
      : todayWib;
    const selectedMonth = Math.max(1, Math.min(12, Number(searchParams.get("selectedMonth")) || Number(todayWib.slice(5, 7))));
    const selectedYear = Math.max(2020, Math.min(2100, Number(searchParams.get("selectedYear")) || Number(todayWib.slice(0, 4))));
    const payrollYm = /^\d{4}-\d{2}$/.test(String(searchParams.get("payrollYm") || ""))
      ? String(searchParams.get("payrollYm"))
      : todayWib.slice(0, 7);

    const financeYm = `${selectedYear}-${String(selectedMonth).padStart(2, "0")}`;
    const weekBounds = getWibWeekBounds(selectedDate);

    const sql = getDb();

    const safeQuery = async <T,>(fn: () => Promise<T[]>): Promise<T[]> => {
      try {
        return await fn();
      } catch {
        return [];
      }
    };

    const [trxRows, capsterRows, expenseRows, payrollPayRows, settingsRows] = await Promise.all([
      safeQuery(() =>
        effectiveBranch === "all"
          ? sql`SELECT id, branch_id, capster_id, capster_name, items, total_amount, status, capster_commission, commission_snapshot, created_at FROM transactions WHERE status = 'Lunas' ORDER BY created_at DESC, id DESC`
          : sql`SELECT id, branch_id, capster_id, capster_name, items, total_amount, status, capster_commission, commission_snapshot, created_at FROM transactions WHERE branch_id = ${effectiveBranch} AND status = 'Lunas' ORDER BY created_at DESC, id DESC`
      ),
      safeQuery(() =>
        sql`SELECT id, name, service_commission_rate, service_commission_type, product_commission_rate, product_commission_type, treatment_commissions FROM capsters`
      ),
      safeQuery(() =>
        session.role === "capster"
          ? Promise.resolve([])
          : effectiveBranch === "all"
          ? sql`SELECT amount, expense_date FROM expenses`
          : sql`SELECT amount, expense_date FROM expenses WHERE branch_id = ${effectiveBranch}`
      ),
      safeQuery(() =>
        session.role === "capster"
          ? Promise.resolve([])
          : effectiveBranch === "all"
          ? sql`SELECT period_ym, base_pay_net, paid_at FROM payroll_payments`
          : sql`SELECT period_ym, base_pay_net, paid_at FROM payroll_payments WHERE branch_id = ${effectiveBranch}`
      ),
      safeQuery(() =>
        sql`SELECT attendance_start_time, attendance_end_time FROM studio_settings WHERE id = 'default' LIMIT 1`
      ),
    ]);

    const startStr = String(settingsRows[0]?.attendance_start_time || "10:00");
    const endStr = String(settingsRows[0]?.attendance_end_time || "21:00");
    const [sH, sM] = startStr.split(":").map(Number);
    const [eH, eM] = endStr.split(":").map(Number);
    const startMin = (sH || 10) * 60 + (sM || 0);
    const endMin = (eH || 21) * 60 + (eM || 0);

    const resolveCapsterAndBreakdown = (t: Record<string, unknown>) => {
      const parsedItems: { id?: string; name: string; price: number; costPrice?: number; quantity: number; type?: string }[] =
        typeof t.items === "string" ? JSON.parse(t.items) : (t.items as []) || [];
      const totalAmt = Number(t.total_amount) || 0;
      const cogs = parsedItems.reduce((sum, it) => {
        const isProd = it.type === "product" || String(it.id || "").startsWith("ST-");
        return isProd ? sum + (Number(it.costPrice) || 0) * (Number(it.quantity) || 1) : sum;
      }, 0);

      const capIdStr = String(t.capster_id || "").trim().toUpperCase();
      const capNameNorm = normName(t.capster_name);
      const matchedCap = capIdStr
        ? capsterRows.find((c) => String(c.id || "").trim().toUpperCase() === capIdStr)
        : capsterRows.find((c) => normName(c.name) === capNameNorm);
      const resolvedCapId = capIdStr || (matchedCap ? String(matchedCap.id).toUpperCase() : "");

      if (t.commission_snapshot && typeof t.commission_snapshot === "object") {
        const snap = t.commission_snapshot as { treatment?: number; product?: number; overtime?: number; total?: number };
        const treatment = Number(snap.treatment) || 0;
        const product = Number(snap.product) || 0;
        const overtime = Number(snap.overtime) || 0;
        const total = Number(snap.total ?? t.capster_commission) || treatment + product + overtime;
        return { resolvedCapId, capNameNorm, cogs, totalAmt, treatment, product, overtime, total };
      }

      const createdDt = t.created_at ? new Date(String(t.created_at)) : new Date();
      const wibMin = ((createdDt.getUTCHours() + 7) % 24) * 60 + createdDt.getUTCMinutes();
      const isOvertime = wibMin < startMin || wibMin >= endMin;

      let treatment = 0;
      let product = 0;
      let overtime = 0;
      if (matchedCap) {
        const treatRules: { serviceName: string; type: "percent" | "fixed"; value: number }[] = Array.isArray(
          matchedCap.treatment_commissions
        )
          ? matchedCap.treatment_commissions
          : typeof matchedCap.treatment_commissions === "string"
          ? JSON.parse(matchedCap.treatment_commissions)
          : [];
        for (const it of parsedItems) {
          const qty = Number(it.quantity) || 1;
          const price = Number(it.price) || 0;
          const isProd = it.type === "product" || String(it.id || "").startsWith("ST-");
          if (isProd) {
            const pRate = Number(matchedCap.product_commission_rate) || 0;
            product +=
              matchedCap.product_commission_type === "fixed"
                ? pRate * qty
                : Math.round((price * qty * pRate) / 100);
          } else {
            const itemLower = String(it.name || "").trim().toLowerCase();
            const rule =
              treatRules.find((r) => r.serviceName.trim().toLowerCase() === itemLower) ||
              treatRules.find(
                (r) =>
                  itemLower.includes(r.serviceName.trim().toLowerCase()) ||
                  r.serviceName.trim().toLowerCase().includes(itemLower)
              );
            if (rule) {
              treatment +=
                rule.type === "fixed"
                  ? (Number(rule.value) || 0) * qty
                  : Math.round((price * qty * (Number(rule.value) || 0)) / 100);
            }
          }
        }
        if (isOvertime) {
          const sRate = Number(matchedCap.service_commission_rate) || 0;
          overtime +=
            matchedCap.service_commission_type === "fixed"
              ? sRate
              : Math.round((totalAmt * sRate) / 100);
        }
      }
      const total =
        t.capster_commission !== null && t.capster_commission !== undefined
          ? Number(t.capster_commission) || 0
          : treatment + product + overtime;

      return { resolvedCapId, capNameNorm, cogs, totalAmt, treatment, product, overtime, total };
    };

    let financeIncome = 0;
    let financeCommission = 0;
    let financeCogs = 0;
    let financeTrxCount = 0;

    const payrollCommByCapsterId: Record<string, { serviceComm: number; productComm: number; treatmentComm: number; totalComm: number }> = {};

    for (const t of trxRows) {
      const ymd = t.created_at ? getWibYmd(String(t.created_at)) : "";
      if (!ymd) continue;
      const calc = resolveCapsterAndBreakdown(t);

      // 1. Finance period matching (WIB)
      const matchesFinance =
        periodMode === "daily"
          ? ymd === selectedDate
          : periodMode === "weekly"
          ? ymd >= weekBounds.startYmd && ymd <= weekBounds.endYmd
          : ymd.startsWith(financeYm);

      if (matchesFinance && session.role !== "capster") {
        financeIncome += calc.totalAmt;
        financeCommission += calc.total;
        financeCogs += calc.cogs;
        financeTrxCount += 1;
      }

      // 2. Payroll month matching (WIB)
      if (ymd.startsWith(payrollYm)) {
        const myCapId = session.role === "capster" ? String(session.capsterId || session.id).toUpperCase() : "";
        if (session.role === "capster" && calc.resolvedCapId !== myCapId) {
          continue;
        }
        const key = calc.resolvedCapId || `NAME:${calc.capNameNorm}`;
        if (!payrollCommByCapsterId[key]) {
          payrollCommByCapsterId[key] = { serviceComm: 0, productComm: 0, treatmentComm: 0, totalComm: 0 };
        }
        payrollCommByCapsterId[key].serviceComm += calc.overtime;
        payrollCommByCapsterId[key].productComm += calc.product;
        payrollCommByCapsterId[key].treatmentComm += calc.treatment;
        payrollCommByCapsterId[key].totalComm += calc.total;
      }
    }

    let financeExpense = 0;
    for (const e of expenseRows) {
      const ymd = String(e.expense_date || "");
      const matches =
        periodMode === "daily"
          ? ymd === selectedDate
          : periodMode === "weekly"
          ? ymd >= weekBounds.startYmd && ymd <= weekBounds.endYmd
          : ymd.startsWith(financeYm);
      if (matches) financeExpense += Number(e.amount) || 0;
    }

    let financePayrollBasePaid = 0;
    for (const p of payrollPayRows) {
      let matches = false;
      if (periodMode === "monthly") {
        matches = String(p.period_ym) === financeYm;
      } else if (p.paid_at) {
        const ymd = getWibYmd(String(p.paid_at));
        matches =
          periodMode === "daily"
            ? ymd === selectedDate
            : ymd >= weekBounds.startYmd && ymd <= weekBounds.endYmd;
      }
      if (matches) financePayrollBasePaid += Number(p.base_pay_net) || 0;
    }

    const financeNetProfit =
      financeIncome - financeCommission - financeCogs - financeExpense - financePayrollBasePaid;

    return NextResponse.json(
      {
        ok: true,
        financeSummary:
          session.role === "capster"
            ? null
            : {
                income: financeIncome,
                commission: financeCommission,
                cogs: financeCogs,
                expense: financeExpense,
                payrollBasePaid: financePayrollBasePaid,
                netProfit: financeNetProfit,
                trxCount: financeTrxCount,
              },
        payrollCommByCapsterId,
        payrollYm,
      },
      { headers: { "Cache-Control": "no-store, private" } }
    );
  } catch (err) {
    console.error("GET /api/reports error:", err);
    return NextResponse.json({ ok: false, error: "Gagal memuat agregasi laporan." }, { status: 500 });
  }
}
