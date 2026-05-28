function need(key: string): string {
  const v = process.env[key];
  if (!v) throw new Error(`Missing required env var: ${key}`);
  return v;
}

function opt(key: string, fallback: string): string {
  return process.env[key]?.trim() || fallback;
}

function optNum(key: string, fallback: number): number {
  const v = process.env[key];
  if (!v) return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

export const env = {
  apifyToken: () => need('APIFY_TOKEN'),
  openaiApiKey: () => need('OPENAI_API_KEY'),
  slackWebhookUrl: () => need('SLACK_WEBHOOK_URL'),
  googleSheetId: () => need('GOOGLE_SHEET_ID'),
  cronSecret: () => need('CRON_SECRET'),

  // Optional — Serper kept as a future fallback / for non-LinkedIn search.
  serperApiKey: () => process.env.SERPER_API_KEY?.trim() || '',

  // Auth: one of these must be set. Resolution order in lib/sheets.ts:
  //   1) GOOGLE_CREDENTIALS_BASE64 — base64 of service-account JSON (good for Vercel)
  //   2) GOOGLE_SERVICE_ACCOUNT_JSON — raw JSON string
  //   3) credentials.json next to the code (local dev)
  googleCredentialsBase64: () => process.env.GOOGLE_CREDENTIALS_BASE64?.trim() || '',
  googleServiceAccountJson: () => process.env.GOOGLE_SERVICE_ACCOUNT_JSON?.trim() || '',

  openaiModel: () => opt('OPENAI_MODEL', 'gpt-4o-mini'),
  googleSheetTab: () => opt('GOOGLE_SHEET_TAB', 'Relationship Tracker'),
  apifyActorId: () => opt('APIFY_ACTOR_ID', 'harvestapi/linkedin-profile-posts'),
  apifyMaxPostsPerProfile: () => optNum('APIFY_MAX_POSTS_PER_PROFILE', 5),
  lookbackDays: () => optNum('LOOKBACK_DAYS', 7),
  minRelevance: () => optNum('MIN_RELEVANCE_SCORE', 5),
  maxPostsPerConnection: () => optNum('MAX_POSTS_PER_CONNECTION', 1),
};
