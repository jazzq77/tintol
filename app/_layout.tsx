import { Stack } from 'expo-router';
import React from 'react';
import { StoreProvider } from '@/lib/store';
import { C } from '@/lib/tokens';

export default function RootLayout() {
  return (
    <StoreProvider>
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: C.bg },
        }}
      >
        <Stack.Screen name="index" />
        <Stack.Screen name="new-event" />
        <Stack.Screen name="detail/[id]" />
        <Stack.Screen name="edit/[id]" />
        <Stack.Screen name="delete-confirm" options={{ presentation: 'transparentModal' }} />
        <Stack.Screen name="cancel-confirm" options={{ presentation: 'transparentModal' }} />
        <Stack.Screen name="repeat-scope" options={{ presentation: 'transparentModal' }} />
        <Stack.Screen name="shared" />
        <Stack.Screen name="settings" />
      </Stack>
    </StoreProvider>
  );
}
