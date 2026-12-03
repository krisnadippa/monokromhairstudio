import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export async function GET() {
  try {
    const sql = getDb();
    const result = await sql`SELECT NOW() AS server_time`;
    return NextResponse.json({
      ok: true,
      database: "Neon PostgreSQL",
      serverTime: result[0]?.server_time,
    });
  } catch {
    return NextResponse.json(
      {
        ok: false,
        error: "Service unavailable",
      },
      { status: 500 }
    );
  }
}
