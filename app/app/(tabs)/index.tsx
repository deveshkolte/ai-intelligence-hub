import React, { useMemo } from 'react';
import { RefreshControl, StyleSheet, Text, View } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { useFeed } from '@/lib/FeedContext';
import { formatRelativeTime } from '@/lib/schema';
import { ItemCard } from '@/components/ItemCard';
import {
  EmptyView,
  ErrorView,
  LoadingView,
  OfflineBanner,
} from '@/components/StateBanner';

export default function BriefScreen() {
  const { feed, loading, refreshing, offline, error, refresh } = useFeed();

  const topItems = useMemo(() => (feed?.items ?? []).slice(0, 10), [feed]);

  if (loading && !feed) return <LoadingView />;
  if (!feed && error) return <ErrorView message={error} onRetry={refresh} />;

  const lastUpdated = feed ? formatRelativeTime(feed.generated_at) : null;

  return (
    <View style={styles.container}>
      {offline ? <OfflineBanner lastUpdated={lastUpdated} error={error} /> : null}
      <View style={styles.headerMeta}>
        <Text style={styles.metaText}>
          Top 10 · {lastUpdated ? `updated ${lastUpdated}` : 'never'}
        </Text>
      </View>
      <FlashList
        data={topItems}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => <ItemCard item={item} />}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={refresh}
            tintColor="#60A5FA"
          />
        }
        ListEmptyComponent={
          <EmptyView
            title="No briefing items yet"
            subtitle="Pull down to refresh once feed.json is published."
          />
        }
        contentContainerStyle={styles.listContent}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#030712' },
  headerMeta: { paddingHorizontal: 14, paddingTop: 10, paddingBottom: 4 },
  metaText: { color: '#9CA3AF', fontSize: 12 },
  listContent: { paddingBottom: 24 },
});
