import type { getDb } from "./db";

/**
 * One-time idempotent migration: if all existing packages have branch_id = 'all'
 * and no branch-specific packages exist yet, assign existing rows to 'cabang1'
 * and clone them for 'cabang2' so each studio can manage its own catalog.
 */
export async function splitAllPackagesToBranches(
  sql: ReturnType<typeof getDb>
): Promise<boolean> {
  await sql`
    ALTER TABLE packages
    ADD COLUMN IF NOT EXISTS branch_id VARCHAR(20) NOT NULL DEFAULT 'all'
  `;

  const rows = await sql`
    SELECT id, name, description, duration, price, COALESCE(branch_id, 'all') AS branch_id
    FROM packages
    ORDER BY created_at DESC
  `;

  if (rows.length === 0) return false;
  const hasBranchSpecific = rows.some(
    (r) => r.branch_id === "cabang1" || r.branch_id === "cabang2"
  );
  if (hasBranchSpecific) return false;

  await sql`
    UPDATE packages
    SET branch_id = 'cabang1'
    WHERE COALESCE(branch_id, 'all') = 'all'
  `;

  for (const r of rows) {
    const baseId = String(r.id).slice(0, 27);
    const c2Id = `${baseId}-C2`;
    await sql`
      INSERT INTO packages (id, name, description, duration, price, branch_id)
      VALUES (${c2Id}, ${r.name}, ${r.description || ""}, ${r.duration}, ${Number(r.price)}, 'cabang2')
      ON CONFLICT (id) DO NOTHING
    `;
  }

  return true;
}
