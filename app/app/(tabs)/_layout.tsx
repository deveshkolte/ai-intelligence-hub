import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Tabs, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFeed } from '@/lib/FeedContext';
import { DS } from '@/lib/theme';
import { UpdateBanner } from '@/components/UpdateBanner';

function HealthChromeButton() {
  const router = useRouter();
  const { feed } = useFeed();
  const total = feed?.health.length ?? 0;
  const ok = feed ? feed.health.filter((h) => (h.status ?? (h.ok ? 'OK' : 'FAIL')) === 'OK').length : 0;
  const allOk = total > 0 && ok === total;

  return (
    <Pressable
      onPress={() => router.push('/health')}
      style={styles.healthBtn}
      accessibilityRole="button"
      accessibilityLabel="Open source health"
    >
      <View
        style={[
          styles.healthNode,
          { backgroundColor: total === 0 ? DS.mutedChrome : allOk ? DS.lilac : DS.fuchsia },
        ]}
      />
      <Text style={styles.healthText}>{total > 0 ? `${ok}/${total}` : 'HEALTH'}</Text>
    </Pressable>
  );
}

export default function TabLayout() {
  const insets = useSafeAreaInsets();
  const { feed, bookmarks, readIds } = useFeed();
  const unreadAlerts = (feed?.items ?? []).filter(
    (item) => item.category === 'alerts' && !readIds.has(item.id),
  ).length;
  const savedCount = (feed?.items ?? []).filter((item) =>
    bookmarks.has(item.id),
  ).length;

  return (
    <View style={styles.tabWrap}>
      <Tabs
      screenOptions={{
        headerStyle: {
          backgroundColor: DS.canvas,
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: DS.chrome,
        },
        headerTitleStyle: {
          color: DS.ink,
          fontSize: 13,
          fontWeight: '400',
          letterSpacing: 1.4,
        },
        headerTintColor: DS.ink,
        headerRight: () => <HealthChromeButton />,
        tabBarStyle: {
          backgroundColor: DS.canvas,
          borderTopWidth: StyleSheet.hairlineWidth,
          borderTopColor: DS.chrome,
          height: 60 + insets.bottom,
          paddingTop: 6,
          paddingBottom: Math.max(6, insets.bottom),
        },
        tabBarActiveTintColor: DS.ink,
        tabBarInactiveTintColor: DS.mutedChrome,
        tabBarLabelStyle: {
          fontSize: 10,
          fontWeight: '400',
          letterSpacing: 0.6,
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'AI HUB',
          tabBarLabel: 'TODAY',
          tabBarIcon: ({ color, focused }) => (
            <Ionicons
              name={focused ? 'square' : 'square-outline'}
              size={18}
              color={typeof color === 'string' ? color : DS.mutedChrome}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="all"
        options={{
          title: 'DISCOVER',
          tabBarLabel: 'DISCOVER',
          tabBarIcon: ({ color }) => (
            <Ionicons
              name="search-outline"
              size={20}
              color={typeof color === 'string' ? color : DS.mutedChrome}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="alerts"
        options={{
          title: 'ALERTS',
          tabBarLabel: 'ALERTS',
          tabBarBadge: unreadAlerts > 0 ? unreadAlerts : undefined,
          tabBarBadgeStyle: {
            backgroundColor: DS.fuchsia,
            color: DS.ink,
            fontSize: 10,
            fontWeight: '600',
          },
          tabBarIcon: ({ color, focused }) => (
            <Ionicons
              name={focused ? 'warning' : 'warning-outline'}
              size={20}
              color={typeof color === 'string' ? color : DS.mutedChrome}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="saved"
        options={{
          title: 'LIBRARY',
          tabBarLabel: 'LIBRARY',
          tabBarBadge: savedCount > 0 ? savedCount : undefined,
          tabBarBadgeStyle: {
            backgroundColor: DS.violet,
            color: DS.ink,
            fontSize: 10,
            fontWeight: '600',
          },
          tabBarIcon: ({ color, focused }) => (
            <Ionicons
              name={focused ? 'bookmark' : 'bookmark-outline'}
              size={19}
              color={typeof color === 'string' ? color : DS.mutedChrome}
            />
          ),
        }}
      />
      </Tabs>
      <UpdateBanner />
    </View>
  );
}

const styles = StyleSheet.create({
  tabWrap: {
    flex: 1,
    backgroundColor: DS.canvas,
  },
  healthBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginRight: 16,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: DS.chrome,
  },
  healthNode: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  healthText: {
    color: DS.ink,
    fontSize: 11,
    fontWeight: '400',
    letterSpacing: 0.7,
  },
});
