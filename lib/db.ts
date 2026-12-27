import { neon, Pool as NeonPool } from "@neondatabase/serverless";
import { Pool as PgPool } from "pg";

/**
 * Database access layer.
 *
 * - Production (Neon): DATABASE_URL points to *.neon.tech → uses @neondatabase/serverless.
 * - Local development: DATABASE_URL points to localhost / 127.0.0.1 (or DB_DRIVER=pg)
 *   → uses node-postgres (pg) over plain TCP, since the Neon driver cannot talk to a
 *   regular local PostgreSQL server.
 *
 * Both modes expose the same API:
 *   const sql = getDb();  const rows = await sql`SELECT ... WHERE id = ${id}`;
 *   const pool = getPool(); const client = await pool.connect(); await client.query(text, params);
 */

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
type SqlTag = (strings: TemplateStringsArray, ...values: unknown[]) => Promise<Row[]>;

interface QueryClient {
  query: (text: string, params?: unknown[]) => Promise<{ rows: Row[]; rowCount: number | null }>;
  release: () => void;
}
export interface DbPool {
  query: (text: string, params?: unknown[]) => Promise<{ rows: Row[]; rowCount: number | null }>;
  connect: () => Promise<QueryClient>;
}

const globalForDb = globalThis as unknown as {
  __monokromPgPool?: DbPool;
  __monokromLocalPool?: PgPool;
};

function requireDatabaseUrl(): string {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error(
      "DATABASE_URL belum diatur. Silakan tambahkan DATABASE_URL (Neon atau PostgreSQL lokal) ke file .env.local"
    );
  }
  return databaseUrl;
}

export function isLocalDatabase(url = process.env.DATABASE_URL || ""): boolean {
  if (process.env.DB_DRIVER === "pg") return true;
  if (process.env.DB_DRIVER === "neon") return false;
  try {
    const host = new URL(url).hostname;
    return host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "[::1]";
  } catch {
    return false;
  }
}

function getLocalPool(): PgPool {
  if (!globalForDb.__monokromLocalPool) {
    globalForDb.__monokromLocalPool = new PgPool({
      connectionString: requireDatabaseUrl(),
      max: 10,
      idleTimeoutMillis: 30_000,
    });
  }
  return globalForDb.__monokromLocalPool;
}

function buildLocalSqlTag(): SqlTag {
  const pool = getLocalPool();
  return async (strings: TemplateStringsArray, ...values: unknown[]) => {
    let text = strings[0];
    for (let i = 0; i < values.length; i++) {
      text += `$${i + 1}${strings[i + 1]}`;
    }
    const params = values.map((v) =>
      v !== null && typeof v === "object" && !(v instanceof Date) && !Array.isArray(v)
        ? JSON.stringify(v)
        : v
    );
    const res = await pool.query(text, params);
    return res.rows as Row[];
  };
}

export function getDb(): SqlTag {
  const databaseUrl = requireDatabaseUrl();
  if (isLocalDatabase(databaseUrl)) {
    return buildLocalSqlTag();
  }
  return neon(databaseUrl) as unknown as SqlTag;
}

export function getPool(): DbPool {
  const databaseUrl = requireDatabaseUrl();
  if (isLocalDatabase(databaseUrl)) {
    return getLocalPool() as unknown as DbPool;
  }
  if (!globalForDb.__monokromPgPool) {
    globalForDb.__monokromPgPool = new NeonPool({ connectionString: databaseUrl }) as unknown as DbPool;
  }
  return globalForDb.__monokromPgPool;
}
