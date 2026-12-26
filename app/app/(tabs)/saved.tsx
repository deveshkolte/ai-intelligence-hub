import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { useFeed } from '@/lib/FeedContext';
import { X } from '@/lib/theme';
import { ItemCard } from '@/components/ItemCard';
import { EmptyView, LoadingView } from '@/components/StateBanner';

export default function SavedScreen() {
  const { feed, loading, bookmarks } = useFeed();

  const savedItems = useMemo(
    () => (feed?.items ?? []).filter((item) => bookmarks.has(item.id)),
    [feed, bookmarks],
  );

  if (loading && !feed) return <LoadingView />;

  return (
    <View style={styles.container}>
      <FlashList
        data={savedItems}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => <ItemCard item={item} />}
        ListEmptyComponent={
          <EmptyView
            title="Save posts for later"
            subtitle="Bookmark stories to easily find them again in the future."
          />
        }
        contentContainerStyle={styles.listContent}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: X.bg },
  listContent: { paddingBottom: 24 },
});
