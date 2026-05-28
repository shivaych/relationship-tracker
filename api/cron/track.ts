import type { VercelRequest, VercelResponse } from '@vercel/node';
import { env } from '../../lib/env.js';
import { fetchConnections, updateConnectionState, appendPostLog } from '../../lib/sheets.js';
import { fetchApifyPosts } from '../../lib/apify.js';
import { fetchRssPosts } from '../../lib/rss.js';
import { pickAndDraftBest } from '../../lib/openai.js';
import { notifySlack } from '../../lib/slack.js';
import { filterNewerThanLast, maxId } from '../../lib/filter.js';
import type { DiscoveredPost, RunSummary } from '../../lib/types.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const auth = req.headers.authorization;
  let expectedSecret: string;
  try {
    expectedSecret = env.cronSecret();
  } catch (err) {
    return res.status(500).json({ error: 'server misconfigured', detail: String(err) });
  }
  if (auth !== `Bearer ${expectedSecret}`) {
    return res.status(401).json({ error: 'unauthorized' });
  }

  const startedAt = Date.now();
  const summary: RunSummary = {
    processed: 0,
    postsFound: 0,
    notified: 0,
    skipped: 0,
    errors: 0,
    durationMs: 0,
  };

  try {
    const connections = await fetchConnections();
    summary.processed = connections.length;

    for (const conn of connections) {
      try {
        const all: DiscoveredPost[] = [];

        if (conn.linkedinUrl) {
          const li = await fetchApifyPosts(conn.linkedinUrl);
          all.push(...li);
        }
        if (conn.rssUrl) {
          const rss = await fetchRssPosts(conn.rssUrl, conn.lastCheckedAt);
          all.push(...rss);
        }

        const fresh = filterNewerThanLast(all, conn.lastPostId);
        summary.postsFound += fresh.length;
        if (fresh.length === 0) continue;

        const best = await pickAndDraftBest(conn, fresh);
        if (!best) {
          summary.skipped++;
          continue;
        }

        const skip =
          best.suggestion.intent === 'skip' ||
          best.suggestion.relevanceScore < env.minRelevance() ||
          !best.suggestion.suggestedComment;

        if (skip) {
          summary.skipped++;
        } else {
          await notifySlack(conn, best.post, best.suggestion);
          await appendPostLog({
            connection: conn.name,
            postUrl: best.post.url,
            postContent: best.post.snippet,
            suggestedComment: best.suggestion.suggestedComment,
          });
          summary.notified++;
        }

        // Advance the watermark to the newest activity ID we saw this run,
        // not just the one we notified about. That way, low-value posts
        // don't get re-scored on future runs.
        const newWatermark = maxId([conn.lastPostId, ...fresh.map((p) => p.id)]);
        await updateConnectionState(
          conn.rowIndex,
          newWatermark ?? best.post.id,
          new Date().toISOString(),
        );
      } catch (err) {
        summary.errors++;
        console.error(`Error processing ${conn.name}:`, err);
      }
    }

    summary.durationMs = Date.now() - startedAt;
    return res.status(200).json({ ok: true, ...summary });
  } catch (err) {
    summary.durationMs = Date.now() - startedAt;
    console.error('Cron failed:', err);
    return res.status(500).json({ ok: false, error: String(err), ...summary });
  }
}
