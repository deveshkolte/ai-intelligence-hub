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
} from '@/components/StateBanner';

type FilterCat = 'all' | Category;

export default function AllScreen() {
  const { feed, loading, refreshing, offline, error, refresh } = useFeed();
  const [query, setQuery] = useState('');
  const [selectedCat, setSelectedCat] = useState<FilterCat>('all');

  const filtered = useMemo(() => {
    const items = feed?.items ?? [];
    const q = query.trim().toLowerCase();
    return items.filter((item) => {
      if (selectedCat !== 'all' && item.category !== selectedCat) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.source.toLowerCase().includes(q) ||
        (item.summary ?? '').toLowerCase().includes(q)
      );
    });
  }, [feed, query, selectedCat]);

  if (loading && !feed) return <LoadingView />;
  if (!feed && error) return <ErrorView message={error} onRetry={refresh} />;

  const lastUpdated = feed ? formatRelativeTime(feed.generated_at) : null;

  return (
    <View style={styles.container}>
      {offline ? <OfflineBanner lastUpdated={lastUpdated} error={error} /> : null}
      <View style={styles.searchWrap}>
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
            subtitle="Try another keyword or switch category."
          />
        }
        contentContainerStyle={styles.listContent}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: X.bg },
  searchWrap: {
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 6,
    backgroundColor: X.bg,
  },
  search: {
    backgroundColor: X.input,
    color: X.text,
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 10,
    fontSize: 15,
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
