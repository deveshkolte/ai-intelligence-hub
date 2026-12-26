import React from 'react';
import { Pressable, Text } from 'react-native';
import { Tabs, useRouter } from 'expo-router';

export default function TabLayout() {
  const router = useRouter();

  const healthButton = () => (
    <Pressable
      onPress={() => router.push('/health')}
      style={{ marginRight: 14, paddingVertical: 4, paddingHorizontal: 8 }}
      accessibilityRole="button"
      accessibilityLabel="Open source health"
    >
      <Text style={{ color: '#60A5FA', fontSize: 13, fontWeight: '600' }}>
        Health
      </Text>
    </Pressable>
  );

  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: '#030712' },
        headerTintColor: '#F9FAFB',
        tabBarStyle: {
          backgroundColor: '#030712',
          borderTopColor: '#1F2937',
        },
        tabBarActiveTintColor: '#60A5FA',
        tabBarInactiveTintColor: '#6B7280',
        headerRight: healthButton,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Brief',
          tabBarLabel: 'Brief',
          tabBarIcon: ({ color }) => (
            <Text style={{ color, fontSize: 16 }}>◆</Text>
          ),
        }}
      />
      <Tabs.Screen
        name="all"
        options={{
          title: 'All',
          tabBarLabel: 'All',
          tabBarIcon: ({ color }) => (
            <Text style={{ color, fontSize: 16 }}>≡</Text>
          ),
        }}
      />
      <Tabs.Screen
        name="alerts"
        options={{
          title: 'Alerts',
          tabBarLabel: 'Alerts',
          tabBarIcon: ({ color }) => (
            <Text style={{ color, fontSize: 16 }}>▲</Text>
          ),
        }}
      />
      <Tabs.Screen
        name="saved"
        options={{
          title: 'Saved',
          tabBarLabel: 'Saved',
          tabBarIcon: ({ color }) => (
            <Text style={{ color, fontSize: 16 }}>★</Text>
          ),
        }}
      />
    </Tabs>
  );
}
