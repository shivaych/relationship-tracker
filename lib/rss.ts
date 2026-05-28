import Parser from 'rss-parser';
import type { DiscoveredPost } from './types.js';

const parser: Parser = new Parser({ timeout: 10_000 });

export async function fetchRssPosts(
  rssUrl: string,
  sinceIso?: string,
): Promise<DiscoveredPost[]> {
  try {
    const feed = await parser.parseURL(rssUrl);
    const sinceMs = sinceIso ? new Date(sinceIso).getTime() : 0;
    const items = (feed.items ?? [])
      .filter((item) => {
        if (!item.isoDate) return true;
        return new Date(item.isoDate).getTime() > sinceMs;
      })
      .slice(0, 5);

    return items.map((item): DiscoveredPost => {
      const url = item.link ?? '';
      const id = item.guid ?? url ?? `${feed.title ?? 'rss'}::${item.title ?? ''}`;
      const snippetSource = item.contentSnippet ?? item.content ?? item.title ?? '';
      return {
        source: 'rss',
        id,
        url,
        title: item.title,
        snippet: snippetSource.slice(0, 800).trim(),
        publishedAt: item.isoDate,
      };
    });
  } catch (err) {
    console.error(`RSS fetch failed for ${rssUrl}:`, err);
    return [];
  }
}
