import { env } from './env.js';
import type { CommentSuggestion, Connection, DiscoveredPost } from './types.js';

function quote(text: string, maxChars = 500): string {
  const trimmed = text.length > maxChars ? text.slice(0, maxChars) + '…' : text;
  return trimmed
    .split('\n')
    .map((l) => `> ${l}`)
    .join('\n');
}

export async function notifySlack(
  connection: Connection,
  post: DiscoveredPost,
  suggestion: CommentSuggestion,
): Promise<void> {
  const sourceLabel = post.source === 'linkedin' ? 'LinkedIn' : 'their feed';
  const blocks: Record<string, unknown>[] = [
    {
      type: 'header',
      text: { type: 'plain_text', text: `${connection.name} posted on ${sourceLabel}` },
    },
    {
      type: 'context',
      elements: [
        {
          type: 'mrkdwn',
          text: `*Relevance:* ${suggestion.relevanceScore}/10  •  *Intent:* ${suggestion.intent}${post.publishedAt ? `  •  ${post.publishedAt}` : ''}`,
        },
      ],
    },
    {
      type: 'section',
      text: { type: 'mrkdwn', text: `*Summary:* ${suggestion.summary}` },
    },
    {
      type: 'section',
      text: { type: 'mrkdwn', text: `*Their post:*\n${quote(post.snippet)}` },
    },
    {
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: `*Suggested comment:*\n\`\`\`\n${suggestion.suggestedComment}\n\`\`\``,
      },
    },
    {
      type: 'actions',
      elements: [
        {
          type: 'button',
          text: { type: 'plain_text', text: 'Open post' },
          url: post.url,
          style: 'primary',
        },
      ],
    },
    { type: 'divider' },
  ];

  const payload = {
    text: `${connection.name} posted: ${suggestion.summary}`,
    blocks,
  };

  const res = await fetch(env.slackWebhookUrl(), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const body = await res.text();
    console.error('Slack webhook failed:', res.status, body);
  }
}
