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
import { extractDomain, formatFullDate, isSafeHttpUrl } from '@/lib/schema';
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

function SpecRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.specRow}>
      <Text style={styles.specLabel}>{label}</Text>
      <Text style={styles.specValue} numberOfLines={2}>
        {value}
      </Text>
    </View>
  );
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
  const domain = extractDomain(item.url);
  const provenance = item.summary
    ? item.summary.toLowerCase().includes('headline only')
      ? 'AI summary (headline only)'
      : 'AI summary (from snippet)'
    : item.snippet
      ? 'Plain source snippet (unscored)'
      : 'Headline only (no summary yet)';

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
          <Text style={styles.handle}>
            @{item.category} · {domain}
          </Text>
        </View>
        {item.ai_score !== null ? (
          <View style={styles.scorePill}>
            <Text style={styles.scorePillText}>AI {item.ai_score.toFixed(1)}</Text>
          </View>
        ) : null}
      </View>

      <Text style={styles.title}>{item.title}</Text>

      {item.summary ? (
        <View style={styles.threadCard}>
          <Text style={styles.threadLabel}>SUMMARY</Text>
          <Text style={styles.body}>{item.summary}</Text>
        </View>
      ) : null}

      {item.snippet && item.snippet !== item.summary ? (
        <View style={styles.threadCard}>
          <Text style={styles.threadLabel}>FROM SOURCE ({domain})</Text>
          <Text style={styles.muted}>{item.snippet}</Text>
        </View>
      ) : null}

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

      <Pressable
        onPress={() => openSafeUrl(item.url)}
        style={styles.primaryCta}
        accessibilityRole="button"
      >
        <Ionicons name="open-outline" size={18} color="#FFFFFF" />
        <Text style={styles.primaryCtaText}>Read full article on {domain}</Text>
      </Pressable>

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
      </View>

      <View style={styles.threadCard}>
        <Text style={styles.threadLabel}>SPECIFICATIONS & PROVENANCE</Text>
        <SpecRow label="Source" value={item.source} />
        <SpecRow label="Domain" value={domain} />
        <SpecRow label="Category" value={item.category} />
        <SpecRow label="Published" value={formatFullDate(item.published_at)} />
        <SpecRow label="Data Basis" value={provenance} />
        <SpecRow
          label="Scores"
          value={
            item.ai_score !== null
              ? `AI ${item.ai_score.toFixed(1)}/10 · Prefilter ${item.score}`
              : `Unscored · Prefilter ${item.score}`
          }
        />
        <Pressable onPress={() => openSafeUrl(item.url)} style={styles.rawUrlBtn}>
          <Text style={styles.linkText} numberOfLines={3}>
            {item.url}
          </Text>
        </Pressable>
      </View>

      {item.other_links.length > 0 ? (
        <View style={styles.threadCard}>
          <Text style={styles.threadLabel}>
            RELATED / CROSS-SOURCE LINKS ({item.other_links.length})
          </Text>
          {item.other_links.map((link) => (
            <Pressable
              key={link}
              onPress={() => openSafeUrl(link)}
              style={styles.relatedRow}
            >
              <Ionicons name="link-outline" size={14} color={X.blue} />
              <Text style={styles.linkText} numberOfLines={2}>
                {extractDomain(link)} — {link}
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
  content: { padding: 16, gap: 12, paddingBottom: 44 },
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
  handle: { color: X.textMuted, fontSize: 13 },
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
    fontSize: 15,
    lineHeight: 23,
  },
  muted: {
    color: '#C7CCD1',
    fontSize: 14,
    lineHeight: 21,
  },
  primaryCta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: X.blue,
    borderRadius: 999,
    paddingVertical: 13,
    paddingHorizontal: 18,
  },
  primaryCtaText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  actionBar: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: X.border,
  },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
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
    gap: 7,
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
  specRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: X.border,
    paddingBottom: 6,
  },
  specLabel: {
    color: X.textMuted,
    fontSize: 12,
    fontWeight: '600',
  },
  specValue: {
    color: X.text,
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'right',
    flex: 1,
  },
  rawUrlBtn: {
    paddingTop: 2,
  },
  relatedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 2,
  },
  linkText: {
    color: X.blue,
    fontSize: 12,
    textDecorationLine: 'underline',
    flexShrink: 1,
  },
});
