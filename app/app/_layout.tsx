import React from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { FeedProvider } from '@/lib/FeedContext';
import { DS } from '@/lib/theme';

export default function RootLayout() {
  return (
    <FeedProvider>
      <StatusBar style="light" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: DS.canvas },
          headerTintColor: DS.ink,
          headerTitleStyle: {
            fontSize: 13,
            fontWeight: '400',
            color: DS.ink,
          },
          headerShadowVisible: false,
          contentStyle: { backgroundColor: DS.canvas },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="detail" options={{ title: 'SPECIMEN' }} />
        <Stack.Screen name="health" options={{ title: 'SOURCE HEALTH' }} />
      </Stack>
    </FeedProvider>
  );
}
