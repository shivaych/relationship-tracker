import 'dotenv/config';
import { env } from '../lib/env.js';
import { fetchConnections, updateConnectionState } from '../lib/sheets.js';
import { fetchApifyPosts } from '../lib/apify.js';
import { fetchRssPosts } from '../lib/rss.js';
import { pickAndDraftBest } from '../lib/openai.js';
import { notifySlack } from '../lib/slack.js';
import { filterNewerThanLast, maxId } from '../lib/filter.js';
import type { DiscoveredPost } from '../lib/types.js';

const DRY_RUN = process.argv.includes('--dry-run');

async function main() {
  console.log(`Tab: "${env.googleSheetTab()}"  |  dryRun=${DRY_RUN}`);
  const connections = await fetchConnections();
  console.log(`Loaded ${connections.length} connection(s)`);

  let notified = 0;
  let skipped = 0;
  let errors = 0;

  for (const conn of connections) {
    try {
      console.log(`\n— ${conn.name} (row ${conn.rowIndex}) —`);
      const all: DiscoveredPost[] = [];

      if (conn.linkedinUrl) {
        const li = await fetchApifyPosts(conn.linkedinUrl);
        console.log(`  LinkedIn candidates (Apify): ${li.length}`);
        for (const p of li) console.log(`    ${p.id} — ${p.snippet.slice(0, 90)}…`);
        all.push(...li);
      }
      if (conn.rssUrl) {
        const rss = await fetchRssPosts(conn.rssUrl, conn.lastCheckedAt);
        console.log(`  RSS candidates: ${rss.length}`);
        all.push(...rss);
      }

      const fresh = filterNewerThanLast(all, conn.lastPostId);
      console.log(`  Newer-than-last: ${fresh.length} (last=${conn.lastPostId ?? 'none'})`);

      if (fresh.length === 0) {
        continue;
      }

      const best = await pickAndDraftBest(conn, fresh);
      if (!best) {
        skipped++;
        console.log('  OpenAI returned nothing.');
        continue;
      }

      const skip =
        best.suggestion.intent === 'skip' ||
        best.suggestion.relevanceScore < env.minRelevance() ||
        !best.suggestion.suggestedComment;

      console.log(
        `  Best post=${best.post.id} relevance=${best.suggestion.relevanceScore} intent=${best.suggestion.intent} ${skip ? '[SKIP]' : '[NOTIFY]'}`,
      );
      console.log(`  Summary: ${best.suggestion.summary}`);
      if (!skip) {
        console.log(`  Comment:\n    ${best.suggestion.suggestedComment}`);
        if (DRY_RUN) {
          console.log('  (dry-run, not sending to Slack)');
        } else {
          await notifySlack(conn, best.post, best.suggestion);
        }
        notified++;
      } else {
        skipped++;
      }

      if (!DRY_RUN) {
        const newWatermark = maxId([conn.lastPostId, ...fresh.map((p) => p.id)]) ?? best.post.id;
        await updateConnectionState(conn.rowIndex, newWatermark, new Date().toISOString());
      }
    } catch (err) {
      errors++;
      console.error(`  ERROR for ${conn.name}:`, err);
    }
  }

  console.log(`\nDone. notified=${notified} skipped=${skipped} errors=${errors}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
