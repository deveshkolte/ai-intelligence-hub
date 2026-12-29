/**
 * Pure, dependency-free ranking, personalization, and validation helpers.
 * Safe to import directly in Node (`node --test`) as well as React Native / Hermes.
 */

export interface RankableItem {
  id: string;
  title: string;
  url: string;
  source: string;
  category: string;
  published_at: string;
  score: number;
  ai_score: number | null;
  source_weight?: number;
}

export interface LearnedTerm {
  term: string;
  definition: string;
  source: string;
  learnedAt: string;
}

export interface UserPrefs {
  itemVotes: Record<string, 1 | -1>;
  sourceWeights: Record<string, number>;
  categoryWeights: Record<string, number>;
  streak: number;
  lastCompletedDay: string | null;
  totalReadAllTime: number;
  glossary: LearnedTerm[];
  morningReminder: boolean;
}

export const DEFAULT_PREFS: UserPrefs = {
  itemVotes: {},
  sourceWeights: {},
  categoryWeights: {},
  streak: 0,
  lastCompletedDay: null,
  totalReadAllTime: 0,
  glossary: [],
  morningReminder: false,
};

const NOISE_TERM_RE =
  /\b(?:seo|keyword mining|anti-detect|fingerprint browser|browser tracking|scraping evasion)\b/i;
const BUILD_TAG_RE = /(?:\b[br]\d{3,}\b|\bnightly\b)/i;
const YT_VIDEO_ID_RE =
  /(?:youtube\.com\/watch\?[^\s]*v=|youtu\.be\/)([A-Za-z0-9_-]{11})(?:[&#?/]|$)/i;

export function clampWeight(val: number): number {
  return Math.max(-5, Math.min(5, val));
}

export function applyVoteToPrefs(
  prev: UserPrefs,
  item: Pick<RankableItem, 'id' | 'source' | 'category'>,
  vote: 1 | -1,
): UserPrefs {
  const existing = prev.itemVotes[item.id];
  const nextVotes = { ...prev.itemVotes };
  const nextSrc = { ...prev.sourceWeights };
  const nextCat = { ...prev.categoryWeights };

  if (existing) {
    nextSrc[item.source] = clampWeight((nextSrc[item.source] ?? 0) - existing);
    nextCat[item.category] = clampWeight((nextCat[item.category] ?? 0) - existing);
  }

  if (existing === vote) {
    delete nextVotes[item.id];
  } else {
    nextVotes[item.id] = vote;
    nextSrc[item.source] = clampWeight((nextSrc[item.source] ?? 0) + vote);
    nextCat[item.category] = clampWeight((nextCat[item.category] ?? 0) + vote);
  }

  return {
    ...prev,
    itemVotes: nextVotes,
    sourceWeights: nextSrc,
    categoryWeights: nextCat,
  };
}

export function isEnglishTitle(title: string): boolean {
  let cjk = 0;
  for (let i = 0; i < title.length; i++) {
    const code = title.charCodeAt(i);
    if (
      (code >= 0x4e00 && code <= 0x9fff) ||
      (code >= 0x3040 && code <= 0x30ff) ||
      (code >= 0xac00 && code <= 0xd7af)
    ) {
      cjk += 1;
    }
  }
  return cjk < 4;
}

export function personalScore(
  item: RankableItem,
  prefs: UserPrefs,
  nowMs = Date.now(),
): number {
  const baseAi = item.ai_score !== null ? item.ai_score : Math.min(4.5, item.score * 0.5);
  const weightBoost = ((item.source_weight ?? 3) - 3) * 0.85;
  const srcBoost = (prefs.sourceWeights[item.source] ?? 0) * 0.9;
  const catBoost = (prefs.categoryWeights[item.category] ?? 0) * 0.6;
  const voteBias = (prefs.itemVotes[item.id] ?? 0) * 1.5;
  const ts = Math.min(Date.parse(item.published_at) || nowMs, nowMs);
  const ageHours = Math.max(0, (nowMs - ts) / 3600000);
  const agePenalty = Math.min(Math.floor(ageHours / 12), 3);
  return baseAi + weightBoost + srcBoost + catBoost + voteBias - agePenalty;
}

/**
 * Curate the Daily Finish Line (7 stories):
 * - Excludes official `alerts` (they live in the dedicated ALERTS tab)
 * - English only
 * - Excludes downvoted (-1), ai_score < 5, unscored forum threads, and bare build tags
 * - Max 2 per source, max 1 release repo item
 */
export function pickTodayStories<T extends RankableItem>(
  items: T[],
  prefs: UserPrefs,
  goal = 7,
  nowMs = Date.now(),
): T[] {
  const eligible = items.filter((item) => {
    if (item.category === 'alerts') return false;
    if (!isEnglishTitle(item.title)) return false;
    if (item.source.toLowerCase().includes('forum') && item.ai_score === null) return false;
    if (prefs.itemVotes[item.id] === -1) return false;
    if (item.ai_score !== null && item.ai_score < 5) return false;
    if (
      item.source.toLowerCase().includes('releases') &&
      BUILD_TAG_RE.test(item.title) &&
      prefs.itemVotes[item.id] !== 1
    ) {
      return false;
    }
    return true;
  });

  const ranked = eligible.slice().sort((a, b) => {
    return personalScore(b, prefs, nowMs) - personalScore(a, prefs, nowMs);
  });

  const picked: T[] = [];
  const srcCounts: Record<string, number> = {};
  let releaseCount = 0;
  for (const item of ranked) {
    if (picked.length >= goal) break;
    const isRelease = item.source.toLowerCase().includes('releases');
    if (isRelease && releaseCount >= 1) continue;
    const count = srcCounts[item.source] ?? 0;
    if (count < 2) {
      picked.push(item);
      srcCounts[item.source] = count + 1;
      if (isRelease) releaseCount += 1;
    }
  }
  return picked;
}

export function pickWeeklyDigest<T extends RankableItem>(
  items: T[],
  prefs: UserPrefs,
  count = 5,
  nowMs = Date.now(),
): T[] {
  const weekCutoff = nowMs - 7 * 24 * 3600000;
  const eligible = items.filter((item) => {
    if (!isEnglishTitle(item.title)) return false;
    if (item.category === 'alerts') return false;
    if (item.source.toLowerCase().includes('forum') && item.ai_score === null) return false;
    if (prefs.itemVotes[item.id] === -1) return false;
    if (
      item.source.toLowerCase().includes('releases') &&
      BUILD_TAG_RE.test(item.title) &&
      prefs.itemVotes[item.id] !== 1
    ) {
      return false;
    }
    const ts = Date.parse(item.published_at);
    return !Number.isNaN(ts) && ts >= weekCutoff;
  });

  const ranked = eligible.slice().sort((a, b) => {
    const scoreA =
      (a.ai_score ?? Math.min(4.5, a.score * 0.5)) +
      ((a.source_weight ?? 3) - 3) * 0.7 +
      (prefs.sourceWeights[a.source] ?? 0) * 0.5;
    const scoreB =
      (b.ai_score ?? Math.min(4.5, b.score * 0.5)) +
      ((b.source_weight ?? 3) - 3) * 0.7 +
      (prefs.sourceWeights[b.source] ?? 0) * 0.5;
    return scoreB - scoreA;
  });

  const picked: T[] = [];
  const usedSources = new Set<string>();
  for (const item of ranked) {
    if (picked.length >= count) break;
    if (usedSources.has(item.source)) continue;
    picked.push(item);
    usedSources.add(item.source);
  }
  return picked;
}

export function parseTermCard(raw: string): { term: string; definition: string } | null {
  if (!raw || !raw.trim()) return null;
  let cleaned = raw
    .trim()
    .replace(/\n+/g, ' ')
    .replace(/^(?:key\s+)?term\s*:\s*/i, '')
    .trim();
  if (NOISE_TERM_RE.test(cleaned)) return null;
  if (!cleaned.includes(':')) {
    for (const sep of [' – ', ' — ']) {
      if (cleaned.includes(sep)) {
        const [head, ...rest] = cleaned.split(sep);
        const tail = rest.join(sep).trim();
        if (head.trim().length >= 2 && head.trim().length <= 50 && tail.length >= 8) {
          cleaned = `${head.trim()}: ${tail}`;
          break;
        }
      }
    }
  }
  const idx = cleaned.indexOf(':');
  if (idx < 2 || idx > 50) return null;
  let term = cleaned.slice(0, idx).trim();
  const definition = cleaned.slice(idx + 1).trim();
  if (term.length < 2 || definition.length < 8) return null;
  // Capitalize plain lowercase prose heads (e.g. "cryptanalysis") while keeping
  // technical identifiers ("tts-1-hd", "vLLM", "llama.cpp") untouched.
  const firstWord = term.split(/\s+/, 1)[0];
  if (/^[a-z]{3,}$/.test(firstWord)) {
    term = term[0].toUpperCase() + term.slice(1);
  }
  return { term, definition };
}

export function getYouTubeVideoId(url: string): string | null {
  if (!url) return null;
  const match = YT_VIDEO_ID_RE.exec(url.trim());
  return match ? match[1] : null;
}

export function getYouTubeThumbnailUrl(url: string): string | null {
  const id = getYouTubeVideoId(url);
  return id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : null;
}

export function isYouTubeUrl(url: string): boolean {
  return Boolean(getYouTubeVideoId(url));
}

const SAFE_HTTP_URL_RE = /^https?:\/\/[A-Za-z0-9.-]+(?::\d+)?(?:[/?#][^\s]*)?$/i;

export function isSafeHttpUrl(raw: string): boolean {
  if (!raw || typeof raw !== 'string') return false;
  return SAFE_HTTP_URL_RE.test(raw.trim());
}
