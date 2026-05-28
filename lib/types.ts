export interface Connection {
  rowIndex: number;
  name: string;
  linkedinUrl: string;
  rssUrl?: string;
  lastPostId?: string;
  lastCheckedAt?: string;
  notes?: string;
}

export type PostSource = 'linkedin' | 'rss';

export interface DiscoveredPost {
  source: PostSource;
  id: string;
  url: string;
  title?: string;
  snippet: string;
  publishedAt?: string;
}

export type CommentIntent =
  | 'congratulate'
  | 'add_insight'
  | 'ask_question'
  | 'share_experience'
  | 'skip';

export interface CommentSuggestion {
  relevanceScore: number;
  summary: string;
  suggestedComment: string;
  intent: CommentIntent;
}

export interface RunSummary {
  processed: number;
  postsFound: number;
  notified: number;
  skipped: number;
  errors: number;
  durationMs: number;
}
