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
}

export const DEFAULT_PREFS: UserPrefs = {
  itemVotes: {},
  sourceWeights: {},
  categoryWeights: {},
  streak: 0,
  lastCompletedDay: null,
  totalReadAllTime: 0,
  glossary: [],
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
  const baseAi = item.ai_score !== null ? item.ai_score : Math.min(5, item.score * 0.6);
  const srcBoost = (prefs.sourceWeights[item.source] ?? 0) * 0.9;
  const catBoost = (prefs.categoryWeights[item.category] ?? 0) * 0.6;
  const voteBias = (prefs.itemVotes[item.id] ?? 0) * 1.5;
  const ts = Math.min(Date.parse(item.published_at) || nowMs, nowMs);
  const ageHours = Math.max(0, (nowMs - ts) / 3600000);
  const agePenalty = Math.min(Math.floor(ageHours / 8), 4);
  return baseAi + srcBoost + catBoost + voteBias - agePenalty;
}

/**
 * Curate the Daily Finish Line (7 stories):
 * - English only
 * - No downvoted-out garbage (item vote -1 pushed down / excluded when enough alternatives)
 * - Max 2 per source for real breadth
 * - Personalized live using thumbs up/down weights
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
    if (item.ai_score !== null && item.ai_score < 4) return false;
    return true;
  });

  const ranked = eligible.slice().sort((a, b) => {
    return personalScore(b, prefs, nowMs) - personalScore(a, prefs, nowMs);
  });

  const picked: FeedItem[] = [];
  const srcCounts: Record<string, number> = {};
  for (const item of ranked) {
    if (picked.length >= goal) break;
    const count = srcCounts[item.source] ?? 0;
    if (count < 2) {
      picked.push(item);
      srcCounts[item.source] = count + 1;
    }
  }
  return picked;
}

export function parseTermCard(raw: string): { term: string; definition: string } | null {
  if (!raw || !raw.trim()) return null;
  const cleaned = raw.trim();
  const idx = cleaned.indexOf(':');
  if (idx > 0 && idx < 60) {
    const term = cleaned.slice(0, idx).trim();
    const definition = cleaned.slice(idx + 1).trim();
    if (term && definition) return { term, definition };
  }
  return {
    term: cleaned.slice(0, 60),
    definition: 'Tap "Read full article" on the story to inspect how this concept is used in context.',
  };
}

export async function openArticleInApp(url: string): Promise<void> {
  if (!isSafeHttpUrl(url)) {
    Alert.alert('Blocked link', 'Only http:// and https:// links are allowed.');
    return;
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
