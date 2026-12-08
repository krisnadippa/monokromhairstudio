import { neon, Pool } from "@neondatabase/serverless";

const globalForDb = globalThis as unknown as { __monokromPgPool?: Pool };

export function getDb() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error(
      "DATABASE_URL belum diatur. Silakan tambahkan DATABASE_URL dari Neon PostgreSQL ke file .env.local"
    );
  }
  return neon(databaseUrl);
}

export function getPool(): Pool {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error(
      "DATABASE_URL belum diatur. Silakan tambahkan DATABASE_URL dari Neon PostgreSQL ke file .env.local"
    );
  }
  if (!globalForDb.__monokromPgPool) {
    globalForDb.__monokromPgPool = new Pool({ connectionString: databaseUrl });
  }
  return globalForDb.__monokromPgPool;
}
