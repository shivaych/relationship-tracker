import path from 'node:path';
import fs from 'node:fs';
import { google, sheets_v4 } from 'googleapis';
import { env } from './env.js';
import type { Connection } from './types.js';

let sheetsClient: sheets_v4.Sheets | null = null;

// Return type is loose because GoogleAuth's generic parameter doesn't narrow
// to the JSONClient variant that google.sheets() wants — same workaround the
// upstream googleapis examples use.
function getAuth(): unknown {
  const scopes = ['https://www.googleapis.com/auth/spreadsheets'];

  const b64 = env.googleCredentialsBase64();
  if (b64) {
    const credentials = JSON.parse(Buffer.from(b64, 'base64').toString('utf8'));
    return new google.auth.GoogleAuth({ credentials, scopes });
  }

  const raw = env.googleServiceAccountJson();
  if (raw) {
    return new google.auth.GoogleAuth({ credentials: JSON.parse(raw), scopes });
  }

  const keyFile = path.resolve(process.cwd(), 'credentials.json');
  if (fs.existsSync(keyFile)) {
    return new google.auth.GoogleAuth({ keyFile, scopes });
  }

  throw new Error(
    'Google auth not configured. Set GOOGLE_CREDENTIALS_BASE64, GOOGLE_SERVICE_ACCOUNT_JSON, or place credentials.json next to the code.',
  );
}

export function getSheets(): sheets_v4.Sheets {
  if (sheetsClient) return sheetsClient;
  sheetsClient = google.sheets({ version: 'v4', auth: getAuth() as never });
  return sheetsClient;
}

// Canonical columns (A..I). Header row must be:
// A=name | B=linkedin_url | C=rss_url | D=last_post_id | E=last_checked_at |
// F=notes | G=post_url | H=post_content | I=suggested_comment
//
// Rows are either:
//   - CONFIG rows: have a value in B (linkedin_url). One per connection.
//   - LOG rows:    appended below by the cron. Have name in A and post data
//                  in G/H/I, but no linkedin_url. Skipped by fetchConnections.
export async function fetchConnections(): Promise<Connection[]> {
  const sheets = getSheets();
  const range = `${env.googleSheetTab()}!A2:F`;
  const res = await sheets.spreadsheets.values.get({
    spreadsheetId: env.googleSheetId(),
    range,
  });
  const rows = res.data.values ?? [];
  const out: Connection[] = [];
  rows.forEach((row, i) => {
    const name = row[0]?.toString().trim();
    const linkedinUrl = row[1]?.toString().trim() || '';
    if (!name || !linkedinUrl) return;
    out.push({
      rowIndex: i + 2,
      name,
      linkedinUrl,
      rssUrl: row[2]?.toString().trim() || undefined,
      lastPostId: row[3]?.toString().trim() || undefined,
      lastCheckedAt: row[4]?.toString().trim() || undefined,
      notes: row[5]?.toString().trim() || undefined,
    });
  });
  return out;
}

export async function updateConnectionState(
  rowIndex: number,
  lastPostId: string,
  lastCheckedAt: string,
): Promise<void> {
  const sheets = getSheets();
  await sheets.spreadsheets.values.update({
    spreadsheetId: env.googleSheetId(),
    range: `${env.googleSheetTab()}!D${rowIndex}:E${rowIndex}`,
    valueInputOption: 'RAW',
    requestBody: { values: [[lastPostId, lastCheckedAt]] },
  });
}

// Append a LOG row to the same tab: name in A, post fields in G/H/I, other
// columns blank. fetchConnections filters these out (no linkedin_url).
export async function appendPostLog(row: {
  connection: string;
  postUrl: string;
  postContent: string;
  suggestedComment: string;
}): Promise<void> {
  const sheets = getSheets();
  await sheets.spreadsheets.values.append({
    spreadsheetId: env.googleSheetId(),
    range: `${env.googleSheetTab()}!A:I`,
    valueInputOption: 'RAW',
    insertDataOption: 'INSERT_ROWS',
    requestBody: {
      values: [
        [
          row.connection, // A: name
          '', // B: linkedin_url (empty marks this as a log row)
          '', // C: rss_url
          '', // D: last_post_id
          '', // E: last_checked_at
          '', // F: notes
          row.postUrl, // G: post_url
          row.postContent, // H: post_content
          row.suggestedComment, // I: suggested_comment
        ],
      ],
    },
  });
}
