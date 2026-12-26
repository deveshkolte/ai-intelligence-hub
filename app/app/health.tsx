import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFeed } from '@/lib/FeedContext';
import { formatRelativeTime } from '@/lib/schema';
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
      <View style={styles.summaryCard}>
        <Text style={styles.summaryTitle}>
          {okCount} / {feed.health.length} sources healthy
        </Text>
        <Text style={styles.summarySub}>
          Schema v{feed.schema} · {feed.items.length} items · updated{' '}
          {formatRelativeTime(feed.generated_at)}
        </Text>
        {offline ? (
          <Text style={styles.warn}>Viewing cached feed ({error ?? 'offline'})</Text>
        ) : null}
      </View>

      {feed.health.map((entry) => (
        <View key={entry.source} style={styles.row}>
          <View style={styles.rowTop}>
            <Text style={styles.sourceName}>{entry.source}</Text>
            <Text style={[styles.status, entry.ok ? styles.ok : styles.fail]}>
              {entry.ok ? 'OK' : 'FAIL'}
            </Text>
          </View>
          {entry.error ? <Text style={styles.errorText}>{entry.error}</Text> : null}
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#030712' },
  content: { padding: 14, gap: 8, paddingBottom: 40 },
  summaryCard: {
    backgroundColor: '#111827',
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#1F2937',
    gap: 4,
    marginBottom: 4,
  },
  summaryTitle: { color: '#F9FAFB', fontSize: 17, fontWeight: '700' },
  summarySub: { color: '#9CA3AF', fontSize: 13 },
  warn: { color: '#FBBF24', fontSize: 12, marginTop: 4 },
  row: {
    backgroundColor: '#111827',
    borderRadius: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: '#1F2937',
    gap: 4,
  },
  rowTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  sourceName: { color: '#F3F4F6', fontSize: 14, fontWeight: '600', flexShrink: 1 },
  status: { fontSize: 12, fontWeight: '700' },
  ok: { color: '#34D399' },
  fail: { color: '#F87171' },
  errorText: { color: '#FCA5A5', fontSize: 12 },
});
