import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { X } from '@/lib/theme';

export function LoadingView() {
  return (
    <View style={styles.center}>
      <ActivityIndicator size="large" color={X.blue} />
      <Text style={styles.label}>Loading feed…</Text>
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

const styles = StyleSheet.create({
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
