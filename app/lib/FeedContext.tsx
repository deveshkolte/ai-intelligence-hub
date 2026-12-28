import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState } from 'react-native';
import { FEED_URL, FETCH_TIMEOUT_MS } from './config';
import {
  applyVoteToPrefs,
  DEFAULT_PREFS,
  loadPrefs,
  parseTermCard,
  savePrefs,
  todayDayKey,
  UserPrefs,
  yesterdayDayKey,
} from './personalization';
import { FeedItem, FeedPayload, FeedSchema } from './schema';
import {
  loadCachedFeed,
  loadStringSet,
  saveCachedFeed,
  saveStringSet,
} from './storage';

const AUTO_REFRESH_MS = 3 * 60 * 1000;

interface FeedContextValue {
  feed: FeedPayload | null;
  loading: boolean;
  refreshing: boolean;
  offline: boolean;
  error: string | null;
  bookmarks: Set<string>;
  readIds: Set<string>;
  prefs: UserPrefs;
  refresh: () => Promise<void>;
  toggleBookmark: (id: string) => void;
  markRead: (id: string) => void;
  toggleRead: (id: string) => void;
  voteStory: (item: FeedItem, vote: 1 | -1) => void;
  markTermLearned: (rawTerm: string, source: string) => void;
  removeLearnedTerm: (term: string) => void;
  isTermLearned: (rawTerm: string) => boolean;
  recordTodayGoalComplete: () => void;
  setMorningReminderEnabled: (enabled: boolean) => void;
  getItemById: (id: string) => FeedItem | undefined;
}

const FeedContext = createContext<FeedContextValue | null>(null);

async function fetchValidatedFeed(): Promise<FeedPayload> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const sep = FEED_URL.includes('?') ? '&' : '?';
    const bustedUrl = `${FEED_URL}${sep}t=${Date.now()}`;
    const res = await fetch(bustedUrl, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'Cache-Control': 'no-cache',
      },
    });
    if (!res.ok) {
      throw new Error(`Feed returned HTTP ${res.status}`);
    }
    const json = await res.json();
    const parsed = FeedSchema.safeParse(json);
    if (!parsed.success) {
      throw new Error(`Invalid feed schema: ${parsed.error.issues[0]?.message ?? 'unknown'}`);
    }
    return parsed.data;
  } finally {
    clearTimeout(timer);
  }
}

export function FeedProvider({ children }: { children: React.ReactNode }) {
  const [feed, setFeed] = useState<FeedPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [offline, setOffline] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [bookmarks, setBookmarks] = useState<Set<string>>(new Set());
  const [readIds, setReadIds] = useState<Set<string>>(new Set());
  const [prefs, setPrefs] = useState<UserPrefs>(DEFAULT_PREFS);
  const inFlightRef = useRef(false);
  const readIdsRef = useRef<Set<string>>(new Set());

  const loadRemote = useCallback(async (isRefresh: boolean) => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    if (isRefresh) {
      setRefreshing(true);
    }
    try {
      const next = await fetchValidatedFeed();
      setFeed(next);
      setOffline(false);
      setError(null);
      await saveCachedFeed(next);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to load feed';
      setOffline(true);
      setError(msg);
    } finally {
      inFlightRef.current = false;
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      const [cached, savedBookmarks, savedRead, savedPrefs] = await Promise.all([
        loadCachedFeed(),
        loadStringSet('BOOKMARKS'),
        loadStringSet('READ_IDS'),
        loadPrefs(),
      ]);
      if (!active) return;
      if (cached) {
        setFeed(cached);
        setLoading(false);
      }
      setBookmarks(savedBookmarks);
      readIdsRef.current = savedRead;
      setReadIds(savedRead);
      setPrefs(savedPrefs);
      await loadRemote(false);
    })();
    const interval = setInterval(() => {
      void loadRemote(false);
    }, AUTO_REFRESH_MS);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void loadRemote(false);
      }
    });
    return () => {
      active = false;
      clearInterval(interval);
      sub.remove();
    };
  }, [loadRemote]);

  const refresh = useCallback(async () => {
    await loadRemote(true);
  }, [loadRemote]);

  const toggleBookmark = useCallback((id: string) => {
    setBookmarks((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      void saveStringSet('BOOKMARKS', next);
      return next;
    });
  }, []);

  const markRead = useCallback((id: string) => {
    if (readIdsRef.current.has(id)) return;
    const next = new Set(readIdsRef.current);
    next.add(id);
    readIdsRef.current = next;
    setReadIds(next);
    void saveStringSet('READ_IDS', next);
    setPrefs((p) => {
      const updated = { ...p, totalReadAllTime: p.totalReadAllTime + 1 };
      void savePrefs(updated);
      return updated;
    });
  }, []);

  const toggleRead = useCallback((id: string) => {
    const next = new Set(readIdsRef.current);
    const adding = !next.has(id);
    if (adding) {
      next.add(id);
    } else {
      next.delete(id);
    }
    readIdsRef.current = next;
    setReadIds(next);
    void saveStringSet('READ_IDS', next);
    if (adding) {
      setPrefs((p) => {
        const updated = { ...p, totalReadAllTime: p.totalReadAllTime + 1 };
        void savePrefs(updated);
        return updated;
      });
    }
  }, []);

  const voteStory = useCallback((item: FeedItem, vote: 1 | -1) => {
    setPrefs((prev) => {
      const next = applyVoteToPrefs(prev, item, vote);
      void savePrefs(next);
      return next;
    });
  }, []);

  const markTermLearned = useCallback((rawTerm: string, source: string) => {
    const parsed = parseTermCard(rawTerm);
    if (!parsed) return;
    setPrefs((prev) => {
      const exists = prev.glossary.some(
        (t) => t.term.toLowerCase() === parsed.term.toLowerCase(),
      );
      if (exists) return prev;
      const next: UserPrefs = {
        ...prev,
        glossary: [
          {
            term: parsed.term,
            definition: parsed.definition,
            source,
            learnedAt: new Date().toISOString(),
          },
          ...prev.glossary,
        ],
      };
      void savePrefs(next);
      return next;
    });
  }, []);

  const removeLearnedTerm = useCallback((term: string) => {
    setPrefs((prev) => {
      const next: UserPrefs = {
        ...prev,
        glossary: prev.glossary.filter(
          (t) => t.term.toLowerCase() !== term.toLowerCase(),
        ),
      };
      void savePrefs(next);
      return next;
    });
  }, []);

  const isTermLearned = useCallback(
    (rawTerm: string) => {
      const parsed = parseTermCard(rawTerm);
      if (!parsed) return false;
      return prefs.glossary.some(
        (t) => t.term.toLowerCase() === parsed.term.toLowerCase(),
      );
    },
    [prefs.glossary],
  );

  const recordTodayGoalComplete = useCallback(() => {
    const today = todayDayKey();
    const yesterday = yesterdayDayKey();
    setPrefs((prev) => {
      if (prev.lastCompletedDay === today) return prev;
      const nextStreak = prev.lastCompletedDay === yesterday ? prev.streak + 1 : 1;
      const next: UserPrefs = {
        ...prev,
        streak: nextStreak,
        lastCompletedDay: today,
      };
      void savePrefs(next);
      return next;
    });
  }, []);

  const setMorningReminderEnabled = useCallback((enabled: boolean) => {
    setPrefs((prev) => {
      const next: UserPrefs = { ...prev, morningReminder: enabled };
      void savePrefs(next);
      return next;
    });
  }, []);

  const getItemById = useCallback(
    (id: string) => feed?.items.find((item) => item.id === id),
    [feed],
  );

  const value = useMemo(
    () => ({
      feed,
      loading,
      refreshing,
      offline,
      error,
      bookmarks,
      readIds,
      prefs,
      refresh,
      toggleBookmark,
      markRead,
      toggleRead,
      voteStory,
      markTermLearned,
      removeLearnedTerm,
      isTermLearned,
      recordTodayGoalComplete,
      setMorningReminderEnabled,
      getItemById,
    }),
    [
      feed,
      loading,
      refreshing,
      offline,
      error,
      bookmarks,
      readIds,
      prefs,
      refresh,
      toggleBookmark,
      markRead,
      toggleRead,
      voteStory,
      markTermLearned,
      removeLearnedTerm,
      isTermLearned,
      recordTodayGoalComplete,
      setMorningReminderEnabled,
      getItemById,
    ],
  );

  return <FeedContext.Provider value={value}>{children}</FeedContext.Provider>;
}

export function useFeed(): FeedContextValue {
  const ctx = useContext(FeedContext);
  if (!ctx) {
    throw new Error('useFeed must be used inside FeedProvider');
  }
  return ctx;
}
