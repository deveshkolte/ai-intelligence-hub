import React, { useMemo, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import Constants from 'expo-constants';
import { useFeed } from '@/lib/FeedContext';
import { setDailyMorningReminder } from '@/lib/notifications';
import { LearnedTerm, pickWeeklyDigest } from '@/lib/personalization';
import { checkAndFetchOtaUpdate, reloadForOtaUpdate } from '@/lib/updater';
import { formatRelativeTime } from '@/lib/schema';
import { DS } from '@/lib/theme';
import { ItemCard } from '@/components/ItemCard';
import { EmptyView, LoadingView } from '@/components/StateBanner';

type LibraryTab = 'SAVED' | 'DIGEST' | 'GLOSSARY' | 'STATS';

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
    { key: 'DIGEST', label: 'DIGEST' },
    { key: 'GLOSSARY', label: `TERMS (${glossaryCount})` },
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
  const {
    feed,
    loading,
    bookmarks,
    prefs,
    removeLearnedTerm,
    setMorningReminderEnabled,
  } = useFeed();
  const [tab, setTab] = useState<LibraryTab>('SAVED');
  const [reminderBusy, setReminderBusy] = useState(false);
  const [updateBusy, setUpdateBusy] = useState(false);

  const savedItems = useMemo(
    () => (feed?.items ?? []).filter((item) => bookmarks.has(item.id)),
    [feed, bookmarks],
  );

  const digestItems = useMemo(
    () => pickWeeklyDigest(feed?.items ?? [], prefs, 5),
    [feed, prefs],
  );

  const recentTerms = useMemo(() => {
    const cutoff = Date.now() - 7 * 24 * 3600000;
    return prefs.glossary.filter((t) => {
      const ts = Date.parse(t.learnedAt);
      return !Number.isNaN(ts) && ts >= cutoff;
    });
  }, [prefs.glossary]);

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

  const handleShareDigest = async () => {
    void Haptics.selectionAsync();
    const lines = [
      '# AI Hub — Weekly Digest',
      '',
      '## Top 5 Stories',
      ...digestItems.map(
        (it, idx) =>
          `${idx + 1}. **${it.title}** (${it.source})\n   ${it.url}`,
      ),
      ...(recentTerms.length > 0
        ? [
            '',
            '## Concepts Learned',
            ...recentTerms.map((t) => `- **${t.term}**: ${t.definition}`),
          ]
        : []),
    ];
    try {
      await Share.share({ message: lines.join('\n') });
    } catch {
      // Dismissed.
    }
  };

  const handleToggleReminder = async () => {
    if (reminderBusy) return;
    setReminderBusy(true);
    void Haptics.selectionAsync();
    const target = !prefs.morningReminder;
    const res = await setDailyMorningReminder(target, 7, 0);
    if (res.ok) {
      setMorningReminderEnabled(target);
    } else {
      Alert.alert('Daily Reminder', res.message);
    }
    setReminderBusy(false);
  };

  const handleCheckUpdate = async () => {
    if (updateBusy) return;
    setUpdateBusy(true);
    void Haptics.selectionAsync();
    const res = await checkAndFetchOtaUpdate();
    setUpdateBusy(false);
    if (res.status === 'updated') {
      Alert.alert('Update ready', res.message, [
        { text: 'Later', style: 'cancel' },
        { text: 'Restart now', onPress: () => void reloadForOtaUpdate() },
      ]);
    } else {
      Alert.alert('App Update', res.message);
    }
  };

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
              subtitle="Swipe right on Today or tap Save on any story to keep it offline."
            />
          }
          contentContainerStyle={styles.listContent}
        />
      ) : tab === 'DIGEST' ? (
        <FlashList
          key="digest-list"
          data={digestItems}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => <ItemCard item={item} />}
          ListHeaderComponent={
            <View style={styles.digestHeader}>
              <View style={styles.digestTextWrap}>
                <Text style={styles.digestKicker}>LAST 7 DAYS</Text>
                <Text style={styles.digestTitle}>Top 5 Weekly Digest</Text>
                <Text style={styles.digestSub}>
                  {digestItems.length} stories · {recentTerms.length} concepts learned
                </Text>
              </View>
              <Pressable
                onPress={handleShareDigest}
                style={styles.shareDigestBtn}
                accessibilityRole="button"
                accessibilityLabel="Share weekly digest as markdown"
              >
                <Ionicons name="share-outline" size={16} color={DS.canvas} />
                <Text style={styles.shareDigestText}>SHARE</Text>
              </Pressable>
            </View>
          }
          ListEmptyComponent={
            <EmptyView
              title="No weekly digest yet."
              subtitle="Check back once stories accumulate over the last 7 days."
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

          <View style={styles.reminderRow}>
            <View style={styles.reminderCopy}>
              <Text style={styles.reminderTitle}>07:00 Morning Reminder</Text>
              <Text style={styles.reminderSub}>
                Local Android notification (works offline, APK recommended).
              </Text>
            </View>
            <Pressable
              onPress={handleToggleReminder}
              disabled={reminderBusy}
              style={[
                styles.reminderBtn,
                prefs.morningReminder && styles.reminderBtnActive,
              ]}
              accessibilityRole="switch"
              accessibilityState={{ checked: prefs.morningReminder }}
            >
              <Text
                style={[
                  styles.reminderBtnText,
                  prefs.morningReminder && styles.reminderBtnTextActive,
                ]}
              >
                {prefs.morningReminder ? 'ON' : 'OFF'}
              </Text>
            </Pressable>
          </View>

          <View style={styles.reminderRow}>
            <View style={styles.reminderCopy}>
              <Text style={styles.reminderTitle}>App Updates (OTA)</Text>
              <Text style={styles.reminderSub}>
                v{Constants.expoConfig?.version ?? '0.1.0'} · Pull JS/UI updates without reinstalling APK.
              </Text>
            </View>
            <Pressable
              onPress={handleCheckUpdate}
              disabled={updateBusy}
              style={styles.reminderBtn}
              accessibilityRole="button"
              accessibilityLabel="Check for app update"
            >
              <Text style={styles.reminderBtnText}>
                {updateBusy ? '...' : 'CHECK'}
              </Text>
            </Pressable>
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
    letterSpacing: 0.8,
  },
  segmentTextActive: {
    color: DS.ink,
  },
  listContent: { paddingBottom: 32 },
  digestHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 20,
    paddingVertical: 20,
    backgroundColor: DS.lilac,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: DS.canvas,
  },
  digestTextWrap: {
    flex: 1,
    gap: 3,
  },
  digestKicker: {
    color: DS.canvas,
    fontSize: 10,
    fontWeight: '600',
    letterSpacing: 1.3,
  },
  digestTitle: {
    color: DS.canvas,
    fontSize: 22,
    fontWeight: '400',
    letterSpacing: -0.5,
  },
  digestSub: {
    color: DS.canvas,
    fontSize: 12,
  },
  shareDigestBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderColor: DS.canvas,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  shareDigestText: {
    color: DS.canvas,
    fontSize: 10,
    fontWeight: '600',
    letterSpacing: 0.9,
  },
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
  reminderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 14,
    paddingHorizontal: 20,
    paddingVertical: 18,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: DS.chrome,
  },
  reminderCopy: {
    flex: 1,
    gap: 3,
  },
  reminderTitle: {
    color: DS.ink,
    fontSize: 15,
    fontWeight: '500',
  },
  reminderSub: {
    color: DS.quietChrome,
    fontSize: 12,
    lineHeight: 17,
  },
  reminderBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: DS.line,
  },
  reminderBtnActive: {
    backgroundColor: DS.fuchsia,
    borderColor: DS.fuchsia,
  },
  reminderBtnText: {
    color: DS.ink,
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 1.0,
  },
  reminderBtnTextActive: {
    color: DS.ink,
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
