import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFeed } from '@/lib/FeedContext';
import { formatRelativeTime } from '@/lib/schema';
import { DS } from '@/lib/theme';
import { EmptyView, LoadingView } from '@/components/StateBanner';

export default function HealthScreen() {
  const { feed, loading, offline, error } = useFeed();

  if (loading && !feed) return <LoadingView />;
  if (!feed) {
    return (
      <EmptyView
        title="No health data."
        subtitle={error ?? 'Feed has not been loaded yet.'}
      />
    );
  }

  const okCount = feed.health.filter(
    (h) => (h.status ?? (h.ok ? 'OK' : 'FAIL')) === 'OK',
  ).length;
  const staleCount = feed.health.filter((h) => h.status === 'STALE').length;
  const failCount = feed.health.filter((h) => !h.ok).length;

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.splitSummary}>
        <View style={styles.sumLeft}>
          <Text style={styles.sumNumber}>{okCount}</Text>
          <Text style={styles.sumLabel}>OK / {feed.health.length}</Text>
        </View>
        <View style={styles.sumRight}>
          <Text style={styles.sumMeta}>{staleCount} STALE</Text>
          <Text style={styles.sumMeta}>{failCount} FAIL</Text>
          <Text style={styles.sumSub}>
            {feed.items.length} items · {formatRelativeTime(feed.generated_at)}
          </Text>
        </View>
      </View>

      {offline ? (
        <View style={styles.offlineBand}>
          <Text style={styles.offlineText}>
            CACHED FEED / {error ?? 'offline'}
          </Text>
        </View>
      ) : null}

      {feed.health.map((entry) => {
        const label = entry.status ?? (entry.ok ? 'OK' : 'FAIL');
        const accent =
          label === 'OK' ? DS.ink : label === 'STALE' ? DS.lilac : DS.fuchsia;
        const metaParts: string[] = [];
        if (typeof entry.item_count === 'number') {
          metaParts.push(`${entry.item_count} items`);
        }
        if (entry.newest_at) {
          metaParts.push(`newest ${formatRelativeTime(entry.newest_at)}`);
        }
        return (
          <View key={entry.source} style={styles.row}>
            <View style={styles.rowTop}>
              <View style={[styles.dot, { backgroundColor: accent }]} />
              <Text style={styles.sourceName}>{entry.source}</Text>
              <Text style={[styles.status, { color: accent }]}>{label}</Text>
            </View>
            {metaParts.length > 0 ? (
              <Text style={styles.metaText}>{metaParts.join(' · ')}</Text>
            ) : null}
            {entry.error ? <Text style={styles.errorText}>{entry.error}</Text> : null}
          </View>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: DS.canvas },
  content: { paddingBottom: 44 },
  splitSummary: {
    flexDirection: 'row',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: DS.chrome,
  },
  sumLeft: {
    flex: 1,
    backgroundColor: DS.lilac,
    paddingHorizontal: 20,
    paddingVertical: 18,
  },
  sumNumber: {
    color: DS.canvas,
    fontSize: 48,
    fontWeight: '400',
    lineHeight: 46,
    letterSpacing: -2,
  },
  sumLabel: {
    color: DS.canvas,
    fontSize: 11,
    fontWeight: '500',
    letterSpacing: 1.0,
    marginTop: 4,
  },
  sumRight: {
    flex: 1,
    backgroundColor: DS.canvas,
    paddingHorizontal: 20,
    paddingVertical: 18,
    justifyContent: 'center',
    gap: 4,
  },
  sumMeta: {
    color: DS.ink,
    fontSize: 13,
    fontWeight: '400',
    letterSpacing: 0.8,
  },
  sumSub: {
    color: DS.mutedChrome,
    fontSize: 11,
    marginTop: 4,
  },
  offlineBand: {
    backgroundColor: DS.violet,
    paddingHorizontal: 20,
    paddingVertical: 8,
  },
  offlineText: { color: DS.ink, fontSize: 11, letterSpacing: 0.7 },
  row: {
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: DS.chrome,
    gap: 4,
  },
  rowTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  dot: { width: 6, height: 6, borderRadius: 3 },
  sourceName: {
    color: DS.ink,
    fontSize: 14,
    fontWeight: '400',
    flex: 1,
  },
  status: {
    fontSize: 10,
    fontWeight: '500',
    letterSpacing: 0.9,
  },
  metaText: { color: DS.mutedChrome, fontSize: 11, paddingLeft: 16 },
  errorText: { color: DS.blush, fontSize: 11, paddingLeft: 16 },
});
