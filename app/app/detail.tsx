import React from 'react';
import {
  Image,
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
import {
  getYouTubeThumbnailUrl,
  openArticleInApp,
  parseTermCard,
} from '@/lib/personalization';
import { extractDomain, formatFullDate } from '@/lib/schema';
import { DS, sourceInitials, sourceMarkStyle } from '@/lib/theme';
import { EmptyView } from '@/components/StateBanner';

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
  const {
    getItemById,
    bookmarks,
    readIds,
    prefs,
    toggleBookmark,
    toggleRead,
    voteStory,
    markTermLearned,
    isTermLearned,
  } = useFeed();
  const item = typeof id === 'string' ? getItemById(id) : undefined;

  if (!item) {
    return (
      <EmptyView
        title="Not found."
        subtitle="It may have rotated out of the 30-day feed cache."
      />
    );
  }

  const isBookmarked = bookmarks.has(item.id);
  const isRead = readIds.has(item.id);
  const vote = prefs.itemVotes[item.id];
  const termLearned = item.term ? isTermLearned(item.term) : false;
  const parsedTerm = item.term ? parseTermCard(item.term) : null;
  const domain = extractDomain(item.url);
  const isVideo =
    item.source.toLowerCase().startsWith('youtube') ||
    domain.includes('youtube.com') ||
    domain === 'youtu.be';
  const thumbUrl = isVideo ? getYouTubeThumbnailUrl(item.url) : null;
  const mark = sourceMarkStyle(item.source);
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

  const handleAskAi = async () => {
    void Haptics.selectionAsync();
    const context = item.summary ?? item.snippet ?? '';
    const prompt = [
      `Summarize and explain this AI update for a CS student in 3 crisp bullets plus 1 practical/interview takeaway.`,
      '',
      `Title: ${item.title}`,
      `Source: ${item.source} (${item.category})`,
      `Link: ${item.url}`,
      context ? `Excerpt: ${context}` : '',
    ]
      .filter(Boolean)
      .join('\n');
    try {
      await Share.share({ message: prompt });
    } catch {
      // Dismissed.
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* Black specimen stage */}
      <View style={styles.stage}>
        <View style={styles.captionRow}>
          <View style={[styles.squareMark, { backgroundColor: mark.bg }]}>
            <Text style={[styles.squareMarkText, { color: mark.fg }]}>
              {sourceInitials(item.source)}
            </Text>
          </View>
          <Text style={styles.caption}>
            {item.source} / {item.category.toUpperCase()}
          </Text>
        </View>

        <Text style={styles.heroHeadline}>{item.title}</Text>

        <Text style={styles.domainLine}>
          {domain} · {formatFullDate(item.published_at)}
        </Text>
      </View>

      {/* Primary flat fuchsia slab CTA */}
      {thumbUrl ? (
        <Pressable
          onPress={() => openArticleInApp(item.url)}
          accessibilityRole="button"
          accessibilityLabel={`Watch ${item.title} on YouTube`}
        >
          <Image
            source={{ uri: thumbUrl }}
            style={styles.heroThumb}
            resizeMode="cover"
          />
        </Pressable>
      ) : null}

      <Pressable
        onPress={() => openArticleInApp(item.url)}
        style={styles.primarySlab}
        accessibilityRole="button"
      >
        <Text style={styles.primarySlabText}>
          {isVideo ? 'WATCH VIDEO ON YOUTUBE' : `READ FULL ARTICLE ON ${domain.toUpperCase()}`}
        </Text>
        <Ionicons name="open-outline" size={16} color={DS.ink} />
      </Pressable>

      {/* Utility action rail */}
      <View style={styles.actionRail}>
        <Pressable
          onPress={() => {
            void Haptics.selectionAsync();
            toggleRead(item.id);
          }}
          style={styles.actionBtn}
        >
          <Ionicons
            name={isRead ? 'checkmark' : 'ellipse-outline'}
            size={15}
            color={isRead ? DS.fuchsia : DS.quietChrome}
          />
          <Text style={[styles.actionLabel, isRead && { color: DS.fuchsia }]}>
            {isRead ? 'READ' : 'UNREAD'}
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
            size={15}
            color={isBookmarked ? DS.violet : DS.quietChrome}
          />
          <Text style={[styles.actionLabel, isBookmarked && { color: DS.lilac }]}>
            {isBookmarked ? 'SAVED' : 'SAVE'}
          </Text>
        </Pressable>
        <Pressable onPress={handleShare} style={styles.actionBtn}>
          <Ionicons name="share-outline" size={15} color={DS.quietChrome} />
          <Text style={styles.actionLabel}>SHARE</Text>
        </Pressable>
        <Pressable onPress={handleAskAi} style={styles.actionBtn} accessibilityLabel="Share prompt to AI assistant">
          <Ionicons name="sparkles-outline" size={15} color={DS.lilac} />
          <Text style={[styles.actionLabel, { color: DS.lilac }]}>ASK AI</Text>
        </Pressable>
        <View style={styles.voteGroup}>
          <Pressable
            onPress={() => {
              void Haptics.selectionAsync();
              voteStory(item, 1);
            }}
            hitSlop={10}
            style={styles.actionBtn}
            accessibilityLabel="More like this"
          >
            <Ionicons
              name={vote === 1 ? 'thumbs-up' : 'thumbs-up-outline'}
              size={15}
              color={vote === 1 ? DS.lilac : DS.quietChrome}
            />
          </Pressable>
          <Pressable
            onPress={() => {
              void Haptics.selectionAsync();
              voteStory(item, -1);
            }}
            hitSlop={10}
            style={styles.actionBtn}
            accessibilityLabel="Less like this"
          >
            <Ionicons
              name={vote === -1 ? 'thumbs-down' : 'thumbs-down-outline'}
              size={15}
              color={vote === -1 ? DS.fuchsia : DS.quietChrome}
            />
          </Pressable>
        </View>
      </View>

      {item.summary ? (
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>SUMMARY</Text>
          <Text style={styles.body}>{item.summary}</Text>
        </View>
      ) : null}

      {item.snippet && item.snippet !== item.summary ? (
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>
            {isVideo ? 'VIDEO NOTES & CHAPTERS' : `EXCERPT / ${domain.toUpperCase()}`}
          </Text>
          <Text style={styles.mutedBody}>{item.snippet}</Text>
        </View>
      ) : null}

      {item.why_it_matters ? (
        <View style={[styles.section, styles.lilacAccent]}>
          <Text style={[styles.sectionLabel, { color: DS.lilac }]}>
            WHY IT MATTERS
          </Text>
          <Text style={styles.body}>{item.why_it_matters}</Text>
        </View>
      ) : null}

      {item.term && parsedTerm ? (
        <View style={styles.section}>
          <View style={styles.termHeader}>
            <Text style={[styles.sectionLabel, { color: DS.fuchsia }]}>
              KEY TERM
            </Text>
            <Pressable
              onPress={() => {
                if (termLearned) return;
                void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                markTermLearned(item.term!, item.source);
              }}
              style={[styles.learnBtn, termLearned && styles.learnBtnDone]}
              accessibilityRole="button"
              accessibilityLabel={termLearned ? 'Term learned' : 'Mark term as learned'}
            >
              <Ionicons
                name={termLearned ? 'checkmark' : 'add'}
                size={13}
                color={termLearned ? DS.canvas : DS.ink}
              />
              <Text style={[styles.learnBtnText, termLearned && styles.learnBtnTextDone]}>
                {termLearned ? 'LEARNED' : 'MARK LEARNED'}
              </Text>
            </Pressable>
          </View>
          <Text style={styles.termTitle}>{parsedTerm.term}</Text>
          <Text style={styles.mutedBody}>{parsedTerm.definition}</Text>
        </View>
      ) : null}

      <View style={styles.section}>
        <Text style={styles.sectionLabel}>SPECIFICATIONS & PROVENANCE</Text>
        <SpecRow label="SOURCE" value={item.source} />
        <SpecRow label="DOMAIN" value={domain} />
        <SpecRow label="CATEGORY" value={item.category} />
        <SpecRow label="PUBLISHED" value={formatFullDate(item.published_at)} />
        <SpecRow label="BASIS" value={provenance} />
        <SpecRow
          label="SCORES"
          value={
            item.ai_score !== null
              ? `AI ${item.ai_score.toFixed(1)}/10 · Prefilter ${item.score}`
              : `Unscored · Prefilter ${item.score}`
          }
        />
        <Pressable onPress={() => openArticleInApp(item.url)} style={styles.rawUrlBtn}>
          <Text style={styles.linkText} numberOfLines={3}>
            {item.url}
          </Text>
        </Pressable>
      </View>

      {item.other_links.length > 0 ? (
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>
            {isVideo
              ? `SOURCES & SIDE KNOWLEDGE (${item.other_links.length})`
              : `RELATED LINKS (${item.other_links.length})`}
          </Text>
          {item.other_links.map((link) => (
            <Pressable
              key={link}
              onPress={() => openArticleInApp(link)}
              style={styles.relatedRow}
            >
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
  container: { flex: 1, backgroundColor: DS.canvas },
  content: { paddingBottom: 48 },
  stage: {
    paddingHorizontal: 22,
    paddingTop: 28,
    paddingBottom: 24,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: DS.chrome,
  },
  captionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 16,
  },
  squareMark: {
    width: 22,
    height: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  squareMarkText: { fontSize: 10, fontWeight: '700' },
  caption: {
    color: DS.quietChrome,
    fontSize: 11,
    fontWeight: '400',
    letterSpacing: 1.0,
    flexShrink: 1,
  },
  heroHeadline: {
    color: DS.ink,
    fontSize: 32,
    fontWeight: '400',
    lineHeight: 35,
    letterSpacing: -0.9,
    marginBottom: 16,
  },
  domainLine: {
    color: DS.mutedChrome,
    fontSize: 12,
    fontWeight: '400',
  },
  heroThumb: {
    width: '100%',
    aspectRatio: 16 / 9,
    backgroundColor: DS.surface,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: DS.chrome,
  },
  primarySlab: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: DS.fuchsia,
    paddingHorizontal: 22,
    paddingVertical: 16,
  },
  primarySlabText: {
    color: DS.ink,
    fontSize: 12,
    fontWeight: '500',
    letterSpacing: 1.0,
    flex: 1,
  },
  actionRail: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: DS.chrome,
  },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  actionLabel: {
    color: DS.quietChrome,
    fontSize: 10,
    fontWeight: '400',
    letterSpacing: 0.5,
  },
  voteGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  termHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  termTitle: {
    color: DS.ink,
    fontSize: 18,
    fontWeight: '500',
    letterSpacing: -0.2,
  },
  learnBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: DS.fuchsia,
  },
  learnBtnDone: {
    backgroundColor: DS.lilac,
    borderColor: DS.lilac,
  },
  learnBtnText: {
    color: DS.ink,
    fontSize: 10,
    fontWeight: '500',
    letterSpacing: 0.8,
  },
  learnBtnTextDone: {
    color: DS.canvas,
  },
  section: {
    paddingHorizontal: 22,
    paddingVertical: 20,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: DS.chrome,
    gap: 10,
  },
  lilacAccent: {
    borderLeftWidth: 3,
    borderLeftColor: DS.violet,
  },
  sectionLabel: {
    color: DS.mutedChrome,
    fontSize: 10,
    fontWeight: '500',
    letterSpacing: 1.2,
  },
  body: {
    color: DS.ink,
    fontSize: 16,
    fontWeight: '400',
    lineHeight: 24,
  },
  mutedBody: {
    color: DS.quietChrome,
    fontSize: 15,
    fontWeight: '400',
    lineHeight: 22,
  },
  specRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
    paddingBottom: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#1E1E1E',
  },
  specLabel: {
    color: DS.mutedChrome,
    fontSize: 11,
    letterSpacing: 0.7,
  },
  specValue: {
    color: DS.ink,
    fontSize: 12,
    textAlign: 'right',
    flex: 1,
  },
  rawUrlBtn: { paddingTop: 2 },
  relatedRow: { paddingVertical: 4 },
  linkText: {
    color: DS.lilac,
    fontSize: 12,
    textDecorationLine: 'underline',
  },
});
