import { Stack, useRouter } from 'expo-router';
import * as Notifications from 'expo-notifications';
import { StatusBar } from 'expo-status-bar';
import { Platform } from 'react-native';
import React, { useEffect } from 'react';
import { StoreProvider } from '@/lib/store';
import { C } from '@/lib/tokens';

// 알림을 누르면 해당 일정 상세로 이동 (앱이 꺼져 있다가 열린 경우 포함)
function OpenFromNotification() {
  const router = useRouter();
  const response = Notifications.useLastNotificationResponse();
  useEffect(() => {
    if (!response) return;
    const data = response.notification.request.content.data as { id?: string; occ?: string } | undefined;
    Notifications.clearLastNotificationResponse(); // 같은 알림으로 두 번 이동하지 않게
    if (data?.id) router.push({ pathname: '/detail/[id]', params: { id: data.id, ...(data.occ ? { occ: data.occ } : {}) } });
  }, [response, router]);
  return null;
}

export default function RootLayout() {
  return (
    <StoreProvider>
      <StatusBar style="dark" />
      {Platform.OS !== 'web' && <OpenFromNotification />}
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
        <Stack.Screen name="calendar" options={{ animation: 'none' }} />
        <Stack.Screen name="decade" options={{ animation: 'none' }} />
        <Stack.Screen name="settings" options={{ animation: 'none' }} />
        <Stack.Screen name="calendars" />
      </Stack>
    </StoreProvider>
  );
}
