import AsyncStorage from '@react-native-async-storage/async-storage';
import * as WebBrowser from 'expo-web-browser';
import { Alert, Linking } from 'react-native';
import { FeedItem, isSafeHttpUrl } from './schema';
import { DS } from './theme';

const PREFS_KEY = 'aih:prefs:v1';

export interface LearnedTerm {
  term: string;
  definition: string;
  source: string;
  learnedAt: string;
}

export interface UserPrefs {
  /** Per-item vote: 1 (more like this) or -1 (less like this) */
  itemVotes: Record<string, 1 | -1>;
  /** Local ranking weights adjusted by thumbs up/down, clamped [-5, 5] */
  sourceWeights: Record<string, number>;
  categoryWeights: Record<string, number>;
  /** Reading streak */
  streak: number;
  lastCompletedDay: string | null;
  totalReadAllTime: number;
  /** Learned AI glossary terms */
  glossary: LearnedTerm[];
  /** Daily local morning notification reminder (07:00 local time) */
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

export function todayDayKey(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function yesterdayDayKey(now = new Date()): string {
  const prev = new Date(now.getTime() - 86400000);
  return todayDayKey(prev);
}

export async function loadPrefs(): Promise<UserPrefs> {
  try {
    const raw = await AsyncStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw) as Partial<UserPrefs>;
    return {
      itemVotes: parsed.itemVotes && typeof parsed.itemVotes === 'object' ? parsed.itemVotes : {},
      sourceWeights:
        parsed.sourceWeights && typeof parsed.sourceWeights === 'object'
          ? parsed.sourceWeights
          : {},
      categoryWeights:
        parsed.categoryWeights && typeof parsed.categoryWeights === 'object'
          ? parsed.categoryWeights
          : {},
      streak: typeof parsed.streak === 'number' ? parsed.streak : 0,
      lastCompletedDay:
        typeof parsed.lastCompletedDay === 'string' ? parsed.lastCompletedDay : null,
      totalReadAllTime:
        typeof parsed.totalReadAllTime === 'number' ? parsed.totalReadAllTime : 0,
      glossary: Array.isArray(parsed.glossary) ? parsed.glossary : [],
      morningReminder: Boolean(parsed.morningReminder),
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

export async function savePrefs(prefs: UserPrefs): Promise<void> {
  try {
    await AsyncStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Non-fatal persistence error.
  }
}

export function clampWeight(val: number): number {
  return Math.max(-5, Math.min(5, val));
}

export function applyVoteToPrefs(
  prev: UserPrefs,
  item: FeedItem,
  vote: 1 | -1,
): UserPrefs {
  const existing = prev.itemVotes[item.id];
  const nextVotes = { ...prev.itemVotes };
  const nextSrc = { ...prev.sourceWeights };
  const nextCat = { ...prev.categoryWeights };

  // Remove old vote effect if toggling or switching.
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

export function personalScore(item: FeedItem, prefs: UserPrefs, nowMs = Date.now()): number {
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

const NOISE_TERM_RE = /\b(?:seo|keyword mining|anti-detect|fingerprint browser|browser tracking|scraping evasion)\b/i;
const BUILD_TAG_RE = /(?:\b[br]\d{3,}\b|\bnightly\b)/i;

/**
 * Curate the Daily Finish Line (7 stories):
 * - English only
 * - No downvoted-out garbage (item vote -1 excluded)
 * - Skip bare build tags & nightly builds unless explicitly upvoted
 * - Max 2 per source, max 1 release repo item for real breadth
 * - Personalized live using source authority (source_weight) + thumbs up/down
 */
export function pickTodayStories(
  items: FeedItem[],
  prefs: UserPrefs,
  goal = 7,
): FeedItem[] {
  const nowMs = Date.now();
  const eligible = items.filter((item) => {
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

  const picked: FeedItem[] = [];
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
  const term = cleaned.slice(0, idx).trim();
  const definition = cleaned.slice(idx + 1).trim();
  if (term.length < 2 || definition.length < 8) return null;
  return { term, definition };
}

export function pickWeeklyDigest(
  items: FeedItem[],
  prefs: UserPrefs,
  count = 5,
): FeedItem[] {
  const nowMs = Date.now();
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

  const picked: FeedItem[] = [];
  const usedSources = new Set<string>();
  for (const item of ranked) {
    if (picked.length >= count) break;
    if (usedSources.has(item.source)) continue;
    picked.push(item);
    usedSources.add(item.source);
  }
  return picked;
}

const YT_VIDEO_ID_RE =
  /(?:youtube\.com\/watch\?[^\s]*v=|youtu\.be\/)([A-Za-z0-9_-]{11})(?:[&#?/]|$)/i;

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

export async function openArticleInApp(url: string): Promise<void> {
  if (!isSafeHttpUrl(url)) {
    Alert.alert('Blocked link', 'Only http:// and https:// links are allowed.');
    return;
  }
  // Open YouTube links natively so Android hands off to the YouTube app instead of Chrome tabs.
  if (isYouTubeUrl(url)) {
    try {
      const ok = await Linking.canOpenURL(url);
      if (ok) {
        await Linking.openURL(url);
        return;
      }
    } catch {
      // Fall through to in-app browser.
    }
  }
  try {
    await WebBrowser.openBrowserAsync(url, {
      toolbarColor: DS.canvas,
      controlsColor: DS.fuchsia,
      enableBarCollapsing: true,
      showTitle: true,
    });
  } catch {
    const ok = await Linking.canOpenURL(url);
    if (ok) {
      await Linking.openURL(url);
    } else {
      Alert.alert('Cannot open link', url);
    }
  }
}
