import { neon } from "@neondatabase/serverless";

export function getDb() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error(
      "DATABASE_URL belum diatur. Silakan tambahkan DATABASE_URL dari Neon PostgreSQL ke file .env.local"
    );
  }
  return neon(databaseUrl);
}
