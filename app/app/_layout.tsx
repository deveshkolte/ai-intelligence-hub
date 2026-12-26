import React from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { FeedProvider } from '@/lib/FeedContext';

export default function RootLayout() {
  return (
    <FeedProvider>
      <StatusBar style="light" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: '#030712' },
          headerTintColor: '#F9FAFB',
          contentStyle: { backgroundColor: '#030712' },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="detail" options={{ title: 'Story Detail' }} />
        <Stack.Screen name="health" options={{ title: 'Source Health' }} />
      </Stack>
    </FeedProvider>
  );
}
