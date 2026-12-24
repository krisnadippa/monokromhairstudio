import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import {
  SESSION_COOKIE_NAME,
  SESSION_MAX_AGE_SECONDS,
  getSessionCookieOptions,
  safeCompare,
  signSessionToken,
  verifyPassword,
} from "@/lib/auth";
import {
  checkRateLimit,
  getClientIp,
  rateLimitErrorResponse,
  readJsonWithLimit,
  verifyCsrfOrigin,
} from "@/lib/security";

function getStaticAdminAccounts() {
  return [
    {
      identifiers: ["monokromstudio", "superadmin@monokrom.studio", "owner@monokrom.studio", "superadmin", "admin"],
      password: process.env.SUPERADMIN_PASSWORD?.trim() || "",
      session: {
        id: "ADMIN-01",
        capsterId: "ADMIN-01",
        name: "Owner",
        email: "superadmin@monokrom.studio",
        role: "super_admin" as const,
        branch: "all" as const,
        branchName: "Semua Cabang (Konsolidasi)",
        position: "Studio Owner & Super Admin",
      },
    },
    {
      identifiers: ["syeqhuro", "admin1@monokrom.studio", "cabang1@monokrom.studio", "syehquro@monokrom.studio", "admin1", "cabang1"],
      password: process.env.BRANCH1_PASSWORD?.trim() || "",
      session: {
        id: "ADM-CB1",
        name: "Admin Studio 1 (Syeh Quro)",
        email: "admin1@monokrom.studio",
        role: "branch_admin" as const,
        branch: "cabang1" as const,
        branchName: "Studio 1 — Syeh Quro",
        position: "Admin Kasir & Operasional Cabang 1",
      },
    },
    {
      identifiers: ["telukjambe", "admin2@monokrom.studio", "cabang2@monokrom.studio", "telukjambe@monokrom.studio", "admin2", "cabang2"],
      password: process.env.BRANCH2_PASSWORD?.trim() || "",
      session: {
        id: "ADM-CB2",
        name: "Admin Studio 2 (Telukjambe)",
        email: "admin2@monokrom.studio",
        role: "branch_admin" as const,
        branch: "cabang2" as const,
        branchName: "Studio 2 — Telukjambe",
        position: "Admin Kasir & Operasional Cabang 2",
      },
    },
  ];
}

export async function POST(req: Request) {
  if (!verifyCsrfOrigin(req)) {
    return NextResponse.json({ ok: false, error: "Forbidden origin." }, { status: 403 });
  }

  const ip = getClientIp(req);
  const ipLimit = await checkRateLimit("login_ip", ip);
  if (!ipLimit.allowed) {
    return rateLimitErrorResponse(ipLimit, "Terlalu banyak percobaan login.");
  }

  const parsed = await readJsonWithLimit<{ identifier?: unknown; email?: unknown; password?: unknown }>(req, 4096);
  if (!parsed.ok) return parsed.response;

  try {
    const body = parsed.data;
    const cleanIdentifier = String(body.identifier || body.email || "").trim().toLowerCase();
    const cleanPassword = String(body.password || "").trim();

    if (!cleanIdentifier || !cleanPassword) {
      return NextResponse.json(
        { ok: false, error: "Username/Email dan Password wajib diisi." },
        { status: 400 }
      );
    }

    const idLimit = await checkRateLimit("login_id", `${ip}:${cleanIdentifier}`);
    if (!idLimit.allowed) {
      return rateLimitErrorResponse(idLimit, "Terlalu banyak percobaan login.");
    }

    // 1. Check Static Admin / Branch Admin Accounts (no hardcoded fallback passwords)
    const matchedAdmin = getStaticAdminAccounts().find(
      (acc) =>
        acc.password.length > 0 &&
        acc.identifiers.includes(cleanIdentifier) &&
        safeCompare(cleanPassword, acc.password)
    );

    if (matchedAdmin) {
      const token = signSessionToken(matchedAdmin.session);
      const res = NextResponse.json({
        ok: true,
        user: matchedAdmin.session,
        message: "Login Success",
      });
      res.cookies.set(SESSION_COOKIE_NAME, token, getSessionCookieOptions(SESSION_MAX_AGE_SECONDS));
      return res;
    }

    // 2. Check Registered Capsters in Neon PostgreSQL
    try {
      const sql = getDb();
      const usernameGuess = cleanIdentifier.replace("@monokrom.studio", "");
      const rows = await sql`
        SELECT id, name, branch_id, branch_name, role, username, password
        FROM capsters
        WHERE LOWER(username) = ${usernameGuess}
           OR LOWER(id) = ${cleanIdentifier}
        LIMIT 1
      `;

      if (rows.length > 0) {
        const cap = rows[0];
        const valid = verifyPassword(cleanPassword, String(cap.password || ""));
        if (valid) {
          const capSession = {
            id: String(cap.id),
            capsterId: String(cap.id),
            name: String(cap.name),
            email: `${String(cap.username)}@monokrom.studio`,
            role: "capster" as const,
            branch: (cap.branch_id === "cabang2" ? "cabang2" : "cabang1") as "cabang1" | "cabang2",
            branchName: String(cap.branch_name),
            position: String(cap.role),
          };
          const token = signSessionToken(capSession);
          const res = NextResponse.json({
            ok: true,
            user: capSession,
            message: "Login Success",
          });
          res.cookies.set(SESSION_COOKIE_NAME, token, getSessionCookieOptions(SESSION_MAX_AGE_SECONDS));
          return res;
        }
      }
    } catch (dbErr) {
      console.error("Neon DB login check error:", dbErr);
    }

    return NextResponse.json(
      { ok: false, error: "Username atau password salah." },
      { status: 401 }
    );
  } catch {
    return NextResponse.json(
      { ok: false, error: "Username atau password salah." },
      { status: 400 }
    );
  }
}
