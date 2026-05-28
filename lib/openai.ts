import OpenAI from 'openai';
import { env } from './env.js';
import type { CommentIntent, CommentSuggestion, Connection, DiscoveredPost } from './types.js';

let client: OpenAI | null = null;
function getClient(): OpenAI {
  if (!client) client = new OpenAI({ apiKey: env.openaiApiKey() });
  return client;
}

const SYSTEM_PROMPT = `You help a user nurture professional relationships by drafting thoughtful, authentic comments on their connections' social posts.

You receive 1 to N candidate posts from one connection. Pick the SINGLE best post for genuine relationship-building, and draft a comment for it. Ignore the rest.

Hard rules for the suggested comment:
- 2 to 3 sentences. No more.
- Sound like a real human who has read the post. Be specific to what it says.
- Never sycophantic. Banned openers: "Great post", "Love this", "Amazing", "Congrats!" alone, "This is gold", "100%", emoji-only.
- Milestone (new job, raise, launch, award) → congratulate briefly AND ask one specific follow-up tied to the post content.
- Insight/opinion → add one concrete observation, counter-point, or pointed question — not a paraphrase.
- Promo/sales-y, generic motivational fluff, or nothing substantive to add → set intent to "skip" and relevance below 5.
- Match the connection's tone (formal vs casual) based on the snippet.

How to pick the best post:
- Prefer milestones and substantive insights over reposts, motivational fluff, and product promo.
- Prefer posts with personal voice over corporate/marketing copy.
- If ALL candidates are low-value, pick the least-bad one but set intent="skip" and relevance below 5.

Relevance scoring (1-10): how worthwhile engaging with this specific post is for relationship-building.

Respond with a strict JSON object only.`;

const ALLOWED_INTENTS: CommentIntent[] = [
  'congratulate',
  'add_insight',
  'ask_question',
  'share_experience',
  'skip',
];

export interface BestPostDraft {
  post: DiscoveredPost;
  suggestion: CommentSuggestion;
}

export async function pickAndDraftBest(
  connection: Connection,
  posts: DiscoveredPost[],
): Promise<BestPostDraft | null> {
  if (posts.length === 0) return null;

  const userContext = connection.notes
    ? `Background on ${connection.name} (private notes — do NOT reference directly in the comment): ${connection.notes}\n\n`
    : '';

  const candidatesBlock = posts
    .map((p, i) => {
      const snippet = p.snippet.slice(0, 500);
      return `[Candidate ${i}]
Source: ${p.source}
Title: ${p.title ?? '(none)'}
Date: ${p.publishedAt ?? '(unknown)'}
Text:
"""
${snippet}
"""`;
    })
    .join('\n\n');

  const userMsg = `${userContext}Connection: ${connection.name}

You will see ${posts.length} candidate post(s) below. Pick ONE — the best for relationship-building — and draft a comment for it.

${candidatesBlock}

Return JSON with this exact shape:
{
  "best_index": <integer, 0-based index of the candidate you chose>,
  "relevance_score": <integer 1-10>,
  "summary": "<one sentence describing what the chosen post is about>",
  "suggested_comment": "<2-3 sentence comment to post as a reply>",
  "intent": "<one of: congratulate, add_insight, ask_question, share_experience, skip>"
}`;

  try {
    const res = await getClient().chat.completions.create({
      model: env.openaiModel(),
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: userMsg },
      ],
      response_format: { type: 'json_object' },
      temperature: 0.7,
      max_tokens: 500,
    });

    const text = res.choices[0]?.message?.content;
    if (!text) return null;
    const parsed = JSON.parse(text) as Record<string, unknown>;

    const idx = Number(parsed.best_index);
    const bestIndex = Number.isInteger(idx) && idx >= 0 && idx < posts.length ? idx : 0;

    const intentRaw = String(parsed.intent ?? 'skip');
    const intent: CommentIntent = ALLOWED_INTENTS.includes(intentRaw as CommentIntent)
      ? (intentRaw as CommentIntent)
      : 'skip';

    return {
      post: posts[bestIndex],
      suggestion: {
        relevanceScore: clamp(Number(parsed.relevance_score) || 0, 0, 10),
        summary: String(parsed.summary ?? '').trim(),
        suggestedComment: String(parsed.suggested_comment ?? '').trim(),
        intent,
      },
    };
  } catch (err) {
    console.error('OpenAI pickAndDraftBest failed:', err);
    return null;
  }
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}
