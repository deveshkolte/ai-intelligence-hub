import React from 'react';
import {
  Image,
  Pressable,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import {
  extractDomain,
  FeedItem,
  formatRelativeTime,
} from '@/lib/schema';
import { useFeed } from '@/lib/FeedContext';
import { getYouTubeThumbnailUrl, openArticleInApp } from '@/lib/personalization';
import { DS, sourceInitials, sourceMarkStyle } from '@/lib/theme';

export function ItemCard({ item }: { item: FeedItem }) {
  const router = useRouter();
  const { bookmarks, readIds, prefs, toggleBookmark, markRead, toggleRead, voteStory } = useFeed();
  const isBookmarked = bookmarks.has(item.id);
  const isRead = readIds.has(item.id);
  const vote = prefs.itemVotes[item.id];
  const mark = sourceMarkStyle(item.source);
  const preview = item.summary ?? item.snippet ?? null;
  const domain = extractDomain(item.url);
  const isVideo =
    item.source.toLowerCase().startsWith('youtube') ||
    domain.includes('youtube.com') ||
    domain === 'youtu.be';
  const thumbUrl = isVideo ? getYouTubeThumbnailUrl(item.url) : null;
  const hasAiSummary = Boolean(item.summary);
  const highSignal = item.ai_score !== null && item.ai_score >= 7;

  const handleOpen = () => {
    markRead(item.id);
    router.push({ pathname: '/detail', params: { id: item.id } });
  };

  const handleToggleRead = () => {
    void Haptics.selectionAsync();
    toggleRead(item.id);
  };

  const handleToggleBookmark = () => {
    void Haptics.selectionAsync();
    toggleBookmark(item.id);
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
      style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
      accessibilityRole="button"
      accessibilityLabel={item.title}
    >
      {/* Quiet top caption chrome */}
      <View style={styles.captionRow}>
        <View style={[styles.squareMark, { backgroundColor: mark.bg }]}>
          <Text style={[styles.squareMarkText, { color: mark.fg }]}>
            {sourceInitials(item.source)}
          </Text>
        </View>
        <Text style={styles.source} numberOfLines={1}>
          {item.source}
        </Text>
        <Text style={styles.sep}>/</Text>
        <Text
          style={[
            styles.category,
            item.category === 'alerts' && { color: DS.fuchsia },
          ]}
        >
          {item.category}
        </Text>
        <Text style={styles.sep}>/</Text>
        <Text style={styles.time}>{formatRelativeTime(item.published_at)}</Text>
        {isVideo ? (
          <View style={styles.videoTag}>
            <Text style={styles.videoTagText}>VIDEO</Text>
          </View>
        ) : null}
        {!isRead ? <View style={styles.unreadNode} /> : null}
      </View>

      {/* Poster-style regular-weight display headline */}
      <Text style={[styles.headline, isRead && styles.headlineRead]}>
        {item.title}
      </Text>

      {thumbUrl ? (
        <Image
          source={{ uri: thumbUrl }}
          style={styles.videoThumb}
          resizeMode="cover"
          accessibilityLabel={`Thumbnail for ${item.title}`}
        />
      ) : null}

      {preview ? (
        <Text
          style={[styles.body, !hasAiSummary && styles.bodyMuted]}
          numberOfLines={3}
        >
          {preview.replace(/\n+/g, ' · ')}
        </Text>
      ) : null}

      {/* Flat hairline provenance link strip */}
      <Pressable
        onPress={(e) => {
          e.stopPropagation();
          markRead(item.id);
          void openArticleInApp(item.url);
        }}
        style={styles.linkStrip}
        accessibilityLabel={`Open ${domain}`}
      >
        <Text style={styles.linkDomain} numberOfLines={1}>
          {domain}
        </Text>
        <Text style={styles.linkBasis}>
          {hasAiSummary
            ? 'AI SUMMARY'
            : isVideo && item.other_links.length > 0
              ? `${item.other_links.length} SOURCES`
              : preview
                ? isVideo
                  ? 'CHAPTERS'
                  : 'SOURCE SNIPPET'
                : 'HEADLINE'}
        </Text>
        {item.ai_score !== null ? (
          <View
            style={[
              styles.scoreTag,
              highSignal && styles.scoreTagHot,
            ]}
          >
            <Text style={[styles.scoreText, highSignal && styles.scoreTextHot]}>
              {item.ai_score.toFixed(1)}
            </Text>
          </View>
        ) : (
          <Text style={styles.unscoredText}>p{item.score}</Text>
        )}
        <Ionicons name="arrow-up-outline" size={14} color={DS.ink} style={styles.arrowDiag} />
      </Pressable>

      {/* Quiet utility action rail */}
      <View style={styles.actions}>
        <Pressable
          onPress={(e) => {
            e.stopPropagation();
            handleToggleRead();
          }}
          hitSlop={10}
          style={styles.actionBtn}
          accessibilityLabel={isRead ? 'Mark unread' : 'Mark read'}
        >
          <Ionicons
            name={isRead ? 'checkmark' : 'ellipse-outline'}
            size={14}
            color={isRead ? DS.fuchsia : DS.mutedChrome}
          />
          <Text style={[styles.actionLabel, isRead && styles.actionActive]}>
            {isRead ? 'READ' : 'UNREAD'}
          </Text>
        </Pressable>

        <Pressable
          onPress={(e) => {
            e.stopPropagation();
            handleToggleBookmark();
          }}
          hitSlop={10}
          style={styles.actionBtn}
          accessibilityLabel={isBookmarked ? 'Remove bookmark' : 'Save bookmark'}
        >
          <Ionicons
            name={isBookmarked ? 'bookmark' : 'bookmark-outline'}
            size={14}
            color={isBookmarked ? DS.violet : DS.mutedChrome}
          />
          <Text
            style={[
              styles.actionLabel,
              isBookmarked && { color: DS.lilac },
            ]}
          >
            {isBookmarked ? 'SAVED' : 'SAVE'}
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
          <Ionicons name="share-outline" size={14} color={DS.mutedChrome} />
          <Text style={styles.actionLabel}>SHARE</Text>
        </Pressable>

        <Pressable
          onPress={(e) => {
            e.stopPropagation();
            markRead(item.id);
            void openArticleInApp(item.url);
          }}
          hitSlop={10}
          style={styles.actionBtn}
          accessibilityLabel="Open original article"
        >
          <Ionicons name="open-outline" size={14} color={DS.mutedChrome} />
          <Text style={styles.actionLabel}>OPEN</Text>
        </Pressable>

        <View style={styles.voteGroup}>
          <Pressable
            onPress={(e) => {
              e.stopPropagation();
              void Haptics.selectionAsync();
              voteStory(item, 1);
            }}
            hitSlop={10}
            style={styles.voteBtn}
            accessibilityLabel={vote === 1 ? 'Remove upvote' : 'More like this'}
          >
            <Ionicons
              name={vote === 1 ? 'thumbs-up' : 'thumbs-up-outline'}
              size={14}
              color={vote === 1 ? DS.lilac : DS.mutedChrome}
            />
          </Pressable>
          <Pressable
            onPress={(e) => {
              e.stopPropagation();
              void Haptics.selectionAsync();
              voteStory(item, -1);
            }}
            hitSlop={10}
            style={styles.voteBtn}
            accessibilityLabel={vote === -1 ? 'Remove downvote' : 'Less like this'}
          >
            <Ionicons
              name={vote === -1 ? 'thumbs-down' : 'thumbs-down-outline'}
              size={14}
              color={vote === -1 ? DS.fuchsia : DS.mutedChrome}
            />
          </Pressable>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    paddingHorizontal: 20,
    paddingTop: 22,
    paddingBottom: 18,
    backgroundColor: DS.canvas,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: DS.chrome,
  },
  rowPressed: {
    backgroundColor: DS.surface,
  },
  captionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 10,
  },
  squareMark: {
    width: 18,
    height: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  squareMarkText: {
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  source: {
    color: DS.ink,
    fontSize: 12,
    fontWeight: '400',
    flexShrink: 1,
  },
  sep: {
    color: DS.mutedChrome,
    fontSize: 12,
  },
  category: {
    color: DS.quietChrome,
    fontSize: 12,
    fontWeight: '400',
  },
  time: {
    color: DS.mutedChrome,
    fontSize: 12,
    fontWeight: '400',
  },
  unreadNode: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: DS.fuchsia,
    marginLeft: 'auto',
  },
  videoTag: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: DS.fuchsia,
    paddingHorizontal: 5,
    paddingVertical: 1,
    marginLeft: 2,
  },
  videoTagText: {
    color: DS.fuchsia,
    fontSize: 9,
    fontWeight: '600',
    letterSpacing: 0.7,
  },
  headline: {
    color: DS.ink,
    fontSize: 22,
    fontWeight: '400',
    lineHeight: 26,
    letterSpacing: -0.45,
    marginBottom: 8,
  },
  headlineRead: {
    color: DS.quietChrome,
  },
  videoThumb: {
    width: '100%',
    aspectRatio: 16 / 9,
    backgroundColor: DS.surface,
    marginBottom: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: DS.chrome,
  },
  body: {
    color: '#D4D4D4',
    fontSize: 15,
    fontWeight: '400',
    lineHeight: 22,
    marginBottom: 12,
  },
  bodyMuted: {
    color: DS.quietChrome,
  },
  linkStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 9,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: DS.chrome,
    marginBottom: 12,
  },
  linkDomain: {
    color: DS.ink,
    fontSize: 12,
    fontWeight: '400',
    flex: 1,
  },
  linkBasis: {
    color: DS.quietChrome,
    fontSize: 10,
    fontWeight: '400',
    letterSpacing: 0.6,
  },
  scoreTag: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: DS.mutedChrome,
  },
  scoreTagHot: {
    borderColor: DS.fuchsia,
    backgroundColor: DS.fuchsia,
  },
  scoreText: {
    color: DS.quietChrome,
    fontSize: 11,
    fontWeight: '500',
  },
  scoreTextHot: {
    color: DS.ink,
  },
  unscoredText: {
    color: DS.mutedChrome,
    fontSize: 11,
  },
  arrowDiag: {
    transform: [{ rotate: '45deg' }],
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 4,
  },
  actionLabel: {
    color: DS.mutedChrome,
    fontSize: 10,
    fontWeight: '400',
    letterSpacing: 0.5,
  },
  actionActive: {
    color: DS.fuchsia,
  },
  voteGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  voteBtn: {
    paddingVertical: 4,
    paddingHorizontal: 2,
  },
});
