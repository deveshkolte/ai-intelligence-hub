import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFeed } from '@/lib/FeedContext';
import { formatRelativeTime } from '@/lib/schema';
import { X } from '@/lib/theme';
import { EmptyView, LoadingView } from '@/components/StateBanner';

export default function HealthScreen() {
  const { feed, loading, offline, error } = useFeed();

  if (loading && !feed) return <LoadingView />;
  if (!feed) {
    return (
      <EmptyView
        title="No health data"
        subtitle={error ?? 'Feed has not been loaded yet.'}
      />
    );
  }

  const okCount = feed.health.filter((h) => h.ok).length;

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.summary}>
        <Text style={styles.summaryTitle}>
          {okCount} / {feed.health.length} sources online
        </Text>
        <Text style={styles.summarySub}>
          Schema v{feed.schema} · {feed.items.length} items · updated{' '}
          {formatRelativeTime(feed.generated_at)}
        </Text>
        {offline ? (
          <Text style={styles.warn}>Viewing cached feed ({error ?? 'offline'})</Text>
        ) : null}
      </View>

      {feed.health.map((entry) => {
        const label = entry.status ?? (entry.ok ? 'OK' : 'FAIL');
        const badgeColor =
          label === 'OK' ? X.green : label === 'STALE' ? X.amber : X.red;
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
              <View style={[styles.dot, { backgroundColor: badgeColor }]} />
              <Text style={styles.sourceName}>{entry.source}</Text>
              <Text style={[styles.status, { color: badgeColor }]}>{label}</Text>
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
  container: { flex: 1, backgroundColor: X.bg },
  content: { paddingBottom: 40 },
  summary: {
    padding: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: X.border,
    gap: 4,
  },
  summaryTitle: { color: X.text, fontSize: 19, fontWeight: '800' },
  summarySub: { color: X.textMuted, fontSize: 13 },
  warn: { color: X.amber, fontSize: 12, marginTop: 4 },
  row: {
    paddingHorizontal: 16,
    paddingVertical: 13,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: X.border,
    gap: 4,
  },
  rowTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  dot: { width: 8, height: 8, borderRadius: 4 },
  sourceName: { color: X.text, fontSize: 15, fontWeight: '600', flex: 1 },
  status: { fontSize: 12, fontWeight: '800' },
  metaText: { color: X.textMuted, fontSize: 12, paddingLeft: 18 },
  errorText: { color: '#FCA5A5', fontSize: 12, paddingLeft: 18 },
});
