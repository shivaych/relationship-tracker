import { env } from './env.js';
import type { DiscoveredPost } from './types.js';

// Apify actor that scrapes a person's LinkedIn posts.
// Default = harvestapi/linkedin-profile-posts (widely used, batched per profile).
// Override via APIFY_ACTOR_ID env var if you want to use a different actor.
//
// Input shape we send (most common contract — actor input is forgiving and
// usually ignores unknown fields):
//   {
//     "profileUrls": ["https://www.linkedin.com/in/<slug>/"],
//     "maxPosts": 5
//   }
//
// Output shape we expect (we read multiple field names to handle variations):
//   url / postUrl                   → post URL
//   text / content / postContent    → post body
//   urn  / activityUrn / postUrn    → URN (we extract numeric activity ID)
//   postedAt / publishedAt / postedAtIso / postedAtTimestamp → date

interface RawApifyPost {
  url?: string;
  postUrl?: string;
  linkedinUrl?: string;
  shareLinkedinUrl?: string;
  text?: string;
  content?: string;
  postContent?: string;
  description?: string;
  urn?: string;
  activityUrn?: string;
  postUrn?: string;
  shareUrn?: string;
  id?: string;
  entityId?: string;
  postedAt?: string | { timestamp?: number; date?: string };
  publishedAt?: string;
  postedAtIso?: string;
  time?: string;
  date?: string;
  title?: string;
  authorName?: string;
  // catch-all for unknown fields
  [k: string]: unknown;
}

function pickStr(...vals: (unknown | undefined)[]): string | undefined {
  for (const v of vals) {
    if (typeof v === 'string' && v.trim()) return v.trim();
  }
  return undefined;
}

function extractActivityId(...sources: (string | undefined)[]): string | null {
  for (const s of sources) {
    if (!s) continue;
    const m = s.match(/(\d{15,})/);
    if (m) return m[1];
  }
  return null;
}

export async function fetchApifyPosts(linkedinUrl: string): Promise<DiscoveredPost[]> {
  const token = env.apifyToken();
  const actor = env.apifyActorId();
  const maxPosts = env.apifyMaxPostsPerProfile();
  const cutoffMs = Date.now() - env.lookbackDays() * 24 * 60 * 60 * 1000;

  const url = `https://api.apify.com/v2/acts/${encodeURIComponent(actor)}/run-sync-get-dataset-items?token=${encodeURIComponent(token)}&timeout=120`;

  const body = {
    profileUrls: [linkedinUrl],
    urls: [linkedinUrl], // some actors expect `urls` instead
    startUrls: [{ url: linkedinUrl }], // some expect `startUrls`
    maxPosts,
    maxItems: maxPosts,
    postsLimit: maxPosts,
  };

  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch (err) {
    console.error('Apify request failed:', err);
    return [];
  }

  if (!res.ok) {
    const txt = await res.text();
    console.error(`Apify ${res.status} for ${linkedinUrl}:`, txt.slice(0, 300));
    return [];
  }

  const raw = (await res.json()) as RawApifyPost[];
  if (!Array.isArray(raw) || raw.length === 0) return [];

  const out: DiscoveredPost[] = [];
  const seen = new Set<string>();

  for (const r of raw) {
    const postUrl = pickStr(r.url, r.postUrl, r.linkedinUrl, r.shareLinkedinUrl);
    const snippet =
      pickStr(r.text, r.content, r.postContent, r.description, r.title) ?? '';

    // ID: prefer direct numeric id fields (this actor returns them); fall back
    // to extracting from a URN or the post URL.
    let id: string | null = null;
    if (typeof r.id === 'string' && /^\d{15,}$/.test(r.id)) id = r.id;
    else if (typeof r.entityId === 'string' && /^\d{15,}$/.test(r.entityId)) id = r.entityId;
    else {
      const urn = pickStr(r.urn, r.activityUrn, r.postUrn, r.shareUrn);
      id = extractActivityId(urn, postUrl);
    }
    if (!id || seen.has(id)) continue;
    seen.add(id);

    // postedAt can be a string or { timestamp, date } object depending on actor.
    let publishedAt: string | undefined;
    if (typeof r.postedAt === 'string') {
      publishedAt = r.postedAt;
    } else if (r.postedAt && typeof r.postedAt === 'object') {
      const pa = r.postedAt as { date?: string; timestamp?: number };
      if (typeof pa.date === 'string') publishedAt = pa.date;
      else if (typeof pa.timestamp === 'number')
        publishedAt = new Date(pa.timestamp).toISOString();
    }
    publishedAt ??= pickStr(r.publishedAt, r.postedAtIso, r.time, r.date);

    // Drop posts older than LOOKBACK_DAYS, or those with no parseable date.
    // Why: prevents OpenAI scoring + Slack notifications about ancient posts
    // on a first run where the per-row watermark is still empty.
    const pubMs = publishedAt ? Date.parse(publishedAt) : NaN;
    if (!Number.isFinite(pubMs) || pubMs < cutoffMs) continue;

    out.push({
      source: 'linkedin',
      id,
      url: postUrl ?? `https://www.linkedin.com/feed/update/urn:li:activity:${id}`,
      title: pickStr(r.title) ?? undefined,
      snippet: snippet.slice(0, 1200),
      publishedAt,
    });
  }

  // Newest first (numeric activity ID)
  out.sort((a, b) => {
    const an = BigInt(a.id);
    const bn = BigInt(b.id);
    return bn > an ? 1 : bn < an ? -1 : 0;
  });

  return out.slice(0, maxPosts);
}
