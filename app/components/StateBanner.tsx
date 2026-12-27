import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { X } from '@/lib/theme';

function SkeletonRow() {
  return (
    <View style={styles.skRow}>
      <View style={styles.skAvatar} />
      <View style={styles.skBody}>
        <View style={[styles.skLine, { width: '55%' }]} />
        <View style={[styles.skLine, { width: '92%', height: 14 }]} />
        <View style={[styles.skLine, { width: '78%', height: 14 }]} />
        <View style={[styles.skLine, { width: '40%', height: 10, marginTop: 4 }]} />
      </View>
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
      <Text style={styles.title}>Couldn’t load feed</Text>
      <Text style={styles.label}>{message}</Text>
      <Pressable onPress={onRetry} style={styles.button}>
        <Text style={styles.buttonText}>Try again</Text>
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
        Cached feed{lastUpdated ? ` · ${lastUpdated}` : ''}
        {error ? ` · ${error}` : ''}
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
        Feed is {Math.floor(ageHours)}h old — check Source Health or GitHub Actions.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  skContainer: {
    flex: 1,
    backgroundColor: X.bg,
  },
  skRow: {
    flexDirection: 'row',
    paddingHorizontal: 14,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: X.border,
    gap: 11,
  },
  skAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: X.surface,
  },
  skBody: {
    flex: 1,
    gap: 8,
  },
  skLine: {
    height: 11,
    borderRadius: 6,
    backgroundColor: X.surface,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 28,
    backgroundColor: X.bg,
    gap: 8,
  },
  title: {
    color: X.text,
    fontSize: 20,
    fontWeight: '800',
    textAlign: 'center',
  },
  label: {
    color: X.textMuted,
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
  },
  button: {
    marginTop: 12,
    backgroundColor: X.blue,
    paddingHorizontal: 22,
    paddingVertical: 11,
    borderRadius: 999,
  },
  buttonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  banner: {
    backgroundColor: X.surface,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: X.border,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  bannerText: {
    color: X.amber,
    fontSize: 12,
    fontWeight: '600',
  },
});
