import React, { useMemo, useState } from 'react';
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
import { useFeed } from '@/lib/FeedContext';
import { ALLOWED_CATEGORIES, Category, formatRelativeTime } from '@/lib/schema';
import { X } from '@/lib/theme';
import { ItemCard } from '@/components/ItemCard';
import {
  EmptyView,
  ErrorView,
  LoadingView,
  OfflineBanner,
  StaleFeedBanner,
} from '@/components/StateBanner';

type FilterCat = 'all' | Category;

export default function AllScreen() {
  const { feed, loading, refreshing, offline, error, refresh } = useFeed();
  const [query, setQuery] = useState('');
  const [selectedCat, setSelectedCat] = useState<FilterCat>('all');
  const [selectedSource, setSelectedSource] = useState<string>('all');
  const [showSources, setShowSources] = useState(false);

  const sources = useMemo(() => {
    const unique = new Set((feed?.items ?? []).map((i) => i.source));
    return ['all', ...Array.from(unique).sort()];
  }, [feed]);

  const filtered = useMemo(() => {
    const items = feed?.items ?? [];
    const q = query.trim().toLowerCase();
    return items.filter((item) => {
      if (selectedCat !== 'all' && item.category !== selectedCat) return false;
      if (selectedSource !== 'all' && item.source !== selectedSource) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.source.toLowerCase().includes(q) ||
        (item.summary ?? '').toLowerCase().includes(q) ||
        (item.snippet ?? '').toLowerCase().includes(q)
      );
    });
  }, [feed, query, selectedCat, selectedSource]);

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
      <View style={styles.searchRow}>
        <View style={styles.searchBox}>
          <Ionicons name="search-outline" size={16} color={X.textMuted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search AI Hub"
            placeholderTextColor={X.textMuted}
            style={styles.search}
            clearButtonMode="while-editing"
            autoCapitalize="none"
            autoCorrect={false}
          />
        </View>
        <Pressable
          onPress={() => setShowSources((v) => !v)}
          style={[
            styles.filterBtn,
            (showSources || selectedSource !== 'all') && styles.filterBtnActive,
          ]}
          accessibilityLabel="Filter by source"
        >
          <Ionicons
            name="funnel-outline"
            size={16}
            color={showSources || selectedSource !== 'all' ? '#FFFFFF' : X.text}
          />
        </Pressable>
      </View>

      {showSources ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.sourceChips}
        >
          {sources.map((src) => {
            const active = selectedSource === src;
            return (
              <Pressable
                key={src}
                onPress={() => setSelectedSource(src)}
                style={[styles.sourceChip, active && styles.sourceChipActive]}
              >
                <Text
                  style={[
                    styles.sourceChipText,
                    active && styles.sourceChipTextActive,
                  ]}
                  numberOfLines={1}
                >
                  {src === 'all' ? 'All sources' : src}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}

      <View style={styles.tabBar}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.tabs}
        >
          {(['all', ...ALLOWED_CATEGORIES] as FilterCat[]).map((cat) => {
            const active = selectedCat === cat;
            return (
              <Pressable
                key={cat}
                onPress={() => setSelectedCat(cat)}
                style={styles.tab}
              >
                <Text style={[styles.tabText, active && styles.tabTextActive]}>
                  {cat}
                </Text>
                {active ? <View style={styles.tabLine} /> : null}
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      <FlashList
        data={filtered}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => <ItemCard item={item} />}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={refresh}
            tintColor={X.blue}
          />
        }
        ListEmptyComponent={
          <EmptyView
            title="No results"
            subtitle="Try another keyword, source, or category."
          />
        }
        contentContainerStyle={styles.listContent}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: X.bg },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 6,
    backgroundColor: X.bg,
  },
  searchBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: X.input,
    borderRadius: 999,
    paddingHorizontal: 14,
  },
  search: {
    flex: 1,
    color: X.text,
    paddingVertical: 10,
    fontSize: 15,
  },
  filterBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: X.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: X.border,
  },
  filterBtnActive: {
    backgroundColor: X.blue,
    borderColor: X.blue,
  },
  sourceChips: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    gap: 8,
  },
  sourceChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: X.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: X.border,
  },
  sourceChipActive: {
    backgroundColor: X.blue,
    borderColor: X.blue,
  },
  sourceChipText: {
    color: X.textMuted,
    fontSize: 12,
    fontWeight: '600',
  },
  sourceChipTextActive: {
    color: '#FFFFFF',
  },
  tabBar: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: X.border,
  },
  tabs: {
    paddingHorizontal: 10,
    gap: 18,
  },
  tab: {
    paddingVertical: 11,
    position: 'relative',
  },
  tabText: {
    color: X.textMuted,
    fontSize: 14,
    fontWeight: '600',
    textTransform: 'capitalize',
  },
  tabTextActive: {
    color: X.text,
    fontWeight: '700',
  },
  tabLine: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 3,
    borderRadius: 2,
    backgroundColor: X.blue,
  },
  listContent: { paddingBottom: 24 },
});
