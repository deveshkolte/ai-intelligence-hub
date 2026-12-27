import React, { useMemo, useState } from 'react';
import { Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import * as Haptics from 'expo-haptics';
import { useFeed } from '@/lib/FeedContext';
import { FeedItem, formatRelativeTime } from '@/lib/schema';
import { DS } from '@/lib/theme';
import { ItemCard } from '@/components/ItemCard';
import {
  EmptyView,
  ErrorView,
  LoadingView,
  OfflineBanner,
  StaleFeedBanner,
} from '@/components/StateBanner';

function buildLatestFeed(
  items: FeedItem[],
  hideRead: boolean,
  readIds: Set<string>,
): FeedItem[] {
  const nowMs = Date.now();
  return items
    .filter((item) => {
      if (hideRead && readIds.has(item.id)) return false;
      if (item.ai_score !== null && item.ai_score < 5) return false;
      if (item.ai_score === null && item.source.toLowerCase().includes('forum')) {
        return false;
      }
      return true;
    })
    .slice()
    .sort((a, b) => {
      const ta = Math.min(Date.parse(a.published_at) || 0, nowMs);
      const tb = Math.min(Date.parse(b.published_at) || 0, nowMs);
      return tb - ta;
    });
}

function SplitPosterHeader({
  count,
  lastUpdated,
  hideRead,
  onToggleHideRead,
}: {
  count: number;
  lastUpdated: string | null;
  hideRead: boolean;
  onToggleHideRead: () => void;
}) {
  return (
    <View>
      {/* Hard-edged 50/50 split poster: fuchsia left, lilac construction graphic right */}
      <View style={styles.splitPoster}>
        <View style={styles.fuchsiaSlab}>
          <Text style={styles.posterKicker}>EDITION</Text>
          <Text style={styles.posterHeadline}>
            {'AI\nHub\nDaily'}
          </Text>
          <Text style={styles.posterMeta}>
            {count} updates{lastUpdated ? ` · ${lastUpdated}` : ''}
          </Text>
        </View>
        <View style={styles.lilacField} accessible={false}>
          <View style={styles.guideH} />
          <View style={styles.guideV} />
          <Text style={styles.sculpturalGlyph}>Ai</Text>
          <View style={[styles.nodeDot, { top: 26, left: 26 }]} />
          <View style={[styles.nodeDot, { top: 26, right: 26 }]} />
          <View style={[styles.nodeDot, { bottom: 26, left: 26 }]} />
          <View style={[styles.nodeDot, { bottom: 26, right: 26 }]} />
        </View>
      </View>

      {/* Quiet black specimen control strip */}
      <View style={styles.controlStrip}>
        <Text style={styles.controlLabel}>LATEST STREAM</Text>
        <Pressable
          onPress={onToggleHideRead}
          style={[styles.modePill, hideRead && styles.modePillActive]}
          accessibilityRole="button"
          accessibilityLabel={hideRead ? 'Showing unread only' : 'Hide read stories'}
        >
          <View style={[styles.pillDot, hideRead && styles.pillDotActive]} />
          <Text style={[styles.pillText, hideRead && styles.pillTextActive]}>
            {hideRead ? 'UNREAD ONLY' : 'HIDE READ'}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

export default function BriefScreen() {
  const { feed, loading, refreshing, offline, error, readIds, refresh } = useFeed();
  const [hideRead, setHideRead] = useState(false);

  const items = useMemo(
    () => buildLatestFeed(feed?.items ?? [], hideRead, readIds),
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

      <FlashList
        data={items}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => <ItemCard item={item} />}
        ListHeaderComponent={
          <SplitPosterHeader
            count={items.length}
            lastUpdated={lastUpdated}
            hideRead={hideRead}
            onToggleHideRead={() => {
              void Haptics.selectionAsync();
              setHideRead((v) => !v);
            }}
          />
        }
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={refresh}
            tintColor={DS.fuchsia}
          />
        }
        ListEmptyComponent={
          <EmptyView
            title={hideRead ? 'All caught up.' : 'No stories yet.'}
            subtitle={
              hideRead
                ? 'Toggle Unread Only off to review read updates.'
                : 'Pull down to fetch the latest feed.'
            }
          />
        }
        contentContainerStyle={styles.listContent}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: DS.canvas },
  splitPoster: {
    flexDirection: 'row',
    height: 184,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: DS.chrome,
  },
  fuchsiaSlab: {
    flex: 1,
    backgroundColor: DS.fuchsia,
    paddingHorizontal: 18,
    paddingVertical: 16,
    justifyContent: 'space-between',
  },
  posterKicker: {
    color: DS.blush,
    fontSize: 10,
    fontWeight: '400',
    letterSpacing: 1.4,
  },
  posterHeadline: {
    color: DS.canvas,
    fontSize: 38,
    fontWeight: '400',
    lineHeight: 36,
    letterSpacing: -1.2,
  },
  posterMeta: {
    color: DS.ink,
    fontSize: 11,
    fontWeight: '400',
  },
  lilacField: {
    flex: 1,
    backgroundColor: DS.lilac,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    overflow: 'hidden',
  },
  guideH: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: StyleSheet.hairlineWidth,
    backgroundColor: DS.fuchsia,
  },
  guideV: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: StyleSheet.hairlineWidth,
    backgroundColor: DS.fuchsia,
  },
  sculpturalGlyph: {
    color: DS.canvas,
    fontSize: 112,
    fontWeight: '400',
    letterSpacing: -6,
    lineHeight: 112,
  },
  nodeDot: {
    position: 'absolute',
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: DS.fuchsia,
  },
  controlStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 14,
    backgroundColor: DS.canvas,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: DS.chrome,
  },
  controlLabel: {
    color: DS.quietChrome,
    fontSize: 11,
    fontWeight: '400',
    letterSpacing: 1.2,
  },
  modePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: DS.line,
    backgroundColor: DS.canvas,
  },
  modePillActive: {
    backgroundColor: DS.ink,
    borderColor: DS.ink,
  },
  pillDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: DS.fuchsia,
  },
  pillDotActive: {
    backgroundColor: DS.canvas,
  },
  pillText: {
    color: DS.ink,
    fontSize: 10,
    fontWeight: '500',
    letterSpacing: 0.8,
  },
  pillTextActive: {
    color: DS.canvas,
  },
  listContent: { paddingBottom: 32 },
});
