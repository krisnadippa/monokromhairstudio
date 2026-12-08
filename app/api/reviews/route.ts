import crypto from "crypto";
import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import {
  checkRateLimit,
  getClientIp,
  rateLimitErrorResponse,
  readJsonWithLimit,
  verifyCsrfOrigin,
} from "@/lib/security";

export async function GET() {
  try {
    const sql = getDb();
    const rows = await sql`
      SELECT id, capster_id, capster_name, branch_id, customer_name, rating, date, service_name, comment, tags
      FROM capster_reviews
      ORDER BY created_at DESC
    `;
    return NextResponse.json({
      ok: true,
      reviews: rows.map((r) => ({
        id: r.id,
        capsterId: r.capster_id,
        capsterName: r.capster_name,
        branchId: r.branch_id,
        customerName: r.customer_name,
        rating: Number(r.rating) || 5,
        date: r.date || "",
        serviceName: r.service_name || "Haircut",
        comment: r.comment || "",
        tags: Array.isArray(r.tags) ? r.tags : [],
      })),
    });
  } catch (err) {
    console.error("GET /api/reviews error:", err);
    return NextResponse.json({ ok: false, error: "Gagal memuat penilaian." }, { status: 500 });
  }
}

export async function POST(req: Request) {
  if (!verifyCsrfOrigin(req)) {
    return NextResponse.json({ ok: false, error: "Forbidden origin." }, { status: 403 });
  }

  const ip = getClientIp(req);
  const rateCheck = await checkRateLimit("review_ip", ip);
  if (!rateCheck.allowed) {
    return rateLimitErrorResponse(rateCheck, "Terlalu banyak ulasan dikirim.");
  }

  const parsed = await readJsonWithLimit<{
    capsterId?: unknown;
    capsterName?: unknown;
    branchId?: unknown;
    customerName?: unknown;
    rating?: unknown;
    date?: unknown;
    serviceName?: unknown;
    comment?: unknown;
    tags?: unknown;
  }>(req, 8192);
  if (!parsed.ok) return parsed.response;

  try {
    const body = parsed.data;
    const capsterId = String(body.capsterId || "").trim().slice(0, 30);
    const capsterName = String(body.capsterName || "").trim().slice(0, 120);
    const branchId = body.branchId === "cabang2" ? "cabang2" : "cabang1";
    const customerName = String(body.customerName || "").trim().slice(0, 100);
    const rawRating = Number(body.rating);
    const rating = Number.isFinite(rawRating) ? Math.min(5, Math.max(1, Math.round(rawRating))) : 5;
    const date = String(body.date || "").trim().slice(0, 40);
    const serviceName = String(body.serviceName || "Haircut").trim().slice(0, 120);
    const comment = String(body.comment || "").trim().slice(0, 500);
    const tags = Array.isArray(body.tags)
      ? body.tags.slice(0, 8).map((t) => String(t).trim().slice(0, 40))
      : [];

    if (!customerName || !capsterName) {
      return NextResponse.json({ ok: false, error: "Nama pelanggan dan capster wajib diisi." }, { status: 400 });
    }

    const id = `REV-${Date.now().toString().slice(-5)}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;
    const sql = getDb();

    await sql`
      INSERT INTO capster_reviews (id, capster_id, capster_name, branch_id, customer_name, rating, date, service_name, comment, tags)
      VALUES (${id}, ${capsterId}, ${capsterName}, ${branchId}, ${customerName}, ${rating}, ${date}, ${serviceName}, ${comment}, ${JSON.stringify(tags)}::jsonb)
    `;

    return NextResponse.json({ ok: true, id });
  } catch (err) {
    console.error("POST /api/reviews error:", err);
    return NextResponse.json({ ok: false, error: "Gagal menyimpan penilaian." }, { status: 500 });
  }
}
