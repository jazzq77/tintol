// 로컬 알림 모듈 — 저장된 reminder 라벨로 일정 시작 시각 기준 알림을 기기에 예약 (서버 불필요)
// 알림 권한이 꺼져 있어도 저장은 가능 — 예약만 건너뜀. 웹은 로컬 알림 미지원 → no-op
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { planAlarms } from './alarm-plan';
import { todayISO } from './date';
import { Event } from './types';

const CHANNEL_ID = 'reminders';

if (Platform.OS !== 'web') {
  // 앱을 보고 있을 때도 알림 표시
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

export async function ensurePermissions(): Promise<boolean> {
  if (Platform.OS === 'android') {
    // 안드로이드 13+는 채널이 있어야 권한 창이 뜬다
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: '일정 알림',
      importance: Notifications.AndroidImportance.HIGH,
    });
  }
  const cur = await Notifications.getPermissionsAsync();
  if (cur.granted) return true;
  if (!cur.canAskAgain) return false;
  return (await Notifications.requestPermissionsAsync()).granted;
}

async function apply(events: Event[]): Promise<void> {
  // 기기에 남아 있는 예약을 모두 지우고 다시 만든다 (앱을 재시작해도 중복 알림이 생기지 않음)
  await Notifications.cancelAllScheduledNotificationsAsync();
  const plan = planAlarms(events, Date.now(), todayISO());
  if (plan.length === 0) return; // 알림 있는 일정이 없으면 권한도 묻지 않음
  if (!(await ensurePermissions())) return;
  for (const a of plan) {
    await Notifications.scheduleNotificationAsync({
      content: { title: a.title, body: a.body, sound: true, data: { id: a.id, ...(a.occ ? { occ: a.occ } : {}) } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: a.at, channelId: CHANNEL_ID },
    });
  }
}

// 일정이 바뀔 때마다 호출. 예약이 겹쳐 실행되지 않게 순서대로 처리하고, 밀린 요청은 마지막 것만 실행
let running = false;
let pending: Event[] | null = null;
export async function rescheduleAll(events: Event[]): Promise<void> {
  if (Platform.OS === 'web') return;
  pending = events;
  if (running) return;
  running = true;
  try {
    while (pending) {
      const next: Event[] = pending;
      pending = null;
      await apply(next);
    }
  } catch (e) {
    console.warn('[tintol] 알림 예약 실패:', e);
  } finally {
    running = false;
  }
}
