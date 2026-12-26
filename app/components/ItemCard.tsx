import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { FeedItem, formatRelativeTime } from '@/lib/schema';
import { useFeed } from '@/lib/FeedContext';

const CATEGORY_COLORS: Record<string, string> = {
  models: '#2563EB',
  research: '#7C3AED',
  agents: '#059669',
  tools: '#0891B2',
  'open-source': '#D97706',
  business: '#475569',
  people: '#DB2777',
  alerts: '#DC2626',
};

export function ItemCard({ item }: { item: FeedItem }) {
  const router = useRouter();
  const { bookmarks, readIds, toggleBookmark, markRead } = useFeed();
  const isBookmarked = bookmarks.has(item.id);
  const isRead = readIds.has(item.id);
  const badgeColor = CATEGORY_COLORS[item.category] ?? '#475569';

  const handleOpen = () => {
    markRead(item.id);
    router.push({ pathname: '/detail', params: { id: item.id } });
  };

  return (
    <Pressable
      onPress={handleOpen}
      style={({ pressed }) => [
        styles.card,
        isRead && styles.cardRead,
        pressed && styles.cardPressed,
      ]}
      accessibilityRole="button"
      accessibilityLabel={item.title}
    >
      <View style={styles.topRow}>
        <View style={[styles.badge, { backgroundColor: badgeColor }]}>
          <Text style={styles.badgeText}>{item.category}</Text>
        </View>
        <View style={styles.metaRight}>
          {item.ai_score !== null && (
            <Text style={styles.aiScore}>AI {item.ai_score.toFixed(1)}</Text>
          )}
          <Pressable
            onPress={(e) => {
              e.stopPropagation();
              toggleBookmark(item.id);
            }}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={isBookmarked ? 'Remove bookmark' : 'Save bookmark'}
          >
            <Text style={[styles.bookmark, isBookmarked && styles.bookmarkActive]}>
              {isBookmarked ? '★' : '☆'}
            </Text>
          </Pressable>
        </View>
      </View>

      <Text style={[styles.title, isRead && styles.titleRead]} numberOfLines={3}>
        {item.title}
      </Text>

      {item.summary ? (
        <Text style={styles.summary} numberOfLines={2}>
          {item.summary}
        </Text>
      ) : null}

      <View style={styles.footerRow}>
        <Text style={styles.meta} numberOfLines={1}>
          {item.source}
        </Text>
        <Text style={styles.meta}>
          {formatRelativeTime(item.published_at)} · p{item.score}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#111827',
    borderRadius: 12,
    padding: 14,
    marginHorizontal: 14,
    marginVertical: 6,
    borderWidth: 1,
    borderColor: '#1F2937',
  },
  cardRead: {
    opacity: 0.65,
  },
  cardPressed: {
    opacity: 0.85,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  metaRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  aiScore: {
    color: '#34D399',
    fontSize: 12,
    fontWeight: '700',
  },
  bookmark: {
    color: '#6B7280',
    fontSize: 20,
    lineHeight: 22,
  },
  bookmarkActive: {
    color: '#FBBF24',
  },
  title: {
    color: '#F9FAFB',
    fontSize: 16,
    fontWeight: '600',
    lineHeight: 22,
    marginBottom: 6,
  },
  titleRead: {
    color: '#9CA3AF',
  },
  summary: {
    color: '#D1D5DB',
    fontSize: 13,
    lineHeight: 19,
    marginBottom: 8,
  },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  meta: {
    color: '#9CA3AF',
    fontSize: 12,
    flexShrink: 1,
  },
});
