import React, { useMemo } from 'react';
import { RefreshControl, StyleSheet, Text, View } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { useFeed } from '@/lib/FeedContext';
import { formatRelativeTime } from '@/lib/schema';
import { X } from '@/lib/theme';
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
      <View style={styles.topStrip}>
        <View style={styles.activeTab}>
          <Text style={styles.activeTabText}>Daily Brief · Top 10</Text>
          <View style={styles.tabIndicator} />
        </View>
        <Text style={styles.updated}>
          {lastUpdated ? `Updated ${lastUpdated}` : 'never'}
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
            tintColor={X.blue}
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
  container: { flex: 1, backgroundColor: X.bg },
  topStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: X.border,
    backgroundColor: X.bg,
  },
  activeTab: {
    paddingTop: 11,
    paddingBottom: 10,
    position: 'relative',
  },
  activeTabText: {
    color: X.text,
    fontSize: 14,
    fontWeight: '700',
  },
  tabIndicator: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 3,
    borderRadius: 2,
    backgroundColor: X.blue,
  },
  updated: {
    color: X.textMuted,
    fontSize: 12,
  },
  listContent: { paddingBottom: 24 },
});
