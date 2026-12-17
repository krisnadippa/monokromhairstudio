import crypto from "crypto";
import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getServerSession } from "@/lib/auth";
import {
  ALLOWED_DIAGNOSTIC_CODES,
  APP_VERSION,
  DiagnosticErrorCode,
  generateDiagId,
  parseUserAgentSummary,
  sanitizeDiagText,
  sanitizeEndpointPath,
} from "@/lib/diagnostics";
import {
  checkRateLimit,
  getClientIp,
  rateLimitErrorResponse,
  readJsonWithLimit,
  verifyCsrfOrigin,
} from "@/lib/security";

export async function POST(req: Request) {
  if (!verifyCsrfOrigin(req)) {
    return NextResponse.json({ ok: false, error: "Forbidden origin." }, { status: 403 });
  }

  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const ip = getClientIp(req);
  const limit = await checkRateLimit("diag_ip", `${ip}:${session.id}`);
  if (!limit.allowed) {
    return rateLimitErrorResponse(limit, "Terlalu banyak laporan diagnostik.");
  }

  const parsed = await readJsonWithLimit<Record<string, unknown>>(req, 16384);
  if (!parsed.ok) return parsed.response;

  const body = parsed.data;
  const kind = body.kind === "heartbeat" ? "heartbeat" : "error";
  const uaSummary = parseUserAgentSummary(req.headers.get("user-agent") || undefined);
  const browser = sanitizeDiagText(body.browser || uaSummary.browser, 60) || "Unknown Browser";
  const os = sanitizeDiagText(body.os || uaSummary.os, 60) || "Unknown OS";

  // Authoritative identity from server session only (never trust client userId/role/branchId)
  const userId = String(session.id).slice(0, 40);
  const role = String(session.role).slice(0, 30);
  const branchId = String(session.branch || "all").slice(0, 20);

  try {
    const sql = getDb();

    if (kind === "heartbeat") {
      const deviceId = sanitizeDiagText(body.deviceId || "default", 40).replace(/[^a-zA-Z0-9_-]/g, "") || "default";
      const sessionKey = `${userId}:${deviceId}`.slice(0, 100);
      const activeTab = sanitizeDiagText(body.activeTab || "dashboard", 40) || "dashboard";
      const networkStatus = body.networkStatus === "offline" ? "offline" : "online";
      const visibilityState = sanitizeDiagText(body.visibilityState || "visible", 20) || "visible";
      const rawStatus = String(body.status || "active");
      const status = ["active", "background", "offline", "closed"].includes(rawStatus) ? rawStatus : "active";

      await sql`
        INSERT INTO diagnostics_heartbeats (
          session_key, user_id, role, branch_id, active_tab, browser, os, network_status, visibility_state, status, last_ping_at
        ) VALUES (
          ${sessionKey}, ${userId}, ${role}, ${branchId}, ${activeTab}, ${browser}, ${os}, ${networkStatus}, ${visibilityState}, ${status}, NOW()
        )
        ON CONFLICT (session_key) DO UPDATE SET
          role = EXCLUDED.role,
          branch_id = EXCLUDED.branch_id,
          active_tab = EXCLUDED.active_tab,
          browser = EXCLUDED.browser,
          os = EXCLUDED.os,
          network_status = EXCLUDED.network_status,
          visibility_state = EXCLUDED.visibility_state,
          status = EXCLUDED.status,
          last_ping_at = NOW()
      `;

      return NextResponse.json({ ok: true });
    }

    const rawCode = String(body.errorCode || "POS-UNKNOWN-001").trim() as DiagnosticErrorCode;
    const errorCode: DiagnosticErrorCode = ALLOWED_DIAGNOSTIC_CODES.has(rawCode)
      ? rawCode
      : "POS-UNKNOWN-001";

    const message = sanitizeDiagText(body.message || "Terjadi kendala saat memuat POS.", 500) || "Terjadi kendala saat memuat POS.";
    const stackTrace = sanitizeDiagText(body.stackTrace || "", 1500);
    const route = sanitizeEndpointPath(String(body.route || "/admin")) || "/admin";
    const endpoint = sanitizeEndpointPath(String(body.endpoint || ""));
    const httpStatus = body.httpStatus !== undefined && body.httpStatus !== null ? Math.max(0, Math.min(599, Math.floor(Number(body.httpStatus) || 0))) : null;
    const durationMs = body.durationMs !== undefined && body.durationMs !== null ? Math.max(0, Math.min(600000, Math.floor(Number(body.durationMs) || 0))) : null;
    const appVersion = sanitizeDiagText(body.appVersion || APP_VERSION, 30) || APP_VERSION;
    const networkStatus = body.networkStatus === "offline" ? "offline" : "online";
    const correlationId = sanitizeDiagText(body.correlationId || generateDiagId("COR"), 60);
    const errorId = sanitizeDiagText(body.errorId || generateDiagId("ERR"), 40) || generateDiagId("ERR");

    const utcDay = new Date().toISOString().slice(0, 10);
    const dedupSource = `${utcDay}|${errorCode}|${branchId}|${route}|${endpoint}|${message.slice(0, 160)}`;
    const dedupKey = crypto.createHash("sha256").update(dedupSource).digest("hex").slice(0, 48);

    await sql`
      INSERT INTO diagnostics_logs (
        id, dedup_key, error_code, message, stack_trace, user_id, role, branch_id,
        route, endpoint, http_status, duration_ms, browser, os, app_version,
        network_status, correlation_id, occurrence_count, first_seen_at, last_seen_at
      ) VALUES (
        ${errorId}, ${dedupKey}, ${errorCode}, ${message}, ${stackTrace || null}, ${userId}, ${role}, ${branchId},
        ${route}, ${endpoint || null}, ${httpStatus}, ${durationMs}, ${browser}, ${os}, ${appVersion},
        ${networkStatus}, ${correlationId || null}, 1, NOW(), NOW()
      )
      ON CONFLICT (dedup_key) DO UPDATE SET
        occurrence_count = diagnostics_logs.occurrence_count + 1,
        last_seen_at = NOW(),
        user_id = EXCLUDED.user_id,
        browser = EXCLUDED.browser,
        os = EXCLUDED.os,
        http_status = COALESCE(EXCLUDED.http_status, diagnostics_logs.http_status),
        duration_ms = COALESCE(EXCLUDED.duration_ms, diagnostics_logs.duration_ms),
        network_status = EXCLUDED.network_status
    `;

    return NextResponse.json({ ok: true, errorId });
  } catch (err) {
    console.error("POST /api/diagnostics error:", err);
    return NextResponse.json({ ok: false, error: "Gagal mencatat laporan diagnostik." }, { status: 500 });
  }
}

export async function GET(req: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  if (session.role !== "super_admin") {
    return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
  }

  try {
    const { searchParams } = new URL(req.url);
    const dateFilter = String(searchParams.get("date") || "").trim();
    const codeFilter = String(searchParams.get("code") || "").trim();
    const branchFilter = String(searchParams.get("branch") || "").trim();
    const browserFilter = String(searchParams.get("browser") || "").trim().toLowerCase();

    const sql = getDb();
    const [logsRows, heartbeatRows] = await Promise.all([
      sql`
        SELECT id, error_code, message, stack_trace, user_id, role, branch_id,
               route, endpoint, http_status, duration_ms, browser, os, app_version,
               network_status, correlation_id, occurrence_count, first_seen_at, last_seen_at
        FROM diagnostics_logs
        ORDER BY last_seen_at DESC
        LIMIT 200
      `,
      sql`
        SELECT session_key, user_id, role, branch_id, active_tab, browser, os,
               network_status, visibility_state, status, last_ping_at
        FROM diagnostics_heartbeats
        ORDER BY last_ping_at DESC
        LIMIT 50
      `,
    ]);

    const todayStr = new Date().toISOString().slice(0, 10);
    const filteredLogs = logsRows.filter((row) => {
      const rowDay = row.last_seen_at ? new Date(String(row.last_seen_at)).toISOString().slice(0, 10) : "";
      if (dateFilter && rowDay !== dateFilter) return false;
      if (codeFilter && codeFilter !== "all" && String(row.error_code) !== codeFilter) return false;
      if (branchFilter && branchFilter !== "all" && String(row.branch_id) !== branchFilter) return false;
      if (browserFilter && !String(row.browser || "").toLowerCase().includes(browserFilter) && !String(row.os || "").toLowerCase().includes(browserFilter)) {
        return false;
      }
      return true;
    });

    const todayLogs = logsRows.filter(
      (r) => r.last_seen_at && new Date(String(r.last_seen_at)).toISOString().slice(0, 10) === todayStr
    );
    const totalToday = todayLogs.reduce((s, r) => s + (Number(r.occurrence_count) || 1), 0);
    const affectedUsers = new Set(filteredLogs.map((r) => String(r.user_id))).size;

    const countBy = (keyFn: (r: Record<string, unknown>) => string) => {
      const map: Record<string, number> = {};
      for (const r of filteredLogs) {
        const k = keyFn(r) || "Unknown";
        map[k] = (map[k] || 0) + (Number(r.occurrence_count) || 1);
      }
      return Object.entries(map)
        .map(([label, count]) => ({ label, count }))
        .sort((a, b) => b.count - a.count);
    };

    const nowMs = Date.now();
    const heartbeats = heartbeatRows.map((h) => {
      const lastPingMs = h.last_ping_at ? new Date(String(h.last_ping_at)).getTime() : 0;
      const ageSec = Math.max(0, Math.round((nowMs - lastPingMs) / 1000));
      const rawStatus = String(h.status || "active");
      const inferredState =
        rawStatus === "active" && String(h.visibility_state) === "visible" && ageSec > 240
          ? "Indikasi Terputus (Tanpa Heartbeat >4m)"
          : rawStatus === "closed"
          ? "Tab Ditutup"
          : rawStatus === "offline"
          ? "Offline"
          : rawStatus === "background"
          ? "Tab Background"
          : "Aktif";
      return {
        sessionKey: String(h.session_key),
        userId: String(h.user_id),
        role: String(h.role),
        branchId: String(h.branch_id),
        activeTab: String(h.active_tab),
        browser: String(h.browser),
        os: String(h.os),
        networkStatus: String(h.network_status),
        visibilityState: String(h.visibility_state),
        inferredState,
        ageSec,
        lastPingAt: h.last_ping_at ? new Date(String(h.last_ping_at)).toISOString() : null,
      };
    });

    return NextResponse.json(
      {
        ok: true,
        summary: {
          totalToday,
          affectedUsers,
          lastIncidentAt: filteredLogs[0]?.last_seen_at
            ? new Date(String(filteredLogs[0].last_seen_at)).toISOString()
            : null,
          byCode: countBy((r) => String(r.error_code)),
          byBrowserOs: countBy((r) => `${String(r.browser)} / ${String(r.os)}`),
          byRoute: countBy((r) => String(r.route)),
          byBranch: countBy((r) => String(r.branch_id)),
        },
        logs: filteredLogs.map((r) => ({
          id: String(r.id),
          errorCode: String(r.error_code),
          message: String(r.message),
          stackTrace: r.stack_trace ? String(r.stack_trace) : "",
          userId: String(r.user_id),
          role: String(r.role),
          branchId: String(r.branch_id),
          route: String(r.route),
          endpoint: r.endpoint ? String(r.endpoint) : "",
          httpStatus: r.http_status ? Number(r.http_status) : null,
          durationMs: r.duration_ms ? Number(r.duration_ms) : null,
          browser: String(r.browser),
          os: String(r.os),
          appVersion: String(r.app_version),
          networkStatus: String(r.network_status),
          correlationId: r.correlation_id ? String(r.correlation_id) : "",
          occurrenceCount: Number(r.occurrence_count) || 1,
          firstSeenAt: r.first_seen_at ? new Date(String(r.first_seen_at)).toISOString() : null,
          lastSeenAt: r.last_seen_at ? new Date(String(r.last_seen_at)).toISOString() : null,
        })),
        heartbeats,
      },
      { headers: { "Cache-Control": "no-store, private" } }
    );
  } catch (err) {
    console.error("GET /api/diagnostics error:", err);
    return NextResponse.json({ ok: false, error: "Gagal memuat laporan diagnostik." }, { status: 500 });
  }
}
