import { env } from './env.js';
import type { DiscoveredPost } from './types.js';

interface SerperOrganic {
  title: string;
  link: string;
  snippet: string;
  date?: string;
}
interface SerperResponse {
  organic?: SerperOrganic[];
}

const MAX_CANDIDATES_PER_CONNECTION = 5;

function tbsForDays(days: number): string {
  if (days <= 1) return 'qdr:d';
  if (days <= 7) return 'qdr:w';
  return 'qdr:m';
}

function slugFromLinkedinUrl(url: string): string | null {
  const m = url.match(/linkedin\.com\/in\/([^/?#]+)/i);
  return m?.[1] ?? null;
}

function extractActivityId(url: string): string | null {
  const m = url.match(/activity[-:](\d{15,})/);
  return m?.[1] ?? null;
}

// LinkedIn post URLs are shaped `linkedin.com/posts/<slug>_<topic>-activity-<id>-<hash>`.
// Requiring `/posts/<slug>_` ensures the post was authored by THAT slug — no
// cross-match between look-alike slugs like `sumanyu-madaan` and `sumanyu-madaan-084575410`.
function urlAuthoredBySlug(url: string, slug: string): boolean {
  const re = new RegExp(`linkedin\\.com/posts/${escapeRegex(slug)}_`, 'i');
  return re.test(url);
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

async function serperSearch(q: string, tbs: string): Promise<SerperOrganic[]> {
  const res = await fetch('https://google.serper.dev/search', {
    method: 'POST',
    headers: {
      'X-API-KEY': env.serperApiKey(),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ q, num: 10, tbs }),
  });
  if (!res.ok) {
    const body = await res.text();
    console.error(`Serper ${res.status} for "${q}":`, body.slice(0, 200));
    return [];
  }
  const data = (await res.json()) as SerperResponse;
  return data.organic ?? [];
}

// Returns up to MAX_CANDIDATES_PER_CONNECTION posts authored by this connection,
// newest-first (by activity ID), filtered to strict slug authorship.
export async function searchLinkedInPosts(
  name: string,
  linkedinUrl: string,
  lookbackDays: number,
): Promise<DiscoveredPost[]> {
  const tbs = tbsForDays(lookbackDays);
  const slug = slugFromLinkedinUrl(linkedinUrl);

  // Slug-anchored query first — produces the most accurate hits.
  // Name-anchored query is a fallback only when we have no slug.
  const queries: string[] = slug
    ? [`site:linkedin.com/posts ${slug}`]
    : [`site:linkedin.com/posts "${name}"`];

  const seen = new Set<string>();
  const candidates: DiscoveredPost[] = [];

  for (const q of queries) {
    const organic = await serperSearch(q, tbs);
    for (const r of organic) {
      if (!/linkedin\.com\/posts\//i.test(r.link)) continue;
      if (slug && !urlAuthoredBySlug(r.link, slug)) continue; // strict author check
      const id = extractActivityId(r.link);
      if (!id || seen.has(id)) continue;
      seen.add(id);
      candidates.push({
        source: 'linkedin',
        id,
        url: r.link,
        title: r.title,
        snippet: (r.snippet || r.title || '').trim(),
        publishedAt: r.date,
      });
    }
    if (candidates.length > 0) break;
  }

  // Sort newest-first by numeric activity ID (LinkedIn IDs grow monotonically with time)
  candidates.sort((a, b) => {
    const an = BigInt(a.id);
    const bn = BigInt(b.id);
    return bn > an ? 1 : bn < an ? -1 : 0;
  });

  return candidates.slice(0, MAX_CANDIDATES_PER_CONNECTION);
}
