import React, { useMemo, useState } from 'react';
import { Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import * as Haptics from 'expo-haptics';
import { useFeed } from '@/lib/FeedContext';
import { FeedItem, formatRelativeTime } from '@/lib/schema';
import { X } from '@/lib/theme';
import { ItemCard } from '@/components/ItemCard';
import {
  EmptyView,
  ErrorView,
  LoadingView,
  OfflineBanner,
  StaleFeedBanner,
} from '@/components/StateBanner';

function pickDiverseBrief(items: FeedItem[], hideRead: boolean, readIds: Set<string>): FeedItem[] {
  const cutoffMs = Date.now() - 72 * 3600 * 1000;
  const qualified = items.filter((item) => {
    if (hideRead && readIds.has(item.id)) return false;
    if (item.ai_score !== null && item.ai_score < 5) return false;
    const ts = Date.parse(item.published_at);
    if (!Number.isNaN(ts) && ts < cutoffMs) return false;
    return true;
  });

  const picked: FeedItem[] = [];
  const counts: Record<string, number> = {};
  let arxivCount = 0;
  let trendingCount = 0;

  for (const item of qualified) {
    if (picked.length >= 10) break;
    const isArxiv =
      item.source.toLowerCase().includes('arxiv') ||
      item.url.toLowerCase().includes('arxiv.org');
    const isTrending = item.source.toLowerCase().includes('trending models');
    if (isArxiv && arxivCount >= 2) continue;
    if (isTrending && trendingCount >= 1) continue;

    const c = counts[item.source] ?? 0;
    if (c < 2) {
      picked.push(item);
      counts[item.source] = c + 1;
      if (isArxiv) arxivCount += 1;
      if (isTrending) trendingCount += 1;
    }
  }
  return picked;
}

export default function BriefScreen() {
  const { feed, loading, refreshing, offline, error, readIds, refresh } = useFeed();
  const [hideRead, setHideRead] = useState(false);

  const topItems = useMemo(
    () => pickDiverseBrief(feed?.items ?? [], hideRead, readIds),
    [feed, hideRead, readIds],
  );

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
      <View style={styles.topStrip}>
        <View style={styles.activeTab}>
          <Text style={styles.activeTabText}>Daily Brief · {topItems.length}</Text>
          <View style={styles.tabIndicator} />
        </View>
        <View style={styles.rightStrip}>
          <Pressable
            onPress={() => {
              void Haptics.selectionAsync();
              setHideRead((v) => !v);
            }}
            style={[styles.togglePill, hideRead && styles.togglePillActive]}
          >
            <Text style={[styles.toggleText, hideRead && styles.toggleTextActive]}>
              {hideRead ? 'Unread only' : 'Hide read'}
            </Text>
          </Pressable>
          <Text style={styles.updated}>{lastUpdated ?? ''}</Text>
        </View>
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
            title={hideRead ? 'All caught up' : 'No briefing items yet'}
            subtitle={
              hideRead
                ? 'Toggle "Unread only" off to see stories you already read.'
                : 'Pull down to refresh once feed.json is published.'
            }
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
  rightStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  togglePill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: X.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: X.border,
  },
  togglePillActive: {
    backgroundColor: X.blue,
    borderColor: X.blue,
  },
  toggleText: {
    color: X.textMuted,
    fontSize: 11,
    fontWeight: '700',
  },
  toggleTextActive: {
    color: '#FFFFFF',
  },
  updated: {
    color: X.textMuted,
    fontSize: 12,
  },
  listContent: { paddingBottom: 24 },
});
