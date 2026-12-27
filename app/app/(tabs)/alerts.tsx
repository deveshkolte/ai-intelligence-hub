import React, { useMemo } from 'react';
import { RefreshControl, StyleSheet, Text, View } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { useFeed } from '@/lib/FeedContext';
import { formatRelativeTime } from '@/lib/schema';
import { DS } from '@/lib/theme';
import { ItemCard } from '@/components/ItemCard';
import {
  EmptyView,
  ErrorView,
  LoadingView,
  OfflineBanner,
} from '@/components/StateBanner';

export default function AlertsScreen() {
  const { feed, loading, refreshing, offline, error, refresh } = useFeed();

  const alerts = useMemo(
    () => (feed?.items ?? []).filter((item) => item.category === 'alerts'),
    [feed],
  );

  if (loading && !feed) return <LoadingView />;
  if (!feed && error) return <ErrorView message={error} onRetry={refresh} />;

  const lastUpdated = feed ? formatRelativeTime(feed.generated_at) : null;

  return (
    <View style={styles.container}>
      {offline ? <OfflineBanner lastUpdated={lastUpdated} error={error} /> : null}
      <View style={styles.posterBand}>
        <Text style={styles.bandLabel}>OFFICIAL STATUS & DEPRECATIONS</Text>
        <Text style={styles.bandCount}>{alerts.length} active</Text>
      </View>
      <FlashList
        data={alerts}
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
            title="All clear."
            subtitle="Official deprecations, shutdowns, and API outages land here."
          />
        }
        contentContainerStyle={styles.listContent}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: DS.canvas },
  posterBand: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: DS.fuchsia,
    paddingHorizontal: 20,
    paddingVertical: 14,
  },
  bandLabel: {
    color: DS.ink,
    fontSize: 10,
    fontWeight: '500',
    letterSpacing: 1.1,
  },
  bandCount: {
    color: DS.canvas,
    fontSize: 13,
    fontWeight: '500',
  },
  listContent: { paddingBottom: 32 },
});
