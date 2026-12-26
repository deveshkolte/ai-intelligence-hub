import React from 'react';
import {
  Alert,
  Linking,
  Pressable,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { FeedItem, formatRelativeTime, isSafeHttpUrl } from '@/lib/schema';
import { useFeed } from '@/lib/FeedContext';
import { sourceColor, sourceInitials, X } from '@/lib/theme';

const CATEGORY_ACCENT: Record<string, string> = {
  models: X.blue,
  research: '#7856FF',
  agents: X.green,
  tools: '#00B8D9',
  'open-source': '#FF7A00',
  business: X.textMuted,
  people: X.pink,
  alerts: X.red,
};

async function openExternal(url: string) {
  if (!isSafeHttpUrl(url)) {
    Alert.alert('Blocked link', 'Only http:// and https:// links are allowed.');
    return;
  }
  try {
    const ok = await Linking.canOpenURL(url);
    if (ok) {
      await Linking.openURL(url);
    } else {
      Alert.alert('Cannot open link', url);
    }
  } catch {
    Alert.alert('Cannot open link', url);
  }
}

export function ItemCard({ item }: { item: FeedItem }) {
  const router = useRouter();
  const { bookmarks, readIds, toggleBookmark, markRead, toggleRead } = useFeed();
  const isBookmarked = bookmarks.has(item.id);
  const isRead = readIds.has(item.id);
  const avatarBg = sourceColor(item.source);
  const catAccent = CATEGORY_ACCENT[item.category] ?? X.textMuted;

  const handleOpen = () => {
    markRead(item.id);
    router.push({ pathname: '/detail', params: { id: item.id } });
  };

  const handleShare = async () => {
    try {
      await Share.share({
        message: `${item.title}\n${item.url}`,
      });
    } catch {
      // User dismissed share sheet.
    }
  };

  return (
    <Pressable
      onPress={handleOpen}
      style={({ pressed }) => [
        styles.row,
        pressed && styles.rowPressed,
      ]}
      accessibilityRole="button"
      accessibilityLabel={item.title}
    >
      <View style={styles.avatarCol}>
        <View style={[styles.avatar, { backgroundColor: avatarBg }]}>
          <Text style={styles.avatarText}>{sourceInitials(item.source)}</Text>
        </View>
      </View>

      <View style={styles.contentCol}>
        <View style={styles.headerRow}>
          <Text style={styles.source} numberOfLines={1}>
            {item.source}
          </Text>
          <Text style={styles.dot}>·</Text>
          <Text style={[styles.handle, { color: catAccent }]} numberOfLines={1}>
            @{item.category}
          </Text>
          <Text style={styles.dot}>·</Text>
          <Text style={styles.time}>{formatRelativeTime(item.published_at)}</Text>
          {!isRead ? <View style={styles.unreadDot} /> : null}
        </View>

        <Text style={[styles.title, isRead && styles.titleRead]}>
          {item.title}
        </Text>

        {item.summary ? (
          <Text style={styles.summary} numberOfLines={3}>
            {item.summary}
          </Text>
        ) : null}

        <View style={styles.metaStrip}>
          {item.ai_score !== null ? (
            <View style={styles.scorePill}>
              <Text style={styles.scorePillText}>
                AI {item.ai_score.toFixed(1)}/10
              </Text>
            </View>
          ) : (
            <Text style={styles.prefilterText}>unscored · p{item.score}</Text>
          )}
          {item.term ? (
            <Text style={styles.termChip} numberOfLines={1}>
              {item.term.split(':')[0]}
            </Text>
          ) : null}
        </View>

        <View style={styles.actions}>
          <Pressable
            onPress={(e) => {
              e.stopPropagation();
              toggleRead(item.id);
            }}
            hitSlop={10}
            style={styles.actionBtn}
            accessibilityLabel={isRead ? 'Mark unread' : 'Mark read'}
          >
            <Text style={[styles.actionIcon, isRead && styles.actionActiveBlue]}>
              {isRead ? '✓' : '○'}
            </Text>
            <Text style={[styles.actionLabel, isRead && styles.actionActiveBlue]}>
              {isRead ? 'Read' : 'Unread'}
            </Text>
          </Pressable>

          <Pressable
            onPress={(e) => {
              e.stopPropagation();
              toggleBookmark(item.id);
            }}
            hitSlop={10}
            style={styles.actionBtn}
            accessibilityLabel={isBookmarked ? 'Remove bookmark' : 'Save bookmark'}
          >
            <Text
              style={[
                styles.actionIcon,
                isBookmarked && styles.actionActiveBlue,
              ]}
            >
              {isBookmarked ? '★' : '☆'}
            </Text>
            <Text
              style={[
                styles.actionLabel,
                isBookmarked && styles.actionActiveBlue,
              ]}
            >
              {isBookmarked ? 'Saved' : 'Save'}
            </Text>
          </Pressable>

          <Pressable
            onPress={(e) => {
              e.stopPropagation();
              void handleShare();
            }}
            hitSlop={10}
            style={styles.actionBtn}
            accessibilityLabel="Share story"
          >
            <Text style={styles.actionIcon}>↥</Text>
            <Text style={styles.actionLabel}>Share</Text>
          </Pressable>

          <Pressable
            onPress={(e) => {
              e.stopPropagation();
              void openExternal(item.url);
            }}
            hitSlop={10}
            style={styles.actionBtn}
            accessibilityLabel="Open original article"
          >
            <Text style={styles.actionIcon}>↗</Text>
            <Text style={styles.actionLabel}>Open</Text>
          </Pressable>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: X.bg,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: X.border,
  },
  rowPressed: {
    backgroundColor: '#0A0C0E',
  },
  avatarCol: {
    marginRight: 11,
    paddingTop: 2,
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  contentCol: {
    flex: 1,
    minWidth: 0,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginBottom: 3,
  },
  source: {
    color: X.text,
    fontSize: 14,
    fontWeight: '700',
    flexShrink: 1,
  },
  handle: {
    fontSize: 13,
    fontWeight: '500',
    flexShrink: 1,
  },
  dot: {
    color: X.textMuted,
    fontSize: 13,
  },
  time: {
    color: X.textMuted,
    fontSize: 13,
  },
  unreadDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: X.blue,
    marginLeft: 'auto',
  },
  title: {
    color: X.text,
    fontSize: 15,
    fontWeight: '600',
    lineHeight: 21,
    marginBottom: 4,
  },
  titleRead: {
    color: X.textMuted,
    fontWeight: '500',
  },
  summary: {
    color: '#C7CCD1',
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 6,
  },
  metaStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  scorePill: {
    backgroundColor: 'rgba(0, 186, 124, 0.14)',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  scorePillText: {
    color: X.green,
    fontSize: 11,
    fontWeight: '700',
  },
  prefilterText: {
    color: X.textMuted,
    fontSize: 12,
  },
  termChip: {
    color: X.blue,
    fontSize: 11,
    fontWeight: '600',
    flexShrink: 1,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingRight: 16,
    marginTop: 2,
  },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  actionIcon: {
    color: X.textMuted,
    fontSize: 14,
  },
  actionLabel: {
    color: X.textMuted,
    fontSize: 12,
    fontWeight: '500',
  },
  actionActiveBlue: {
    color: X.blue,
  },
});
