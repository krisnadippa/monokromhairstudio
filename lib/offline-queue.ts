export interface OfflineQueueItem {
  id: string;
  url: string;
  method: "POST" | "PATCH";
  body: Record<string, unknown>;
  label: string;
  createdAt: string;
}

const QUEUE_KEY = "monokrom_offline_sync_queue_v1";
const SNAPSHOT_KEY = "monokrom_offline_workspace_snapshot_v1";

export function getOfflineQueue(): OfflineQueueItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function setOfflineQueue(items: OfflineQueueItem[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(QUEUE_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors
  }
}

export function enqueueOfflineAction(
  item: Omit<OfflineQueueItem, "id" | "createdAt">
): OfflineQueueItem {
  const entry: OfflineQueueItem = {
    ...item,
    id: `OFF-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
    createdAt: new Date().toISOString(),
  };
  const current = getOfflineQueue();
  current.push(entry);
  setOfflineQueue(current);
  return entry;
}

export function saveOfflineWorkspaceSnapshot(snapshot: Record<string, unknown>): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      SNAPSHOT_KEY,
      JSON.stringify({ savedAt: new Date().toISOString(), ...snapshot })
    );
  } catch {
    // Ignore storage quota errors (e.g. large payloads)
  }
}

export function loadOfflineWorkspaceSnapshot(): Record<string, unknown> | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(SNAPSHOT_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export async function flushOfflineQueue(): Promise<{
  syncedCount: number;
  remainingCount: number;
  lastError?: string;
}> {
  const queue = getOfflineQueue();
  if (queue.length === 0) return { syncedCount: 0, remainingCount: 0 };
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return { syncedCount: 0, remainingCount: queue.length };
  }

  let syncedCount = 0;
  const remaining: OfflineQueueItem[] = [];
  let lastError: string | undefined;

  for (let i = 0; i < queue.length; i++) {
    const item = queue[i];
    try {
      const res = await fetch(item.url, {
        method: item.method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(item.body),
      });
      if (res.ok) {
        syncedCount += 1;
      } else {
        const data = await res.json().catch(() => ({}));
        lastError = String(data?.error || `HTTP ${res.status}`);
        // Keep server/auth/validation failures only if 5xx or 401; drop permanent 4xx after recording
        if (res.status >= 500 || res.status === 401) {
          remaining.push(...queue.slice(i));
          break;
        }
      }
    } catch (err) {
      lastError = err instanceof Error ? err.message : "Network error";
      remaining.push(...queue.slice(i));
      break;
    }
  }

  setOfflineQueue(remaining);
  return { syncedCount, remainingCount: remaining.length, lastError };
}
