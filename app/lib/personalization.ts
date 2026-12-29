import AsyncStorage from '@react-native-async-storage/async-storage';
import * as WebBrowser from 'expo-web-browser';
import { Alert, Linking } from 'react-native';
import { isSafeHttpUrl } from './schema';
import { DS } from './theme';
import {
  applyVoteToPrefs,
  clampWeight,
  DEFAULT_PREFS,
  getYouTubeThumbnailUrl,
  getYouTubeVideoId,
  isEnglishTitle,
  isYouTubeUrl,
  parseTermCard,
  personalScore,
  pickTodayStories,
  pickWeeklyDigest,
  type LearnedTerm,
  type UserPrefs,
} from './ranking';

export {
  applyVoteToPrefs,
  clampWeight,
  DEFAULT_PREFS,
  getYouTubeThumbnailUrl,
  getYouTubeVideoId,
  isEnglishTitle,
  isYouTubeUrl,
  parseTermCard,
  personalScore,
  pickTodayStories,
  pickWeeklyDigest,
};
export type { LearnedTerm, UserPrefs };

const PREFS_KEY = 'aih:prefs:v1';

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

export async function openArticleInApp(url: string): Promise<void> {
  if (!isSafeHttpUrl(url)) {
    Alert.alert('Blocked link', 'Only http:// and https:// links are allowed.');
    return;
  }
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
