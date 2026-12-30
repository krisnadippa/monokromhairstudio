import crypto from "crypto";
import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getServerSession } from "@/lib/auth";
import { readJsonWithLimit, verifyCsrfOrigin } from "@/lib/security";

export async function GET(req: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const id = String(searchParams.get("id") || "").trim().slice(0, 40);
  if (!id) {
    return NextResponse.json({ ok: false, error: "ID presensi wajib diisi." }, { status: 400 });
  }

  try {
    const sql = getDb();
    const rows =
      session.role === "super_admin"
        ? await sql`SELECT photo_url FROM attendance WHERE id = ${id} LIMIT 1`
        : session.role === "branch_admin"
        ? await sql`SELECT photo_url FROM attendance WHERE id = ${id} AND branch_id = ${session.branch} LIMIT 1`
        : await sql`SELECT photo_url FROM attendance WHERE id = ${id} AND capster_id = ${session.capsterId || session.id} LIMIT 1`;

    if (rows.length === 0) {
      return NextResponse.json({ ok: false, error: "Foto presensi tidak ditemukan." }, { status: 404 });
    }

    return NextResponse.json(
      { ok: true, photoUrl: rows[0].photo_url || null },
      { headers: { "Cache-Control": "no-store, private" } }
    );
  } catch (err) {
    console.error("GET /api/attendance error:", err);
    return NextResponse.json({ ok: false, error: "Gagal memuat foto presensi." }, { status: 500 });
  }
}

export async function POST(req: Request) {
  if (!verifyCsrfOrigin(req)) {
    return NextResponse.json({ ok: false, error: "Forbidden origin." }, { status: 403 });
  }

  const session = await getServerSession();
  if (!session || session.role !== "branch_admin") {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 403 });
  }

  const parsed = await readJsonWithLimit<Record<string, unknown>>(req, 1572864);
  if (!parsed.ok) return parsed.response;

  try {
    const body = parsed.data;
    const sql = getDb();

    // Force branchId from authenticated session (never trust body.branchId)
    const branchId = session.branch === "cabang2" ? "cabang2" : "cabang1";
    const capsterIdInput = String(body.capsterId || "").trim().slice(0, 30);

    if (!capsterIdInput) {
      return NextResponse.json(
        { ok: false, error: "ID Capster wajib diisi." },
        { status: 400 }
      );
    }

    // Verify capster exists in DB and belongs to this branch_admin's branch
    const capRows = await sql`
      SELECT id, name, branch_id, role
      FROM capsters
      WHERE UPPER(id) = UPPER(${capsterIdInput})
      LIMIT 1
    `;

    if (capRows.length === 0) {
      return NextResponse.json(
        { ok: false, error: "ID Capster tidak terdaftar." },
        { status: 404 }
      );
    }

    const cap = capRows[0];
    if (String(cap.branch_id) !== branchId) {
      return NextResponse.json(
        { ok: false, error: "Capster bukan berasal dari cabang Anda." },
        { status: 403 }
      );
    }

    // Use authoritative capster identity from DB and server-generated attendance ID
    const id = `ATT-${Date.now().toString().slice(-5)}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;
    const capsterId = String(cap.id);
    const capsterName = String(cap.name);
    const role = String(cap.role || "Barber");
    const clockIn = String(body.clockIn || "").slice(0, 40);
    const clockOut = String(body.clockOut || "Belum").slice(0, 40);
    const status = body.status === "Terlambat" ? "Terlambat" : "Tepat Waktu";
    const date = String(body.date || "").slice(0, 60);
    let photoUrl: string | null = null;
    if (body.photoUrl !== undefined && body.photoUrl !== null && String(body.photoUrl).trim() !== "") {
      const rawPhoto = String(body.photoUrl).trim();
      const match = rawPhoto.match(/^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/i);
      if (!match) {
        return NextResponse.json(
          { ok: false, error: "Format foto presensi harus berupa gambar JPEG, PNG, atau WebP." },
          { status: 400 }
        );
      }
      const b64Buf = Buffer.from(match[2], "base64");
      if (b64Buf.length === 0 || b64Buf.length > 1_048_576) {
        return NextResponse.json(
          { ok: false, error: "Ukuran foto presensi maksimal 1 MB." },
          { status: 400 }
        );
      }
      const fmt = match[1].toLowerCase();
      const isJpeg = b64Buf.length >= 3 && b64Buf[0] === 0xff && b64Buf[1] === 0xd8 && b64Buf[2] === 0xff;
      const isPng = b64Buf.length >= 4 && b64Buf[0] === 0x89 && b64Buf[1] === 0x50 && b64Buf[2] === 0x4e && b64Buf[3] === 0x47;
      const isWebp =
        b64Buf.length >= 12 &&
        b64Buf.subarray(0, 4).toString("ascii") === "RIFF" &&
        b64Buf.subarray(8, 12).toString("ascii") === "WEBP";
      const validMagic =
        ((fmt === "jpeg" || fmt === "jpg") && isJpeg) ||
        (fmt === "png" && isPng) ||
        (fmt === "webp" && isWebp);
      if (!validMagic) {
        return NextResponse.json(
          { ok: false, error: "Isi file foto tidak cocok dengan tipe gambar yang diizinkan." },
          { status: 400 }
        );
      }
      photoUrl = rawPhoto;
    }
    const lateMinutes = Math.max(0, Math.floor(Number(body.lateMinutes) || 0));

    await sql`
      INSERT INTO attendance (id, capster_id, capster_name, branch_id, role, clock_in, clock_out, status, date, photo_url, late_minutes)
      VALUES (${id}, ${capsterId}, ${capsterName}, ${branchId}, ${role}, ${clockIn}, ${clockOut}, ${status}, ${date}, ${photoUrl}, ${lateMinutes})
    `;

    return NextResponse.json({ ok: true, id });
  } catch (err) {
    console.error("POST /api/attendance error:", err);
    return NextResponse.json({ ok: false, error: "Gagal menyimpan presensi." }, { status: 500 });
  }
}

function parseClockMinutes(str: string): number | null {
  const m = String(str || "").match(/(\d{1,2})[:.](\d{2})/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (!Number.isFinite(h) || !Number.isFinite(min) || h < 0 || h > 23 || min < 0 || min > 59) {
    return null;
  }
  return h * 60 + min;
}

function formatWibTime(raw: string): string | null {
  const m = String(raw || "").trim().match(/^(\d{1,2})[:.](\d{2})(?:\s*WIB)?$/i);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (!Number.isFinite(h) || !Number.isFinite(min) || h < 0 || h > 23 || min < 0 || min > 59) {
    return null;
  }
  return `${String(h).padStart(2, "0")}.${String(min).padStart(2, "0")} WIB`;
}

export async function PATCH(req: Request) {
  if (!verifyCsrfOrigin(req)) {
    return NextResponse.json({ ok: false, error: "Forbidden origin." }, { status: 403 });
  }

  const session = await getServerSession();
  if (!session || (session.role !== "branch_admin" && session.role !== "super_admin")) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 403 });
  }

  const parsed = await readJsonWithLimit<{
    id?: unknown;
    clockIn?: unknown;
    clockOut?: unknown;
  }>(req, 4096);
  if (!parsed.ok) return parsed.response;

  try {
    const id = String(parsed.data.id || "").trim();
    if (!id) {
      return NextResponse.json({ ok: false, error: "ID presensi wajib diisi." }, { status: 400 });
    }

    const sql = getDb();

    if (session.role === "super_admin") {
      const existing = await sql`
        SELECT id, clock_in, clock_out
        FROM attendance
        WHERE id = ${id}
        LIMIT 1
      `;
      if (existing.length === 0) {
        return NextResponse.json({ ok: false, error: "Data presensi tidak ditemukan." }, { status: 404 });
      }

      const rawClockIn = String(parsed.data.clockIn ?? existing[0].clock_in ?? "").trim();
      const formattedClockIn = formatWibTime(rawClockIn);
      if (!formattedClockIn) {
        return NextResponse.json(
          { ok: false, error: "Format jam masuk tidak valid (gunakan JJ:MM, misal 10:00)." },
          { status: 400 }
        );
      }

      const rawClockOut = String(parsed.data.clockOut ?? existing[0].clock_out ?? "Belum").trim();
      let formattedClockOut = "Belum";
      if (rawClockOut && rawClockOut.toLowerCase() !== "belum") {
        const parsedOut = formatWibTime(rawClockOut);
        if (!parsedOut) {
          return NextResponse.json(
            { ok: false, error: "Format jam pulang tidak valid (gunakan JJ:MM atau 'Belum')." },
            { status: 400 }
          );
        }
        formattedClockOut = parsedOut;
      }

      const settingsRows = await sql`
        SELECT attendance_start_time FROM studio_settings WHERE id = 'default' LIMIT 1
      `;
      const startTimeStr = String(settingsRows[0]?.attendance_start_time || "10:00");
      const startMin = parseClockMinutes(startTimeStr) ?? 600;
      const inMin = parseClockMinutes(formattedClockIn);
      const lateMinutes = inMin !== null && inMin > startMin ? inMin - startMin : 0;
      const status = lateMinutes > 0 ? "Terlambat" : "Tepat Waktu";

      const updated = await sql`
        UPDATE attendance
        SET clock_in = ${formattedClockIn},
            clock_out = ${formattedClockOut},
            status = ${status},
            late_minutes = ${lateMinutes}
        WHERE id = ${id}
        RETURNING id, clock_in, clock_out, status, late_minutes
      `;

      return NextResponse.json({
        ok: true,
        id,
        clockIn: String(updated[0].clock_in),
        clockOut: String(updated[0].clock_out),
        status: String(updated[0].status),
        lateMinutes: Number(updated[0].late_minutes || 0),
      });
    }

    const branchId = session.branch === "cabang2" ? "cabang2" : "cabang1";
    const clockOutWib =
      new Date().toLocaleTimeString("id-ID", {
        timeZone: "Asia/Jakarta",
        hour: "2-digit",
        minute: "2-digit",
      }) + " WIB";

    const updated = await sql`
      UPDATE attendance
      SET clock_out = ${clockOutWib}
      WHERE id = ${id} AND branch_id = ${branchId} AND clock_out = 'Belum'
      RETURNING id, clock_out
    `;

    if (updated.length === 0) {
      return NextResponse.json(
        { ok: false, error: "Data presensi tidak ditemukan atau sudah absen pulang." },
        { status: 404 }
      );
    }

    return NextResponse.json({ ok: true, id, clockOut: String(updated[0].clock_out) });
  } catch (err) {
    console.error("PATCH /api/attendance error:", err);
    return NextResponse.json({ ok: false, error: "Gagal memperbarui presensi." }, { status: 500 });
  }
}
