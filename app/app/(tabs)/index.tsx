import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import { useFeed } from '@/lib/FeedContext';
import {
  parseTermCard,
  pickTodayStories,
} from '@/lib/personalization';
import { FeedItem, formatRelativeTime } from '@/lib/schema';
import { DS } from '@/lib/theme';
import { ItemCard } from '@/components/ItemCard';
import { SwipeableCard } from '@/components/SwipeableCard';
import {
  EmptyView,
  ErrorView,
  LoadingView,
  OfflineBanner,
  StaleFeedBanner,
} from '@/components/StateBanner';

const DAILY_GOAL = 7;

function TodayHeader({
  readCount,
  goalCount,
  streak,
  lastUpdated,
  complete,
}: {
  readCount: number;
  goalCount: number;
  streak: number;
  lastUpdated: string | null;
  complete: boolean;
}) {
  const pct = goalCount > 0 ? Math.min(100, Math.round((readCount / goalCount) * 100)) : 0;

  return (
    <View>
      {/* Hard-edged 50/50 split poster: fuchsia left, lilac construction graphic right */}
      <View style={styles.splitPoster}>
        <View style={styles.fuchsiaSlab}>
          <Text style={styles.posterKicker}>DAILY BRIEF</Text>
          <Text style={styles.posterHeadline}>
            {'AI\nHub\nToday'}
          </Text>
          <Text style={styles.posterMeta}>
            {goalCount} curated{lastUpdated ? ` · ${lastUpdated}` : ''}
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

      {/* Progress bar & streak strip */}
      <View style={styles.progressSection}>
        <View style={styles.progressMetaRow}>
          <Text style={styles.progressLabel}>
            {readCount}/{goalCount} DONE
          </Text>
          <Text style={[styles.streakLabel, streak > 0 && { color: DS.lilac }]}>
            {streak}-DAY STREAK
          </Text>
        </View>
        <View style={styles.progressTrack}>
          <View
            style={[
              styles.progressFill,
              { width: `${pct}%`, backgroundColor: complete ? DS.lilac : DS.fuchsia },
            ]}
          />
        </View>
      </View>

      {/* Celebratory complete banner */}
      {complete ? (
        <View style={styles.completeBanner}>
          <View style={styles.completeTextWrap}>
            <Text style={styles.completeTitle}>Daily brief complete.</Text>
            <Text style={styles.completeSub}>
              You finished today&apos;s {goalCount} stories. Stop scrolling — or browse Discover.
            </Text>
          </View>
          <Ionicons name="checkmark-sharp" size={24} color={DS.canvas} />
        </View>
      ) : null}

      <View style={styles.controlStrip}>
        <Text style={styles.controlLabel}>TOP {goalCount} FOR YOU</Text>
        <Text style={styles.controlHint}>SWIPE: SAVE / READ</Text>
      </View>
    </View>
  );
}

function ConceptQuizCard({
  item,
  learned,
  onLearn,
}: {
  item: FeedItem;
  learned: boolean;
  onLearn: () => void;
}) {
  const [revealed, setRevealed] = useState(false);
  const parsed = item.term ? parseTermCard(item.term) : null;
  if (!parsed) return null;

  return (
    <View style={styles.quizSection}>
      <View style={styles.quizTopRow}>
        <Text style={styles.quizKicker}>DAILY CONCEPT</Text>
        <Text style={styles.quizSource} numberOfLines={1}>
          {item.source}
        </Text>
      </View>

      <Pressable
        onPress={() => {
          void Haptics.selectionAsync();
          setRevealed((v) => !v);
        }}
        style={styles.quizCard}
        accessibilityRole="button"
        accessibilityLabel={revealed ? `Hide definition for ${parsed.term}` : `Reveal definition for ${parsed.term}`}
      >
        <Text style={styles.quizTerm}>{parsed.term}</Text>
        {revealed ? (
          <Text style={styles.quizDef}>{parsed.definition}</Text>
        ) : (
          <Text style={styles.quizPrompt}>TAP TO REVEAL DEFINITION</Text>
        )}
      </Pressable>

      <View style={styles.quizActions}>
        <Pressable
          onPress={() => {
            void Haptics.selectionAsync();
            setRevealed((v) => !v);
          }}
          style={styles.quizLinkBtn}
        >
          <Text style={styles.quizLinkText}>
            {revealed ? 'HIDE ANSWER' : 'REVEAL'}
          </Text>
        </Pressable>

        <Pressable
          onPress={() => {
            if (learned) return;
            void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
            onLearn();
          }}
          style={[styles.learnBtn, learned && styles.learnBtnDone]}
          accessibilityRole="button"
          accessibilityLabel={learned ? 'Already learned' : 'Mark term learned'}
        >
          <Ionicons
            name={learned ? 'checkmark' : 'add'}
            size={13}
            color={learned ? DS.canvas : DS.ink}
          />
          <Text style={[styles.learnBtnText, learned && styles.learnBtnTextDone]}>
            {learned ? 'LEARNED' : 'MARK LEARNED'}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

export default function TodayScreen() {
  const router = useRouter();
  const {
    feed,
    loading,
    refreshing,
    offline,
    error,
    readIds,
    bookmarks,
    prefs,
    refresh,
    toggleBookmark,
    toggleRead,
    markTermLearned,
    isTermLearned,
    recordTodayGoalComplete,
  } = useFeed();

  const todayItems = useMemo(
    () => pickTodayStories(feed?.items ?? [], prefs, DAILY_GOAL),
    [feed, prefs],
  );

  const readTodayCount = useMemo(
    () => todayItems.filter((item) => readIds.has(item.id)).length,
    [todayItems, readIds],
  );

  const isComplete = todayItems.length > 0 && readTodayCount >= todayItems.length;

  useEffect(() => {
    if (isComplete) {
      recordTodayGoalComplete();
    }
  }, [isComplete, recordTodayGoalComplete]);

  const quizItem = useMemo(() => {
    const valid = (i: FeedItem) => Boolean(i.term && parseTermCard(i.term));
    const withTermToday = todayItems.find(
      (i) => valid(i) && !isTermLearned(i.term!),
    );
    if (withTermToday) return withTermToday;
    const withTermAnyUnlearned = (feed?.items ?? []).find(
      (i) => valid(i) && !isTermLearned(i.term!),
    );
    if (withTermAnyUnlearned) return withTermAnyUnlearned;
    return todayItems.find(valid) ?? null;
  }, [todayItems, feed, isTermLearned]);

  if (loading && !feed) return <LoadingView />;
  if (!feed && error) return <ErrorView message={error} onRetry={refresh} />;

  const lastUpdated = feed ? formatRelativeTime(feed.generated_at) : null;
  const totalCount = feed?.items.length ?? 0;

  return (
    <View style={styles.container}>
      {offline ? (
        <OfflineBanner lastUpdated={lastUpdated} error={error} />
      ) : (
        <StaleFeedBanner generatedAt={feed?.generated_at ?? null} />
      )}

      <FlashList
        data={todayItems}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => {
          const isSaved = bookmarks.has(item.id);
          const isRead = readIds.has(item.id);
          return (
            <SwipeableCard
              rightLabel={isSaved ? 'UNSAVE' : 'SAVE'}
              rightIcon={isSaved ? 'bookmark-outline' : 'bookmark'}
              leftLabel={isRead ? 'UNREAD' : 'READ'}
              leftIcon={isRead ? 'ellipse-outline' : 'checkmark'}
              onSwipeRight={() => toggleBookmark(item.id)}
              onSwipeLeft={() => toggleRead(item.id)}
            >
              <ItemCard item={item} />
            </SwipeableCard>
          );
        }}
        ListHeaderComponent={
          <TodayHeader
            readCount={readTodayCount}
            goalCount={todayItems.length}
            streak={prefs.streak}
            lastUpdated={lastUpdated}
            complete={isComplete}
          />
        }
        ListFooterComponent={
          <View>
            {quizItem && quizItem.term ? (
              <ConceptQuizCard
                key={quizItem.id}
                item={quizItem}
                learned={isTermLearned(quizItem.term)}
                onLearn={() => markTermLearned(quizItem.term!, quizItem.source)}
              />
            ) : null}

            <Pressable
              onPress={() => router.push('/all')}
              style={styles.discoverCta}
              accessibilityRole="button"
              accessibilityLabel={`Browse all ${totalCount} updates in Discover`}
            >
              <Text style={styles.discoverCtaText}>
                Browse all {totalCount} updates
              </Text>
              <Ionicons name="arrow-forward" size={16} color={DS.ink} />
            </Pressable>
          </View>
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
            title="Nothing curated yet."
            subtitle="Pull down to refresh the feed or browse Discover."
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
    height: 176,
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
    color: DS.canvas,
    fontSize: 10,
    fontWeight: '600',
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
    fontWeight: '500',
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
  progressSection: {
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: DS.chrome,
    gap: 8,
  },
  progressMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  progressLabel: {
    color: DS.ink,
    fontSize: 11,
    fontWeight: '500',
    letterSpacing: 1.1,
  },
  streakLabel: {
    color: DS.quietChrome,
    fontSize: 11,
    fontWeight: '500',
    letterSpacing: 1.1,
  },
  progressTrack: {
    height: 4,
    backgroundColor: DS.chrome,
    width: '100%',
  },
  progressFill: {
    height: 4,
  },
  completeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    backgroundColor: DS.lilac,
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: DS.canvas,
  },
  completeTextWrap: {
    flex: 1,
    gap: 2,
  },
  completeTitle: {
    color: DS.canvas,
    fontSize: 16,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  completeSub: {
    color: DS.canvas,
    fontSize: 13,
    fontWeight: '400',
    lineHeight: 18,
  },
  controlStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 12,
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
  controlHint: {
    color: DS.mutedChrome,
    fontSize: 10,
    fontWeight: '400',
    letterSpacing: 0.9,
  },
  quizSection: {
    paddingHorizontal: 20,
    paddingVertical: 22,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: DS.chrome,
    gap: 12,
  },
  quizTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
  },
  quizKicker: {
    color: DS.fuchsia,
    fontSize: 10,
    fontWeight: '600',
    letterSpacing: 1.4,
  },
  quizSource: {
    color: DS.mutedChrome,
    fontSize: 11,
    flexShrink: 1,
  },
  quizCard: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: DS.line,
    backgroundColor: DS.surface,
    padding: 18,
    gap: 10,
  },
  quizTerm: {
    color: DS.ink,
    fontSize: 22,
    fontWeight: '400',
    letterSpacing: -0.4,
  },
  quizPrompt: {
    color: DS.lilac,
    fontSize: 11,
    fontWeight: '500',
    letterSpacing: 1.0,
  },
  quizDef: {
    color: '#D4D4D4',
    fontSize: 15,
    lineHeight: 22,
  },
  quizActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  quizLinkBtn: {
    paddingVertical: 6,
  },
  quizLinkText: {
    color: DS.quietChrome,
    fontSize: 11,
    fontWeight: '500',
    letterSpacing: 0.9,
  },
  learnBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: DS.fuchsia,
  },
  learnBtnDone: {
    backgroundColor: DS.lilac,
    borderColor: DS.lilac,
  },
  learnBtnText: {
    color: DS.ink,
    fontSize: 11,
    fontWeight: '500',
    letterSpacing: 0.9,
  },
  learnBtnTextDone: {
    color: DS.canvas,
  },
  discoverCta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: 20,
    marginTop: 22,
    paddingHorizontal: 18,
    paddingVertical: 15,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: DS.line,
  },
  discoverCtaText: {
    color: DS.ink,
    fontSize: 13,
    fontWeight: '400',
    letterSpacing: 0.4,
  },
  listContent: { paddingBottom: 36 },
});
