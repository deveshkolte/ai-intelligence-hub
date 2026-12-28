import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useFeed } from '@/lib/FeedContext';
import { LearnedTerm } from '@/lib/personalization';
import { formatRelativeTime } from '@/lib/schema';
import { DS } from '@/lib/theme';
import { ItemCard } from '@/components/ItemCard';
import { EmptyView, LoadingView } from '@/components/StateBanner';

type LibraryTab = 'SAVED' | 'GLOSSARY' | 'STATS';

function SegmentSwitcher({
  active,
  savedCount,
  glossaryCount,
  onSelect,
}: {
  active: LibraryTab;
  savedCount: number;
  glossaryCount: number;
  onSelect: (tab: LibraryTab) => void;
}) {
  const tabs: { key: LibraryTab; label: string }[] = [
    { key: 'SAVED', label: `SAVED (${savedCount})` },
    { key: 'GLOSSARY', label: `GLOSSARY (${glossaryCount})` },
    { key: 'STATS', label: 'STATS' },
  ];

  return (
    <View style={styles.segmentRow}>
      {tabs.map((tab) => {
        const selected = active === tab.key;
        return (
          <Pressable
            key={tab.key}
            onPress={() => {
              void Haptics.selectionAsync();
              onSelect(tab.key);
            }}
            style={[styles.segmentBtn, selected && styles.segmentBtnActive]}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
          >
            <Text style={[styles.segmentText, selected && styles.segmentTextActive]}>
              {tab.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function GlossaryRow({
  entry,
  onRemove,
}: {
  entry: LearnedTerm;
  onRemove: () => void;
}) {
  return (
    <View style={styles.glossaryRow}>
      <View style={styles.glossaryHeader}>
        <Text style={styles.glossaryTerm}>{entry.term}</Text>
        <Pressable
          onPress={() => {
            void Haptics.selectionAsync();
            onRemove();
          }}
          hitSlop={10}
          accessibilityLabel={`Remove ${entry.term} from glossary`}
        >
          <Ionicons name="close" size={16} color={DS.mutedChrome} />
        </Pressable>
      </View>
      <Text style={styles.glossaryDef}>{entry.definition}</Text>
      <Text style={styles.glossaryMeta}>
        {entry.source} · {formatRelativeTime(entry.learnedAt)}
      </Text>
    </View>
  );
}

function WeightList({
  title,
  entries,
  accent,
}: {
  title: string;
  entries: [string, number][];
  accent: string;
}) {
  if (entries.length === 0) return null;
  return (
    <View style={styles.statsSection}>
      <Text style={styles.statsSectionLabel}>{title}</Text>
      {entries.map(([name, weight]) => (
        <View key={name} style={styles.weightRow}>
          <Text style={styles.weightName} numberOfLines={1}>
            {name}
          </Text>
          <Text style={[styles.weightVal, { color: accent }]}>
            {weight > 0 ? `+${weight}` : `${weight}`}
          </Text>
        </View>
      ))}
    </View>
  );
}

export default function LibraryScreen() {
  const { feed, loading, bookmarks, prefs, removeLearnedTerm } = useFeed();
  const [tab, setTab] = useState<LibraryTab>('SAVED');

  const savedItems = useMemo(
    () => (feed?.items ?? []).filter((item) => bookmarks.has(item.id)),
    [feed, bookmarks],
  );

  const topSources = useMemo(
    () =>
      Object.entries(prefs.sourceWeights)
        .filter(([, w]) => w > 0)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 6),
    [prefs.sourceWeights],
  );

  const mutedSources = useMemo(
    () =>
      Object.entries(prefs.sourceWeights)
        .filter(([, w]) => w < 0)
        .sort((a, b) => a[1] - b[1])
        .slice(0, 5),
    [prefs.sourceWeights],
  );

  const topCategories = useMemo(
    () =>
      Object.entries(prefs.categoryWeights)
        .filter(([, w]) => w > 0)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5),
    [prefs.categoryWeights],
  );

  if (loading && !feed) return <LoadingView />;

  return (
    <View style={styles.container}>
      <SegmentSwitcher
        active={tab}
        savedCount={savedItems.length}
        glossaryCount={prefs.glossary.length}
        onSelect={setTab}
      />

      {tab === 'SAVED' ? (
        <FlashList
          key="saved-list"
          data={savedItems}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => <ItemCard item={item} />}
          ListEmptyComponent={
            <EmptyView
              title="Nothing saved."
              subtitle="Bookmark any story to keep it here offline."
            />
          }
          contentContainerStyle={styles.listContent}
        />
      ) : tab === 'GLOSSARY' ? (
        <FlashList
          key="glossary-list"
          data={prefs.glossary}
          keyExtractor={(entry) => entry.term.toLowerCase()}
          renderItem={({ item }) => (
            <GlossaryRow
              entry={item}
              onRemove={() => removeLearnedTerm(item.term)}
            />
          )}
          ListEmptyComponent={
            <EmptyView
              title="No terms yet."
              subtitle="Tap Mark Learned on the Daily Concept card or inside any story detail."
            />
          }
          contentContainerStyle={styles.listContent}
        />
      ) : (
        <ScrollView contentContainerStyle={styles.statsContent}>
          <View style={styles.kpiRow}>
            <View style={[styles.kpiTile, { backgroundColor: DS.fuchsia }]}>
              <Text style={styles.kpiNumberDark}>{prefs.streak}</Text>
              <Text style={styles.kpiLabelDark}>DAY STREAK</Text>
            </View>
            <View style={[styles.kpiTile, { backgroundColor: DS.lilac }]}>
              <Text style={styles.kpiNumberDark}>{prefs.totalReadAllTime}</Text>
              <Text style={styles.kpiLabelDark}>READ ALL TIME</Text>
            </View>
          </View>

          <View style={styles.kpiSingle}>
            <Text style={styles.kpiNumberLight}>{prefs.glossary.length}</Text>
            <Text style={styles.kpiLabelLight}>CONCEPTS LEARNED</Text>
          </View>

          <WeightList title="TOP LIKED SOURCES" entries={topSources} accent={DS.lilac} />
          <WeightList title="TOP LIKED TOPICS" entries={topCategories} accent={DS.lilac} />
          <WeightList title="DOWNRANKED SOURCES" entries={mutedSources} accent={DS.fuchsia} />

          {topSources.length === 0 && topCategories.length === 0 && mutedSources.length === 0 ? (
            <View style={styles.statsEmptyNote}>
              <Text style={styles.statsEmptyText}>
                Use thumbs up / thumbs down on any story to train your local Today ranking.
              </Text>
            </View>
          ) : null}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: DS.canvas },
  segmentRow: {
    flexDirection: 'row',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: DS.chrome,
    backgroundColor: DS.canvas,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 14,
    alignItems: 'center',
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  segmentBtnActive: {
    borderBottomColor: DS.fuchsia,
  },
  segmentText: {
    color: DS.mutedChrome,
    fontSize: 10,
    fontWeight: '500',
    letterSpacing: 1.0,
  },
  segmentTextActive: {
    color: DS.ink,
  },
  listContent: { paddingBottom: 32 },
  glossaryRow: {
    paddingHorizontal: 20,
    paddingVertical: 18,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: DS.chrome,
    gap: 8,
  },
  glossaryHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  glossaryTerm: {
    color: DS.ink,
    fontSize: 19,
    fontWeight: '400',
    letterSpacing: -0.3,
    flex: 1,
  },
  glossaryDef: {
    color: '#D4D4D4',
    fontSize: 14,
    lineHeight: 21,
  },
  glossaryMeta: {
    color: DS.mutedChrome,
    fontSize: 11,
  },
  statsContent: {
    paddingBottom: 40,
  },
  kpiRow: {
    flexDirection: 'row',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: DS.canvas,
  },
  kpiTile: {
    flex: 1,
    paddingHorizontal: 20,
    paddingVertical: 24,
    justifyContent: 'space-between',
    minHeight: 124,
  },
  kpiNumberDark: {
    color: DS.canvas,
    fontSize: 48,
    fontWeight: '400',
    letterSpacing: -2,
    lineHeight: 48,
  },
  kpiLabelDark: {
    color: DS.canvas,
    fontSize: 10,
    fontWeight: '600',
    letterSpacing: 1.2,
  },
  kpiSingle: {
    paddingHorizontal: 20,
    paddingVertical: 22,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: DS.chrome,
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
  },
  kpiNumberLight: {
    color: DS.ink,
    fontSize: 42,
    fontWeight: '400',
    letterSpacing: -1.5,
  },
  kpiLabelLight: {
    color: DS.quietChrome,
    fontSize: 11,
    fontWeight: '500',
    letterSpacing: 1.2,
  },
  statsSection: {
    paddingHorizontal: 20,
    paddingVertical: 18,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: DS.chrome,
    gap: 10,
  },
  statsSectionLabel: {
    color: DS.mutedChrome,
    fontSize: 10,
    fontWeight: '500',
    letterSpacing: 1.2,
  },
  weightRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
  },
  weightName: {
    color: DS.ink,
    fontSize: 14,
    flex: 1,
  },
  weightVal: {
    fontSize: 13,
    fontWeight: '600',
  },
  statsEmptyNote: {
    paddingHorizontal: 20,
    paddingVertical: 24,
  },
  statsEmptyText: {
    color: DS.quietChrome,
    fontSize: 14,
    lineHeight: 21,
  },
});
