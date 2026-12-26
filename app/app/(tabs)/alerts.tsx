import React, { useMemo } from 'react';
import { RefreshControl, StyleSheet, View } from 'react-native';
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
      <FlashList
        data={alerts}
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
            title="No active alerts"
            subtitle="Model deprecations, shutdowns, and pricing changes appear here."
          />
        }
        contentContainerStyle={styles.listContent}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#030712' },
  listContent: { paddingTop: 8, paddingBottom: 24 },
});
