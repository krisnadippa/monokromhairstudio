export type DiagnosticErrorCode =
  | "POS-LOAD-001"
  | "POS-API-001"
  | "POS-API-002"
  | "POS-NET-001"
  | "POS-RENDER-001"
  | "POS-CHUNK-001"
  | "POS-MEM-001"
  | "POS-UNKNOWN-001";

export const ALLOWED_DIAGNOSTIC_CODES = new Set<DiagnosticErrorCode>([
  "POS-LOAD-001",
  "POS-API-001",
  "POS-API-002",
  "POS-NET-001",
  "POS-RENDER-001",
  "POS-CHUNK-001",
  "POS-MEM-001",
  "POS-UNKNOWN-001",
]);

export const APP_VERSION = "2.4.0";

export function generateDiagId(prefix: "ERR" | "COR" = "ERR"): string {
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `${prefix}-${Date.now().toString(36).toUpperCase()}-${rand}`;
}

export function sanitizeDiagText(input: unknown, maxLen = 400): string {
  const raw = String(input ?? "").trim();
  if (!raw) return "";
  return raw
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [REDACTED]")
    .replace(/(monokrom_session|cookie|authorization|password|secret|token)=[^\s;&]+/gi, "$1=[REDACTED]")
    .replace(/postgres(?:ql)?:\/\/[^\s]+/gi, "[DB_URL_REDACTED]")
    .replace(/\?[^\s)]+/g, "")
    .replace(/\b08\d{7,12}\b/g, "[PHONE_REDACTED]")
    .slice(0, maxLen);
}

export function sanitizeEndpointPath(endpoint?: string): string {
  if (!endpoint) return "";
  try {
    if (endpoint.startsWith("http://") || endpoint.startsWith("https://")) {
      return new URL(endpoint).pathname.slice(0, 120);
    }
    return endpoint.split("?")[0].slice(0, 120);
  } catch {
    return String(endpoint).split("?")[0].slice(0, 120);
  }
}

export function parseUserAgentSummary(uaInput?: string): { browser: string; os: string } {
  const ua = uaInput || (typeof navigator !== "undefined" ? navigator.userAgent : "");
  let os = "Unknown OS";
  if (/android/i.test(ua)) os = "Android";
  else if (/ipad|tablet/i.test(ua)) os = "iPadOS";
  else if (/iphone|ipod/i.test(ua)) os = "iOS";
  else if (/windows/i.test(ua)) os = "Windows";
  else if (/mac os x|macintosh/i.test(ua)) os = "macOS";
  else if (/linux/i.test(ua)) os = "Linux";

  let browser = "Unknown Browser";
  const miMatch = ua.match(/MiuiBrowser\/([\d.]+)/i);
  const edgeMatch = ua.match(/EdgA?\/([\d]+)/i);
  const chromeMatch = ua.match(/(?:Chrome|CriOS)\/([\d]+)/i);
  const safariMatch = ua.match(/Version\/([\d.]+).*Safari/i);
  const firefoxMatch = ua.match(/Firefox\/([\d]+)/i);

  if (miMatch) browser = `Mi Browser ${miMatch[1].split(".")[0]}`;
  else if (edgeMatch) browser = `Edge ${edgeMatch[1]}`;
  else if (chromeMatch) browser = `Chrome ${chromeMatch[1]}`;
  else if (safariMatch) browser = `Safari ${safariMatch[1]}`;
  else if (firefoxMatch) browser = `Firefox ${firefoxMatch[1]}`;

  return { browser, os };
}

export function classifyClientError(params: {
  message?: string;
  name?: string;
  httpStatus?: number;
  isTimeout?: boolean;
  isPosLoadTimeout?: boolean;
  isRenderError?: boolean;
}): DiagnosticErrorCode {
  if (params.isPosLoadTimeout) return "POS-LOAD-001";
  const msg = `${params.name || ""} ${params.message || ""}`.toLowerCase();
  if (
    msg.includes("chunkloaderror") ||
    msg.includes("loading chunk") ||
    msg.includes("failed to fetch dynamically imported module")
  ) {
    return "POS-CHUNK-001";
  }
  if (msg.includes("out of memory") || msg.includes("allocation failed")) {
    return "POS-MEM-001";
  }
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return "POS-NET-001";
  }
  if (params.isTimeout || params.name === "AbortError" || msg.includes("timeout")) {
    return "POS-API-001";
  }
  if (params.httpStatus && params.httpStatus >= 500) {
    return "POS-API-001";
  }
  if (params.httpStatus && params.httpStatus >= 400) {
    return "POS-API-002";
  }
  if (msg.includes("failed to fetch") || msg.includes("networkerror")) {
    return "POS-NET-001";
  }
  if (params.isRenderError) {
    return "POS-RENDER-001";
  }
  return "POS-UNKNOWN-001";
}

export interface DiagnosticClientReport {
  errorId?: string;
  errorCode: DiagnosticErrorCode;
  message: string;
  stackTrace?: string;
  route?: string;
  endpoint?: string;
  httpStatus?: number;
  durationMs?: number;
  correlationId?: string;
}

export async function reportClientDiagnostic(report: DiagnosticClientReport): Promise<string> {
  const errorId = report.errorId || generateDiagId("ERR");
  const correlationId = report.correlationId || generateDiagId("COR");
  if (typeof window === "undefined") return errorId;

  try {
    const { browser, os } = parseUserAgentSummary();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);

    await fetch("/api/diagnostics", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      keepalive: true,
      signal: controller.signal,
      body: JSON.stringify({
        kind: "error",
        errorId,
        errorCode: report.errorCode,
        message: sanitizeDiagText(report.message, 500),
        stackTrace: sanitizeDiagText(report.stackTrace, 1500),
        route: sanitizeEndpointPath(report.route || window.location.pathname),
        endpoint: sanitizeEndpointPath(report.endpoint),
        httpStatus: report.httpStatus,
        durationMs: report.durationMs,
        browser,
        os,
        appVersion: APP_VERSION,
        networkStatus: navigator.onLine ? "online" : "offline",
        correlationId,
        timestampUtc: new Date().toISOString(),
      }),
    }).finally(() => clearTimeout(timer));
  } catch {
    // Fail-safe: diagnostic logging must never break POS or UX
  }
  return errorId;
}

export function sendHeartbeatPing(params: {
  deviceId: string;
  activeTab: string;
  visibilityState: string;
  status: "active" | "background" | "offline" | "closed";
  useBeacon?: boolean;
}) {
  if (typeof window === "undefined") return;
  try {
    const { browser, os } = parseUserAgentSummary();
    const payload = JSON.stringify({
      kind: "heartbeat",
      deviceId: params.deviceId.slice(0, 40),
      activeTab: params.activeTab.slice(0, 40),
      browser,
      os,
      networkStatus: navigator.onLine ? "online" : "offline",
      visibilityState: params.visibilityState.slice(0, 20),
      status: params.status,
    });

    if (params.useBeacon && typeof navigator.sendBeacon === "function") {
      const blob = new Blob([payload], { type: "application/json" });
      navigator.sendBeacon("/api/diagnostics", blob);
      return;
    }

    fetch("/api/diagnostics", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      keepalive: true,
      body: payload,
    }).catch(() => {});
  } catch {
    // Fail-safe
  }
}
