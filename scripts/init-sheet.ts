import 'dotenv/config';
import { getSheets } from '../lib/sheets.js';
import { env } from '../lib/env.js';

const TAB_NAME = env.googleSheetTab();
const HEADERS = [
  'name',
  'linkedin_url',
  'rss_url',
  'last_post_id',
  'last_checked_at',
  'notes',
  'post_url',
  'post_content',
  'suggested_comment',
];

async function main() {
  const sheets = getSheets();
  const spreadsheetId = env.googleSheetId();

  const meta = await sheets.spreadsheets.get({ spreadsheetId });
  const existing = meta.data.sheets ?? [];
  const found = existing.find((s) => s.properties?.title === TAB_NAME);

  if (!found) {
    await sheets.spreadsheets.batchUpdate({
      spreadsheetId,
      requestBody: {
        requests: [{ addSheet: { properties: { title: TAB_NAME } } }],
      },
    });
    console.log(`Created tab "${TAB_NAME}"`);
  } else {
    console.log(`Tab "${TAB_NAME}" already exists — skipping create`);
  }

  // Write/refresh the header row
  await sheets.spreadsheets.values.update({
    spreadsheetId,
    range: `${TAB_NAME}!A1:I1`,
    valueInputOption: 'RAW',
    requestBody: { values: [HEADERS] },
  });
  console.log('Header row written:', HEADERS.join(' | '));

  // Bold + freeze the header row for ergonomics
  const sheetId = (
    await sheets.spreadsheets.get({ spreadsheetId })
  ).data.sheets?.find((s) => s.properties?.title === TAB_NAME)?.properties?.sheetId;

  if (sheetId !== undefined && sheetId !== null) {
    await sheets.spreadsheets.batchUpdate({
      spreadsheetId,
      requestBody: {
        requests: [
          {
            repeatCell: {
              range: { sheetId, startRowIndex: 0, endRowIndex: 1 },
              cell: { userEnteredFormat: { textFormat: { bold: true } } },
              fields: 'userEnteredFormat.textFormat.bold',
            },
          },
          {
            updateSheetProperties: {
              properties: { sheetId, gridProperties: { frozenRowCount: 1 } },
              fields: 'gridProperties.frozenRowCount',
            },
          },
        ],
      },
    });
    console.log('Header row formatted (bold + frozen)');
  }

  console.log(
    `\nDone. Open the sheet at: https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`,
  );
  console.log(`Then add rows to the "${TAB_NAME}" tab.`);
}

main().catch((err) => {
  console.error('init-sheet failed:', err);
  process.exit(1);
});
