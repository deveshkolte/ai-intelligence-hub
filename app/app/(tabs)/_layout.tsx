import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Tabs, useRouter } from 'expo-router';
import { useFeed } from '@/lib/FeedContext';
import { X } from '@/lib/theme';

function HealthDotButton() {
  const router = useRouter();
  const { feed } = useFeed();
  const total = feed?.health.length ?? 0;
  const ok = feed ? feed.health.filter((h) => h.ok).length : 0;
  const healthy = total > 0 && ok === total;

  return (
    <Pressable
      onPress={() => router.push('/health')}
      style={styles.healthBtn}
      accessibilityRole="button"
      accessibilityLabel="Open source health"
    >
      <View
        style={[
          styles.healthDot,
          { backgroundColor: total === 0 ? X.textMuted : healthy ? X.green : X.amber },
        ]}
      />
      <Text style={styles.healthText}>{total > 0 ? `${ok}/${total}` : 'Health'}</Text>
    </Pressable>
  );
}

export default function TabLayout() {
  return (
    <Tabs
      screenOptions={{
        headerStyle: {
          backgroundColor: X.bg,
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: X.border,
        },
        headerTitleStyle: {
          color: X.text,
          fontSize: 18,
          fontWeight: '800',
          letterSpacing: -0.3,
        },
        headerTintColor: X.text,
        headerRight: () => <HealthDotButton />,
        tabBarStyle: {
          backgroundColor: X.bg,
          borderTopWidth: StyleSheet.hairlineWidth,
          borderTopColor: X.border,
          height: 58,
          paddingTop: 6,
        },
        tabBarActiveTintColor: X.text,
        tabBarInactiveTintColor: X.textMuted,
        tabBarLabelStyle: {
          fontSize: 10,
          fontWeight: '600',
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'AI Hub',
          tabBarLabel: 'For you',
          tabBarIcon: ({ color, focused }) => (
            <Text style={{ color, fontSize: 18, fontWeight: focused ? '900' : '400' }}>
              ⌂
            </Text>
          ),
        }}
      />
      <Tabs.Screen
        name="all"
        options={{
          title: 'Explore',
          tabBarLabel: 'Explore',
          tabBarIcon: ({ color, focused }) => (
            <Text style={{ color, fontSize: 17, fontWeight: focused ? '900' : '400' }}>
              ⌕
            </Text>
          ),
        }}
      />
      <Tabs.Screen
        name="alerts"
        options={{
          title: 'Alerts',
          tabBarLabel: 'Alerts',
          tabBarIcon: ({ color, focused }) => (
            <Text style={{ color, fontSize: 16, fontWeight: focused ? '900' : '400' }}>
              ▲
            </Text>
          ),
        }}
      />
      <Tabs.Screen
        name="saved"
        options={{
          title: 'Bookmarks',
          tabBarLabel: 'Saved',
          tabBarIcon: ({ color, focused }) => (
            <Text style={{ color, fontSize: 17, fontWeight: focused ? '900' : '400' }}>
              {focused ? '★' : '☆'}
            </Text>
          ),
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  healthBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginRight: 14,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: X.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: X.border,
  },
  healthDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  healthText: {
    color: X.text,
    fontSize: 12,
    fontWeight: '700',
  },
});
