import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

export function LoadingView() {
  return (
    <View style={styles.center}>
      <ActivityIndicator size="large" color="#3B82F6" />
      <Text style={styles.label}>Loading AI feed…</Text>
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
      <Text style={styles.title}>Could not load feed</Text>
      <Text style={styles.label}>{message}</Text>
      <Pressable onPress={onRetry} style={styles.button}>
        <Text style={styles.buttonText}>Retry</Text>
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
        Offline / stale cache{lastUpdated ? ` · updated ${lastUpdated}` : ''}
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
    padding: 24,
    backgroundColor: '#030712',
    gap: 8,
  },
  title: {
    color: '#F9FAFB',
    fontSize: 17,
    fontWeight: '600',
    textAlign: 'center',
  },
  label: {
    color: '#9CA3AF',
    fontSize: 13,
    textAlign: 'center',
  },
  button: {
    marginTop: 10,
    backgroundColor: '#2563EB',
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 8,
  },
  buttonText: {
    color: '#FFFFFF',
    fontWeight: '600',
  },
  banner: {
    backgroundColor: '#78350F',
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  bannerText: {
    color: '#FEF3C7',
    fontSize: 12,
  },
});
