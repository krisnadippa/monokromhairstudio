import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const sql = getDb();
    const id = String(body.id || `REV-${Date.now().toString().slice(-5)}`);
    const capsterId = String(body.capsterId || "").trim();
    const capsterName = String(body.capsterName || "").trim();
    const branchId = body.branchId === "cabang2" ? "cabang2" : "cabang1";
    const customerName = String(body.customerName || "").trim();
    const rating = Number(body.rating) || 5;
    const date = String(body.date || "");
    const serviceName = String(body.serviceName || "Haircut");
    const comment = String(body.comment || "").trim();
    const tags = Array.isArray(body.tags) ? body.tags : [];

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
