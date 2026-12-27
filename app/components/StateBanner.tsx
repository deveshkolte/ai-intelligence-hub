import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { DS } from '@/lib/theme';

function SkeletonRow() {
  return (
    <View style={styles.skRow}>
      <View style={[styles.skBlock, { width: '48%', height: 10 }]} />
      <View style={[styles.skBlock, { width: '94%', height: 22 }]} />
      <View style={[styles.skBlock, { width: '72%', height: 22 }]} />
      <View style={[styles.skBlock, { width: '88%', height: 12, marginTop: 4 }]} />
      <View style={styles.skRule} />
    </View>
  );
}

export function LoadingView() {
  return (
    <View style={styles.skContainer}>
      <SkeletonRow />
      <SkeletonRow />
      <SkeletonRow />
      <SkeletonRow />
      <SkeletonRow />
    </View>
  );
}

export function EmptyView({
  title,
  subtitle,
}: {
  title: string;
  subtitle?: string;
}) {
  return (
    <View style={styles.center}>
      <Text style={styles.title}>{title}</Text>
      {subtitle ? <Text style={styles.label}>{subtitle}</Text> : null}
    </View>
  );
}

export function ErrorView({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  return (
    <View style={styles.center}>
      <Text style={styles.title}>Feed unavailable</Text>
      <Text style={styles.label}>{message}</Text>
      <Pressable onPress={onRetry} style={styles.pill}>
        <Text style={styles.pillText}>TRY AGAIN</Text>
      </Pressable>
    </View>
  );
}

export function OfflineBanner({
  lastUpdated,
  error,
}: {
  lastUpdated: string | null;
  error: string | null;
}) {
  return (
    <View style={styles.banner}>
      <Text style={styles.bannerText}>
        OFFLINE CACHE{lastUpdated ? ` / ${lastUpdated}` : ''}
        {error ? ` / ${error}` : ''}
      </Text>
    </View>
  );
}

export function StaleFeedBanner({ generatedAt }: { generatedAt: string | null }) {
  if (!generatedAt) return null;
  const ts = Date.parse(generatedAt);
  if (Number.isNaN(ts)) return null;
  const ageHours = (Date.now() - ts) / 3600000;
  if (ageHours <= 36) return null;
  return (
    <View style={styles.banner}>
      <Text style={styles.bannerText}>
        FEED STALE / {Math.floor(ageHours)}H OLD — CHECK HEALTH
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  skContainer: {
    flex: 1,
    backgroundColor: DS.canvas,
  },
  skRow: {
    paddingHorizontal: 20,
    paddingVertical: 22,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: DS.chrome,
    gap: 10,
  },
  skBlock: {
    backgroundColor: '#161616',
  },
  skRule: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: DS.chrome,
    marginTop: 6,
  },
  center: {
    flex: 1,
    alignItems: 'flex-start',
    justifyContent: 'center',
    padding: 28,
    backgroundColor: DS.canvas,
    gap: 10,
  },
  title: {
    color: DS.ink,
    fontSize: 32,
    fontWeight: '400',
    letterSpacing: -0.9,
    lineHeight: 34,
  },
  label: {
    color: DS.quietChrome,
    fontSize: 15,
    fontWeight: '400',
    lineHeight: 22,
  },
  pill: {
    marginTop: 14,
    backgroundColor: DS.ink,
    paddingHorizontal: 22,
    paddingVertical: 11,
    borderRadius: 999,
  },
  pillText: {
    color: DS.canvas,
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.8,
  },
  banner: {
    backgroundColor: DS.violet,
    paddingHorizontal: 20,
    paddingVertical: 9,
  },
  bannerText: {
    color: DS.ink,
    fontSize: 11,
    fontWeight: '500',
    letterSpacing: 0.6,
  },
});
