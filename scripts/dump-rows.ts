import 'dotenv/config';
import { fetchConnections } from '../lib/sheets.js';

async function main() {
  const conns = await fetchConnections();
  for (const c of conns) {
    console.log(`row ${c.rowIndex}: name="${c.name}"  linkedin="${c.linkedinUrl}"`);
  }
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
