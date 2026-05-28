import type { DiscoveredPost } from './types.js';

function isNumericId(id: string): boolean {
  return /^\d{15,}$/.test(id);
}

function compareIds(a: string, b: string): number {
  if (isNumericId(a) && isNumericId(b)) {
    const an = BigInt(a);
    const bn = BigInt(b);
    return an > bn ? 1 : an < bn ? -1 : 0;
  }
  // Non-numeric (e.g. RSS guids) fall back to string compare — coarse, but
  // these still get filtered via publishedAt > lastCheckedAt upstream.
  return a > b ? 1 : a < b ? -1 : 0;
}

// Keep only posts strictly newer than lastPostId. For numeric LinkedIn activity
// IDs this is a true "newer-than" check (IDs are monotonic timestamps).
export function filterNewerThanLast(
  posts: DiscoveredPost[],
  lastPostId: string | undefined,
): DiscoveredPost[] {
  if (!lastPostId) return posts;
  return posts.filter((p) => p.id && compareIds(p.id, lastPostId) > 0);
}

// Highest activity ID across the given IDs (treating undefined/empty as -infinity).
export function maxId(ids: (string | undefined)[]): string | null {
  let best: string | null = null;
  for (const id of ids) {
    if (!id) continue;
    if (best === null || compareIds(id, best) > 0) best = id;
  }
  return best;
}
