import React from 'react';
import {
  Alert,
  Linking,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useLocalSearchParams } from 'expo-router';
import { useFeed } from '@/lib/FeedContext';
import { formatFullDate, isSafeHttpUrl } from '@/lib/schema';
import { sourceColor, sourceInitials, X } from '@/lib/theme';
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
        title="Post not found"
        subtitle="It may have rotated out of the 30-day feed cache."
      />
    );
  }

  const isBookmarked = bookmarks.has(item.id);
  const isRead = readIds.has(item.id);

  const handleShare = async () => {
    try {
      await Share.share({ message: `${item.title}\n${item.url}` });
    } catch {
      // Dismissed.
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.authorRow}>
        <View style={[styles.avatar, { backgroundColor: sourceColor(item.source) }]}>
          <Text style={styles.avatarText}>{sourceInitials(item.source)}</Text>
        </View>
        <View style={styles.authorMeta}>
          <Text style={styles.source}>{item.source}</Text>
          <Text style={styles.handle}>@{item.category}</Text>
        </View>
        {item.ai_score !== null ? (
          <View style={styles.scorePill}>
            <Text style={styles.scorePillText}>AI {item.ai_score.toFixed(1)}</Text>
          </View>
        ) : null}
      </View>

      <Text style={styles.title}>{item.title}</Text>

      {item.summary ? (
        <Text style={styles.body}>{item.summary}</Text>
      ) : item.snippet ? (
        <Text style={styles.muted}>{item.snippet}</Text>
      ) : (
        <Text style={styles.muted}>
          Unscored item — no AI summary generated yet.
        </Text>
      )}

      <Text style={styles.timestamp}>
        {formatFullDate(item.published_at)} · Prefilter score {item.score}
      </Text>

      <View style={styles.actionBar}>
        <Pressable
          onPress={() => {
            void Haptics.selectionAsync();
            toggleRead(item.id);
          }}
          style={styles.actionBtn}
        >
          <Ionicons
            name={isRead ? 'checkmark-circle' : 'ellipse-outline'}
            size={18}
            color={isRead ? X.blue : X.textMuted}
          />
          <Text style={[styles.actionText, isRead && styles.blue]}>
            {isRead ? 'Read' : 'Unread'}
          </Text>
        </Pressable>
        <Pressable
          onPress={() => {
            void Haptics.selectionAsync();
            toggleBookmark(item.id);
          }}
          style={styles.actionBtn}
        >
          <Ionicons
            name={isBookmarked ? 'bookmark' : 'bookmark-outline'}
            size={18}
            color={isBookmarked ? X.blue : X.textMuted}
          />
          <Text style={[styles.actionText, isBookmarked && styles.blue]}>
            {isBookmarked ? 'Saved' : 'Save'}
          </Text>
        </Pressable>
        <Pressable onPress={handleShare} style={styles.actionBtn}>
          <Ionicons name="share-outline" size={18} color={X.textMuted} />
          <Text style={styles.actionText}>Share</Text>
        </Pressable>
        <Pressable onPress={() => openSafeUrl(item.url)} style={styles.actionBtn}>
          <Ionicons name="open-outline" size={18} color={X.blue} />
          <Text style={[styles.actionText, styles.blue]}>Open</Text>
        </Pressable>
      </View>

      {item.why_it_matters ? (
        <View style={styles.threadCard}>
          <Text style={styles.threadLabel}>WHY IT MATTERS</Text>
          <Text style={styles.threadText}>{item.why_it_matters}</Text>
        </View>
      ) : null}

      {item.term ? (
        <View style={styles.threadCard}>
          <Text style={styles.threadLabel}>KEY TERM</Text>
          <Text style={styles.threadText}>{item.term}</Text>
        </View>
      ) : null}

      {item.other_links.length > 0 ? (
        <View style={styles.threadCard}>
          <Text style={styles.threadLabel}>RELATED LINKS</Text>
          {item.other_links.map((link) => (
            <Pressable key={link} onPress={() => openSafeUrl(link)}>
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
  container: { flex: 1, backgroundColor: X.bg },
  content: { padding: 16, gap: 14, paddingBottom: 40 },
  authorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  authorMeta: { flex: 1 },
  source: { color: X.text, fontSize: 16, fontWeight: '700' },
  handle: { color: X.textMuted, fontSize: 14 },
  scorePill: {
    backgroundColor: 'rgba(0, 186, 124, 0.14)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  scorePillText: { color: X.green, fontSize: 12, fontWeight: '700' },
  title: {
    color: X.text,
    fontSize: 21,
    fontWeight: '700',
    lineHeight: 28,
  },
  body: {
    color: '#D9DBDC',
    fontSize: 16,
    lineHeight: 24,
  },
  muted: {
    color: X.textMuted,
    fontSize: 15,
    lineHeight: 22,
  },
  timestamp: {
    color: X.textMuted,
    fontSize: 13,
  },
  actionBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: X.border,
  },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 6,
    paddingVertical: 4,
  },
  actionText: {
    color: X.textMuted,
    fontSize: 14,
    fontWeight: '600',
  },
  blue: {
    color: X.blue,
  },
  threadCard: {
    backgroundColor: X.surface,
    borderRadius: 14,
    padding: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: X.border,
    gap: 6,
  },
  threadLabel: {
    color: X.blue,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  threadText: {
    color: X.text,
    fontSize: 15,
    lineHeight: 22,
  },
  linkText: {
    color: X.blue,
    fontSize: 13,
    textDecorationLine: 'underline',
    paddingVertical: 2,
  },
});
