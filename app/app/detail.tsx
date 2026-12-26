import React from 'react';
import {
  Alert,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useFeed } from '@/lib/FeedContext';
import { formatRelativeTime, isSafeHttpUrl } from '@/lib/schema';
import { EmptyView } from '@/components/StateBanner';

async function openSafeUrl(url: string) {
  if (!isSafeHttpUrl(url)) {
    Alert.alert('Blocked link', 'Only http:// and https:// links are allowed.');
    return;
  }
  const supported = await Linking.canOpenURL(url);
  if (supported) {
    await Linking.openURL(url);
  } else {
    Alert.alert('Cannot open link', url);
  }
}

export default function DetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { getItemById, bookmarks, readIds, toggleBookmark, toggleRead } = useFeed();
  const item = typeof id === 'string' ? getItemById(id) : undefined;

  if (!item) {
    return (
      <EmptyView
        title="Story not found"
        subtitle="It may have rotated out of the 30-day cache."
      />
    );
  }

  const isBookmarked = bookmarks.has(item.id);
  const isRead = readIds.has(item.id);

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.category}>{item.category.toUpperCase()}</Text>
      <Text style={styles.title}>{item.title}</Text>
      <Text style={styles.meta}>
        {item.source} · {formatRelativeTime(item.published_at)} · prefilter {item.score}
        {item.ai_score !== null ? ` · AI ${item.ai_score.toFixed(1)}/10` : ''}
      </Text>

      <View style={styles.actions}>
        <Pressable
          onPress={() => openSafeUrl(item.url)}
          style={[styles.btn, styles.btnPrimary]}
        >
          <Text style={styles.btnText}>Open Article ↗</Text>
        </Pressable>
        <Pressable
          onPress={() => toggleBookmark(item.id)}
          style={styles.btn}
        >
          <Text style={styles.btnText}>{isBookmarked ? '★ Saved' : '☆ Save'}</Text>
        </Pressable>
        <Pressable
          onPress={() => toggleRead(item.id)}
          style={styles.btn}
        >
          <Text style={styles.btnText}>{isRead ? 'Mark Unread' : 'Mark Read'}</Text>
        </Pressable>
      </View>

      {item.summary ? (
        <View style={styles.card}>
          <Text style={styles.sectionLabel}>Summary</Text>
          <Text style={styles.body}>{item.summary}</Text>
        </View>
      ) : (
        <View style={styles.card}>
          <Text style={styles.sectionLabel}>Summary</Text>
          <Text style={styles.muted}>
            No AI summary generated for this item yet (appears in All as unscored).
          </Text>
        </View>
      )}

      {item.why_it_matters ? (
        <View style={styles.card}>
          <Text style={styles.sectionLabel}>Why it matters</Text>
          <Text style={styles.body}>{item.why_it_matters}</Text>
        </View>
      ) : null}

      {item.term ? (
        <View style={styles.card}>
          <Text style={styles.sectionLabel}>Key Term</Text>
          <Text style={styles.body}>{item.term}</Text>
        </View>
      ) : null}

      {item.other_links.length > 0 ? (
        <View style={styles.card}>
          <Text style={styles.sectionLabel}>Other Links</Text>
          {item.other_links.map((link) => (
            <Pressable
              key={link}
              onPress={() => openSafeUrl(link)}
              style={styles.linkRow}
            >
              <Text style={styles.linkText} numberOfLines={2}>
                {link}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#030712' },
  content: { padding: 16, gap: 12, paddingBottom: 40 },
  category: {
    color: '#60A5FA',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  title: {
    color: '#F9FAFB',
    fontSize: 22,
    fontWeight: '700',
    lineHeight: 29,
  },
  meta: {
    color: '#9CA3AF',
    fontSize: 13,
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginVertical: 4,
  },
  btn: {
    backgroundColor: '#1F2937',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 8,
  },
  btnPrimary: {
    backgroundColor: '#2563EB',
  },
  btnText: {
    color: '#F9FAFB',
    fontSize: 13,
    fontWeight: '600',
  },
  card: {
    backgroundColor: '#111827',
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#1F2937',
    gap: 6,
  },
  sectionLabel: {
    color: '#9CA3AF',
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  body: {
    color: '#F3F4F6',
    fontSize: 15,
    lineHeight: 22,
  },
  muted: {
    color: '#9CA3AF',
    fontSize: 14,
    lineHeight: 20,
  },
  linkRow: {
    paddingVertical: 4,
  },
  linkText: {
    color: '#60A5FA',
    fontSize: 13,
    textDecorationLine: 'underline',
  },
});
