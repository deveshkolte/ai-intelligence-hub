import { z } from 'zod';

export const ALLOWED_CATEGORIES = [
  'models',
  'research',
  'agents',
  'tools',
  'open-source',
  'business',
  'people',
  'alerts',
] as const;

export type Category = (typeof ALLOWED_CATEGORIES)[number];

export function isSafeHttpUrl(raw: string): boolean {
  if (!raw || typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed.startsWith('https://') && !trimmed.startsWith('http://')) {
    return false;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

const SafeUrlSchema = z.string().refine(isSafeHttpUrl, {
  message: 'Only http:// and https:// URLs are allowed',
});

export const SourceHealthSchema = z.object({
  source: z.string(),
  ok: z.boolean(),
  error: z.string().nullable(),
});

export const FeedItemSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  url: SafeUrlSchema,
  source: z.string().min(1),
  other_links: z.array(SafeUrlSchema).default([]),
  category: z.enum(ALLOWED_CATEGORIES),
  published_at: z.string(),
  score: z.number(),
  ai_score: z.number().nullable(),
  summary: z.string().nullable(),
  why_it_matters: z.string().nullable(),
  term: z.string().nullable(),
});

export const FeedSchema = z.object({
  schema: z.literal(1),
  generated_at: z.string(),
  health: z.array(SourceHealthSchema),
  items: z.array(FeedItemSchema),
});

export type SourceHealth = z.infer<typeof SourceHealthSchema>;
export type FeedItem = z.infer<typeof FeedItemSchema>;
export type FeedPayload = z.infer<typeof FeedSchema>;

export function formatRelativeTime(iso: string): string {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return 'unknown';
  const diffMin = Math.max(0, Math.floor((Date.now() - ts) / 60000));
  if (diffMin < 1) return 'just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  return `${diffDays}d ago`;
}
