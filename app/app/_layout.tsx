import React from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { FeedProvider } from '@/lib/FeedContext';
import { X } from '@/lib/theme';

export default function RootLayout() {
  return (
    <FeedProvider>
      <StatusBar style="light" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: X.bg },
          headerTintColor: X.text,
          headerShadowVisible: false,
          contentStyle: { backgroundColor: X.bg },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="detail" options={{ title: 'Post' }} />
        <Stack.Screen name="health" options={{ title: 'Source Health' }} />
      </Stack>
    </FeedProvider>
  );
}
