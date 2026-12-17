import { NextResponse } from "next/server";

export type RateLimitBucket = "login_ip" | "login_id" | "booking_ip" | "review_ip" | "diag_ip";

export interface RateLimitResult {
  allowed: boolean;
  retryAfterSec: number;
}

interface RateLimitEntry {
  count: number;
  resetAt: number;
}

const BUCKET_CONFIG: Record<RateLimitBucket, { max: number; windowMs: number }> = {
  login_ip: { max: 10, windowMs: 15 * 60 * 1000 },
  login_id: { max: 5, windowMs: 15 * 60 * 1000 },
  booking_ip: { max: 5, windowMs: 10 * 60 * 1000 },
  review_ip: { max: 5, windowMs: 10 * 60 * 1000 },
  diag_ip: { max: 40, windowMs: 5 * 60 * 1000 },
};

const globalForRateLimit = globalThis as unknown as {
  __monokromRateLimits?: Map<string, RateLimitEntry>;
};

const rateLimitStore =
  globalForRateLimit.__monokromRateLimits ?? new Map<string, RateLimitEntry>();
globalForRateLimit.__monokromRateLimits = rateLimitStore;

export function getClientIp(req: Request): string {
  const vercelForwarded = req.headers.get("x-vercel-forwarded-for");
  if (vercelForwarded) {
    const ip = vercelForwarded.split(",")[0]?.trim();
    if (ip) return ip;
  }
  const realIp = req.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;

  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    const ip = forwarded.split(",")[0]?.trim();
    if (ip) return ip;
  }
  return "unknown";
}

export async function checkRateLimit(
  bucket: RateLimitBucket,
  identifier: string
): Promise<RateLimitResult> {
  const { max, windowMs } = BUCKET_CONFIG[bucket];
  const key = `${bucket}:${identifier}`;
  const now = Date.now();

  if (rateLimitStore.size > 2000) {
    for (const [k, v] of rateLimitStore.entries()) {
      if (now > v.resetAt) rateLimitStore.delete(k);
    }
  }

  const entry = rateLimitStore.get(key);
  if (!entry || now > entry.resetAt) {
    rateLimitStore.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, retryAfterSec: 0 };
  }
  if (entry.count >= max) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
    };
  }
  entry.count += 1;
  return { allowed: true, retryAfterSec: 0 };
}

export function rateLimitErrorResponse(result: RateLimitResult, limitMessage: string): NextResponse {
  return NextResponse.json(
    { ok: false, error: `${limitMessage} Coba lagi dalam ${result.retryAfterSec} detik.` },
    { status: 429, headers: { "Retry-After": String(result.retryAfterSec) } }
  );
}

export function verifyCsrfOrigin(req: Request): boolean {
  const method = req.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") {
    return true;
  }
  const host = (req.headers.get("x-forwarded-host") || req.headers.get("host") || "").toLowerCase();
  const origin = req.headers.get("origin");
  const referer = req.headers.get("referer");

  if (origin) {
    try {
      const originHost = new URL(origin).host.toLowerCase();
      return Boolean(host) && originHost === host;
    } catch {
      return false;
    }
  }
  if (referer) {
    try {
      const refHost = new URL(referer).host.toLowerCase();
      return Boolean(host) && refHost === host;
    } catch {
      return false;
    }
  }
  return true;
}

export async function readJsonWithLimit<T = Record<string, unknown>>(
  req: Request,
  maxBytes = 65536
): Promise<{ ok: true; data: T } | { ok: false; response: NextResponse }> {
  const contentLength = Number(req.headers.get("content-length") || 0);
  if (contentLength > maxBytes) {
    return {
      ok: false,
      response: NextResponse.json(
        { ok: false, error: "Ukuran payload terlalu besar." },
        { status: 413 }
      ),
    };
  }
  try {
    const raw = await req.text();
    if (Buffer.byteLength(raw, "utf8") > maxBytes) {
      return {
        ok: false,
        response: NextResponse.json(
          { ok: false, error: "Ukuran payload terlalu besar." },
          { status: 413 }
        ),
      };
    }
    const data = JSON.parse(raw) as T;
    if (!data || typeof data !== "object" || Array.isArray(data)) {
      return {
        ok: false,
        response: NextResponse.json(
          { ok: false, error: "Format payload tidak valid." },
          { status: 400 }
        ),
      };
    }
    return { ok: true, data };
  } catch {
    return {
      ok: false,
      response: NextResponse.json(
        { ok: false, error: "Request body harus berupa JSON yang valid." },
        { status: 400 }
      ),
    };
  }
}
