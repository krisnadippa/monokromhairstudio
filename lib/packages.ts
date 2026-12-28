import type { getDb } from "./db";

/**
 * Returns true if a package is a coloring / bleaching / highlight service
 * (excluding Add-On items which are handled by the Add-On section).
 */
export function isColoringPackage(name: string): boolean {
  const n = String(name || "").toLowerCase();
  return (
    n.includes("coloring") ||
    n.includes("colouring") ||
    n.includes("bleaching") ||
    n.includes("highlight")
  );
}

function getPackagePriorityRank(name: string): number {
  const n = String(name || "").trim().toLowerCase();
  if (n === "haircut") return 0;
  if (n === "premium haircut") return 1;
  if (n === "junior haircut") return 2;
  return 99;
}

/**
 * Sorts packages with Haircut, Premium Haircut, and Junior Haircut at the top,
 * followed by remaining items sorted from lowest price to highest price.
 */
export function sortPackagesList<
  T extends { id?: string; name: string; price: number }
>(list: T[]): T[] {
  return [...list].sort((a, b) => {
    const rankDiff = getPackagePriorityRank(a.name) - getPackagePriorityRank(b.name);
    if (rankDiff !== 0) return rankDiff;
    const priceDiff = (Number(a.price) || 0) - (Number(b.price) || 0);
    if (priceDiff !== 0) return priceDiff;
    return String(a.id || "").localeCompare(String(b.id || ""));
  });
}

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
