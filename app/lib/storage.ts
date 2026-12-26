import AsyncStorage from '@react-native-async-storage/async-storage';
import { FeedPayload, FeedSchema } from './schema';

const KEYS = {
  FEED_CACHE: 'aih:feed_cache:v1',
  BOOKMARKS: 'aih:bookmarks:v1',
  READ_IDS: 'aih:read_ids:v1',
} as const;

export async function loadCachedFeed(): Promise<FeedPayload | null> {
  try {
    const raw = await AsyncStorage.getItem(KEYS.FEED_CACHE);
    if (!raw) return null;
    const parsed = FeedSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export async function saveCachedFeed(feed: FeedPayload): Promise<void> {
  try {
    await AsyncStorage.setItem(KEYS.FEED_CACHE, JSON.stringify(feed));
  } catch {
    // Cache write failure should not crash the reader UI.
  }
}

export async function loadStringSet(key: keyof typeof KEYS): Promise<Set<string>> {
  try {
    const raw = await AsyncStorage.getItem(KEYS[key]);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return new Set();
    return new Set(arr.filter((v): v is string => typeof v === 'string'));
  } catch {
    return new Set();
  }
}

export async function saveStringSet(
  key: keyof typeof KEYS,
  values: Set<string>,
): Promise<void> {
  try {
    await AsyncStorage.setItem(KEYS[key], JSON.stringify(Array.from(values)));
  } catch {
    // Non-fatal persistence failure.
  }
}
