import { Stack, useRouter } from 'expo-router';
import * as Notifications from 'expo-notifications';
import { NavigationBar } from 'expo-navigation-bar';
import { StatusBar } from 'expo-status-bar';
import { Platform } from 'react-native';
import React, { useEffect } from 'react';
import { useFonts } from 'expo-font';
import { FONTS } from '@/components/text';
import { StoreProvider, useStore } from '@/lib/store';
import { C } from '@/lib/tokens';

// 달력 위에 겹쳐 뜨는 창
const SHEET = { presentation: 'transparentModal', animation: 'fade', contentStyle: { backgroundColor: 'transparent' } } as const;

// 알림을 누르면 그 날짜를 펼치고 해당 약속을 연다 (앱이 꺼져 있다가 열린 경우 포함)
function OpenFromNotification() {
  const router = useRouter();
  const { events, setDate } = useStore();
  const response = Notifications.useLastNotificationResponse();
  useEffect(() => {
    if (!response) return;
    const data = response.notification.request.content.data as { id?: string; occ?: string } | undefined;
    Notifications.clearLastNotificationResponse(); // 같은 알림으로 두 번 이동하지 않게
    const event = events.find((e) => e.id === data?.id);
    if (!event) return;
    setDate(data?.occ ?? event.date);
    router.dismissTo('/');
    router.push({ pathname: '/edit/[id]', params: { id: event.id, ...(data?.occ ? { occ: data.occ } : {}) } });
  }, [response, router, events, setDate]);
  return null;
}

// 스킨 색이 화면 바탕과 상태바에도 이어지도록 스토어 안에서 그린다
function Screens() {
  useStore();
  return (
    <>
      <StatusBar style={C.dark ? 'light' : 'dark'} />
      {Platform.OS === 'android' && <NavigationBar style={C.dark ? 'light' : 'dark'} />}
      {Platform.OS !== 'web' && <OpenFromNotification />}
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: C.bg },
        }}
      >
        <Stack.Screen name="index" />
        <Stack.Screen name="new-event" options={SHEET} />
        <Stack.Screen name="edit/[id]" options={SHEET} />
        <Stack.Screen name="delete-confirm" options={SHEET} />
        <Stack.Screen name="cancel-confirm" options={SHEET} />
        <Stack.Screen name="repeat-scope" options={SHEET} />
        <Stack.Screen name="settings" />
        <Stack.Screen name="calendars" />
        <Stack.Screen name="google-import" />
        <Stack.Screen name="duplicates" />
        <Stack.Screen name="search" />
      </Stack>
    </>
  );
}

export default function RootLayout() {
  const [fontsReady, fontError] = useFonts(FONTS);
  if (!fontsReady && !fontError) return null;
  return (
    <StoreProvider>
      <Screens />
    </StoreProvider>
  );
}
