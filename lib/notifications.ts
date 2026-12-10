// 로컬 알림 모듈 — 저장된 reminder 라벨로 이벤트 시작 시각 기준 오프셋 알림 예약
// 스펙 규칙 반영: 알림 권한이 꺼져 있어도 저장은 가능(SCR-02) — 권한 거부 시 예약만 건너뜀
// 웹은 로컬 알림 미지원 → no-op (웹 빌드·e2e에 영향 없음)
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { Event } from './types';

// 알림 라벨 → 분 오프셋 (이벤트 시작 전)
export const REMINDER_OFFSET_MINUTES: Record<string, number> = {
  '정시': 0,
  '10분 전': 10,
  '30분 전': 30,
  '1시간 전': 60,
  '2시간 전': 120,
  '하루 전': 1440,
  '이틀 전': 2880,
  '1주 전': 10080,
};

// 포그라운드에서도 알림 표시
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

// eventId → 예약된 알림 id들 (재예약 시 취소용)
const scheduled: Record<string, string[]> = {};

export async function ensurePermissions(): Promise<boolean> {
  const cur = await Notifications.getPermissionsAsync();
  if (cur.granted) return true;
  const req = await Notifications.requestPermissionsAsync();
  return req.granted;
}

// 이벤트 목록 전체를 다시 예약 — 기존 예약 취소 후 미래 알림만 재등록
// events 변경(추가/수정/삭제/복원)마다 스토어에서 호출
export async function rescheduleAll(events: Event[]): Promise<void> {
  if (Platform.OS === 'web') return; // 웹은 로컬 알림 없음
  for (const ids of Object.values(scheduled)) {
    for (const id of ids) {
      await Notifications.cancelScheduledNotificationAsync(id).catch(() => {});
    }
  }
  for (const k of Object.keys(scheduled)) delete scheduled[k];

  const granted = await ensurePermissions();
  if (!granted) return; // 권한 없음 → 예약 생략 (저장 자체는 가능)

  let budget = 60; // Android 예약 한도 보호
  const now = Date.now();
  for (const ev of events) {
    if (budget <= 0) break;
    const labels = ev.reminder === '없음' ? [] : ev.reminder.split(', ');
    for (const label of labels) {
      const off = REMINDER_OFFSET_MINUTES[label];
      if (off === undefined) continue;
      const startAt = new Date(`${ev.date}T${ev.start}:00`);
      const fireAt = startAt.getTime() - off * 60000;
      if (!Number.isFinite(fireAt) || fireAt <= now) continue; // 과거 시각은 예약하지 않음
      const id = await Notifications.scheduleNotificationAsync({
        content: { title: ev.title, body: `${ev.date} ${ev.start} · ${label}` },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(fireAt) },
      });
      (scheduled[ev.id] ??= []).push(id);
      if (--budget <= 0) break;
    }
  }
}
