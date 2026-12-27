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
import { DS } from '@/lib/theme';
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
            color={DS.ink}
          />
        </Pressable>
      </View>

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
                onPress={() => setSelectedSource(src)}
                style={[styles.sourceItem, active && styles.sourceItemActive]}
              >
                <Text
                  style={[
                    styles.sourceText,
                    active && styles.sourceTextActive,
                  ]}
                  numberOfLines={1}
                >
                  {src === 'all' ? 'ALL SOURCES' : src}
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
                  {cat.toUpperCase()}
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
            tintColor={DS.fuchsia}
          />
        }
        ListEmptyComponent={
          <EmptyView
            title="No matches."
            subtitle="Clear your search or choose another category."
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
  tabBar: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: DS.chrome,
  },
  tabs: {
    paddingHorizontal: 20,
    gap: 20,
  },
  tab: {
    paddingVertical: 12,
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
  listContent: { paddingBottom: 32 },
});
