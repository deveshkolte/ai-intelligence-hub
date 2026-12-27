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

const AUTO_REFRESH_MS = 3 * 60 * 1000;
import { FeedItem, FeedPayload, FeedSchema } from './schema';
import {
  loadCachedFeed,
  loadStringSet,
  saveCachedFeed,
  saveStringSet,
} from './storage';

interface FeedContextValue {
  feed: FeedPayload | null;
  loading: boolean;
  refreshing: boolean;
  offline: boolean;
  error: string | null;
  bookmarks: Set<string>;
  readIds: Set<string>;
  refresh: () => Promise<void>;
  toggleBookmark: (id: string) => void;
  markRead: (id: string) => void;
  toggleRead: (id: string) => void;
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
  const inFlightRef = useRef(false);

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
      const [cached, savedBookmarks, savedRead] = await Promise.all([
        loadCachedFeed(),
        loadStringSet('BOOKMARKS'),
        loadStringSet('READ_IDS'),
      ]);
      if (!active) return;
      if (cached) {
        setFeed(cached);
        setLoading(false);
      }
      setBookmarks(savedBookmarks);
      setReadIds(savedRead);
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
    setReadIds((prev) => {
      if (prev.has(id)) return prev;
      const next = new Set(prev);
      next.add(id);
      void saveStringSet('READ_IDS', next);
      return next;
    });
  }, []);

  const toggleRead = useCallback((id: string) => {
    setReadIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      void saveStringSet('READ_IDS', next);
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
      refresh,
      toggleBookmark,
      markRead,
      toggleRead,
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
      refresh,
      toggleBookmark,
      markRead,
      toggleRead,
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
