import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { DS } from '@/lib/theme';

export default function NotFoundScreen() {
  const router = useRouter();
  return (
    <>
      <Stack.Screen options={{ title: 'NOT FOUND' }} />
      <View style={styles.container}>
        <Text style={styles.kicker}>404</Text>
        <Text style={styles.title}>This screen doesn&apos;t exist.</Text>
        <Pressable
          onPress={() => router.replace('/')}
          style={styles.cta}
          accessibilityRole="button"
        >
          <Text style={styles.ctaText}>BACK TO TODAY</Text>
        </Pressable>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'flex-start',
    justifyContent: 'center',
    padding: 28,
    backgroundColor: DS.canvas,
    gap: 12,
  },
  kicker: {
    color: DS.fuchsia,
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 1.6,
  },
  title: {
    color: DS.ink,
    fontSize: 32,
    fontWeight: '400',
    letterSpacing: -0.9,
    lineHeight: 34,
  },
  cta: {
    marginTop: 12,
    backgroundColor: DS.ink,
    paddingHorizontal: 22,
    paddingVertical: 12,
  },
  ctaText: {
    color: DS.canvas,
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 1.1,
  },
});
