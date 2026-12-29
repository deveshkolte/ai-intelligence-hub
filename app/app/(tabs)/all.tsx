import React, { useMemo, useRef, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { FlashList } from '@shopify/flash-list';
import * as Haptics from 'expo-haptics';
import { useFeed } from '@/lib/FeedContext';
import {
  ALLOWED_CATEGORIES,
  Category,
  FeedItem,
  formatRelativeTime,
} from '@/lib/schema';
import { DS } from '@/lib/theme';
import { ItemCard } from '@/components/ItemCard';
import {
  EmptyView,
  ErrorView,
  LoadingView,
  OfflineBanner,
  StaleFeedBanner,
} from '@/components/StateBanner';

type FilterCat = 'all' | 'videos' | Category;
type SortMode = 'latest' | 'top';
type TimeWindow = '24h' | '7d' | '30d' | 'all';

const WINDOW_HOURS: Record<TimeWindow, number | null> = {
  '24h': 24,
  '7d': 168,
  '30d': 720,
  all: null,
};

export default function AllScreen() {
  const { feed, loading, refreshing, offline, error, refresh } = useFeed();
  const listRef = useRef<React.ComponentRef<typeof FlashList<FeedItem>> | null>(
    null,
  );
  const [query, setQuery] = useState('');
  const [selectedCat, setSelectedCat] = useState<FilterCat>('all');
  const [selectedSource, setSelectedSource] = useState<string>('all');
  const [sortMode, setSortMode] = useState<SortMode>('latest');
  const [timeWindow, setTimeWindow] = useState<TimeWindow>('all');
  const [showSources, setShowSources] = useState(false);

  const sources = useMemo(() => {
    const unique = new Set((feed?.items ?? []).map((i) => i.source));
    return ['all', ...Array.from(unique).sort()];
  }, [feed]);

  const scrollTop = () => {
    listRef.current?.scrollToOffset({ offset: 0, animated: true });
  };

  const filtered = useMemo(() => {
    const items = feed?.items ?? [];
    const q = query.trim().toLowerCase();
    const nowMs = Date.now();
    const maxHours = WINDOW_HOURS[timeWindow];
    const cutoffMs = maxHours !== null ? nowMs - maxHours * 3600000 : null;

    const matched = items.filter((item) => {
      if (selectedCat === 'videos') {
        const isVideo =
          item.source.toLowerCase().startsWith('youtube') ||
          item.url.toLowerCase().includes('youtube.com/watch');
        if (!isVideo) return false;
      } else if (selectedCat !== 'all' && item.category !== selectedCat) {
        return false;
      }
      if (selectedSource !== 'all' && item.source !== selectedSource) return false;
      if (cutoffMs !== null) {
        const ts = Date.parse(item.published_at);
        if (!Number.isNaN(ts) && ts < cutoffMs) return false;
      }
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.source.toLowerCase().includes(q) ||
        (item.summary ?? '').toLowerCase().includes(q) ||
        (item.snippet ?? '').toLowerCase().includes(q)
      );
    });

    return matched.slice().sort((a, b) => {
      if (sortMode === 'latest') {
        const ta = Math.min(Date.parse(a.published_at) || 0, nowMs);
        const tb = Math.min(Date.parse(b.published_at) || 0, nowMs);
        return tb - ta;
      }
      const sa = a.ai_score !== null ? a.ai_score : -1;
      const sb = b.ai_score !== null ? b.ai_score : -1;
      if (sb !== sa) return sb - sa;
      return (b.score ?? 0) - (a.score ?? 0);
    });
  }, [feed, query, selectedCat, selectedSource, sortMode, timeWindow]);

  const hasFilters =
    Boolean(query.trim()) ||
    selectedCat !== 'all' ||
    selectedSource !== 'all' ||
    timeWindow !== 'all';

  const clearFilters = () => {
    void Haptics.selectionAsync();
    setQuery('');
    setSelectedCat('all');
    setSelectedSource('all');
    setTimeWindow('all');
    scrollTop();
  };

  if (loading && !feed) return <LoadingView />;
  if (!feed && error) return <ErrorView message={error} onRetry={refresh} />;

  const lastUpdated = feed ? formatRelativeTime(feed.generated_at) : null;

  return (
    <View style={styles.container}>
      {offline ? (
        <OfflineBanner lastUpdated={lastUpdated} error={error} />
      ) : (
        <StaleFeedBanner generatedAt={feed?.generated_at ?? null} />
      )}

      {/* Search + source filter rail */}
      <View style={styles.searchRow}>
        <View style={styles.searchBox}>
          <Ionicons name="search-outline" size={16} color={DS.quietChrome} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search titles, sources, snippets"
            placeholderTextColor={DS.mutedChrome}
            style={styles.search}
            clearButtonMode="while-editing"
            autoCapitalize="none"
            autoCorrect={false}
          />
          {query.length > 0 ? (
            <Pressable
              onPress={() => setQuery('')}
              hitSlop={8}
              accessibilityLabel="Clear search"
            >
              <Ionicons name="close" size={16} color={DS.quietChrome} />
            </Pressable>
          ) : null}
        </View>
        <Pressable
          onPress={() => setShowSources((v) => !v)}
          style={[
            styles.filterBtn,
            (showSources || selectedSource !== 'all') && styles.filterBtnActive,
          ]}
          accessibilityLabel="Filter by source"
        >
          <Ionicons name="funnel-outline" size={16} color={DS.ink} />
        </Pressable>
      </View>

      {/* Expandable source drawer */}
      {showSources ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.sourceStrip}
        >
          {sources.map((src) => {
            const active = selectedSource === src;
            return (
              <Pressable
                key={src}
                onPress={() => {
                  void Haptics.selectionAsync();
                  setSelectedSource(src);
                  scrollTop();
                }}
                style={[styles.sourceItem, active && styles.sourceItemActive]}
              >
                <Text
                  style={[styles.sourceText, active && styles.sourceTextActive]}
                  numberOfLines={1}
                >
                  {src === 'all' ? 'ALL SOURCES' : src}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}

      {/* Sort & freshness control strip */}
      <View style={styles.controlStrip}>
        <View style={styles.segGroup}>
          {(['latest', 'top'] as SortMode[]).map((mode) => {
            const active = sortMode === mode;
            return (
              <Pressable
                key={mode}
                onPress={() => {
                  void Haptics.selectionAsync();
                  setSortMode(mode);
                  scrollTop();
                }}
                style={[styles.segBtn, active && styles.segBtnActive]}
              >
                <Text style={[styles.segText, active && styles.segTextActive]}>
                  {mode.toUpperCase()}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <View style={styles.segGroup}>
          {(['24h', '7d', '30d', 'all'] as TimeWindow[]).map((win) => {
            const active = timeWindow === win;
            return (
              <Pressable
                key={win}
                onPress={() => {
                  void Haptics.selectionAsync();
                  setTimeWindow(win);
                  scrollTop();
                }}
                style={[styles.winBtn, active && styles.winBtnActive]}
              >
                <Text style={[styles.winText, active && styles.winTextActive]}>
                  {win.toUpperCase()}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* Hard-underline category tabs */}
      <View style={styles.tabBar}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.tabs}
        >
          {(['all', 'videos', ...ALLOWED_CATEGORIES] as FilterCat[]).map((cat) => {
            const active = selectedCat === cat;
            return (
              <Pressable
                key={cat}
                onPress={() => {
                  void Haptics.selectionAsync();
                  setSelectedCat(cat);
                  scrollTop();
                }}
                style={styles.tab}
              >
                <Text style={[styles.tabText, active && styles.tabTextActive]}>
                  {cat.toUpperCase()}
                </Text>
                {active ? <View style={styles.tabLine} /> : null}
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {/* Compact status bar: count + freshness + reset */}
      <View style={styles.metaBar}>
        <Text style={styles.metaText}>
          {filtered.length} STORIES · {sortMode.toUpperCase()}
          {lastUpdated ? ` · UPDATED ${lastUpdated.toUpperCase()}` : ''}
        </Text>
        {hasFilters ? (
          <Pressable onPress={clearFilters} hitSlop={8}>
            <Text style={styles.resetText}>RESET</Text>
          </Pressable>
        ) : null}
      </View>

      <FlashList
        ref={listRef}
        data={filtered}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => <ItemCard item={item} />}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={refresh}
            tintColor={DS.fuchsia}
          />
        }
        ListEmptyComponent={
          <EmptyView
            title="No matches."
            subtitle="Clear filters or widen the time window."
          />
        }
        contentContainerStyle={styles.listContent}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: DS.canvas },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: DS.chrome,
  },
  searchBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  search: {
    flex: 1,
    color: DS.ink,
    paddingVertical: 6,
    fontSize: 15,
    fontWeight: '400',
  },
  filterBtn: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: DS.chrome,
  },
  filterBtnActive: {
    backgroundColor: DS.fuchsia,
    borderColor: DS.fuchsia,
  },
  sourceStrip: {
    paddingHorizontal: 20,
    paddingVertical: 10,
    gap: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: DS.chrome,
  },
  sourceItem: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: DS.chrome,
  },
  sourceItemActive: {
    backgroundColor: DS.violet,
    borderColor: DS.violet,
  },
  sourceText: {
    color: DS.quietChrome,
    fontSize: 11,
    fontWeight: '400',
  },
  sourceTextActive: {
    color: DS.ink,
  },
  controlStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: DS.chrome,
    gap: 8,
  },
  segGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  segBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: DS.chrome,
  },
  segBtnActive: {
    backgroundColor: DS.ink,
    borderColor: DS.ink,
  },
  segText: {
    color: DS.quietChrome,
    fontSize: 10,
    fontWeight: '500',
    letterSpacing: 0.8,
  },
  segTextActive: {
    color: DS.canvas,
  },
  winBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: DS.chrome,
  },
  winBtnActive: {
    backgroundColor: DS.fuchsia,
    borderColor: DS.fuchsia,
  },
  winText: {
    color: DS.quietChrome,
    fontSize: 10,
    fontWeight: '500',
    letterSpacing: 0.6,
  },
  winTextActive: {
    color: DS.ink,
  },
  tabBar: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: DS.chrome,
  },
  tabs: {
    paddingHorizontal: 20,
    gap: 20,
  },
  tab: {
    paddingVertical: 11,
    position: 'relative',
  },
  tabText: {
    color: DS.mutedChrome,
    fontSize: 11,
    fontWeight: '400',
    letterSpacing: 0.9,
  },
  tabTextActive: {
    color: DS.ink,
  },
  tabLine: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 2,
    backgroundColor: DS.fuchsia,
  },
  metaBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#1E1E1E',
  },
  metaText: {
    color: DS.mutedChrome,
    fontSize: 10,
    letterSpacing: 0.7,
  },
  resetText: {
    color: DS.fuchsia,
    fontSize: 10,
    fontWeight: '600',
    letterSpacing: 0.8,
  },
  listContent: { paddingBottom: 32 },
});
