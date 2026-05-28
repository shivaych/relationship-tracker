import 'dotenv/config';
import { env } from '../lib/env.js';
import { fetchConnections } from '../lib/sheets.js';

async function search(q: string) {
  const res = await fetch('https://google.serper.dev/search', {
    method: 'POST',
    headers: { 'X-API-KEY': env.serperApiKey(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ q, num: 10, tbs: 'qdr:w' }),
  });
  const data: { organic?: { link: string; title: string; snippet: string }[] } =
    await res.json();
  return data.organic ?? [];
}

async function main() {
  const conns = await fetchConnections();
  for (const c of conns) {
    const slug = c.linkedinUrl.match(/linkedin\.com\/in\/([^/?#]+)/i)?.[1];
    console.log(`\n=== ${c.name}  row=${c.rowIndex}  slug=${slug ?? '(none)'} ===`);

    const variants: string[] = [];
    if (slug) {
      variants.push(`site:linkedin.com/posts ${slug}`);
      variants.push(`site:linkedin.com/posts ${slug.replace(/-/g, ' ')}`);
    }
    variants.push(`site:linkedin.com/posts "${c.name}"`);
    variants.push(`site:linkedin.com/posts ${c.name}`);

    for (const q of variants) {
      const hits = await search(q);
      console.log(`  q="${q}"  →  ${hits.length} hit(s)`);
      for (const h of hits.slice(0, 3)) console.log(`    ${h.link}`);
    }
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
