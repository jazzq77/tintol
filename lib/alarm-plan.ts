// 앞으로 울릴 알림 계산 (순수 함수 — 실제 예약은 notifications.ts)
import { nextOccurrence, shiftISO } from './repeat-ops';
import { Event } from './types';
import { zonedToEpoch } from './zoned-time';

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

const ALL_DAY_TIME = '09:00'; // 종일 일정은 오전 9시를 기준으로 알림
const HORIZON_DAYS = 400; // 반복 일정을 펼치는 기간
const MAX_SCHEDULED = 60; // iOS는 앱당 64개까지만 예약됨 — 가까운 순으로 채우고 앱을 열 때마다 다시 채움

export interface PlannedAlarm {
  at: number;
  id: string;
  occ?: string;
  title: string;
  body: string;
}

// 앞으로 울릴 알림을 시각 순으로 계산. 반복 일정은 다음 회차들을 펼친다.
export function planAlarms(events: Event[], now: number, today: string, max = MAX_SCHEDULED): PlannedAlarm[] {
  const out: PlannedAlarm[] = [];
  const until = shiftISO(today, HORIZON_DAYS);
  for (const ev of events) {
    const offsets = ev.reminder
      .split(', ')
      .map((label) => ({ label, min: REMINDER_OFFSET_MINUTES[label] }))
      .filter((o) => o.min !== undefined);
    if (offsets.length === 0) continue;
    let occ = nextOccurrence(ev, shiftISO(today, -2)); // 다른 시간대 일정까지 포함하도록 이틀 전부터
    for (let n = 0; occ && occ <= until && n < max; n++) {
      const startAt = zonedToEpoch(occ, ev.allDay ? ALL_DAY_TIME : ev.start, ev.allDay ? undefined : ev.timezone);
      for (const o of offsets) {
        const at = startAt - o.min * 60000;
        if (!(at > now)) continue; // 지난 시각은 예약하지 않음
        const when = `${Number(occ.slice(5, 7))}월 ${Number(occ.slice(8, 10))}일 ${ev.allDay ? '종일' : ev.start}`;
        out.push({
          at,
          id: ev.id,
          occ: ev.repeat === '없음' ? undefined : occ,
          title: ev.title,
          body: [when, o.label, ev.location].filter(Boolean).join(' · '),
        });
      }
      occ = ev.repeat === '없음' ? null : nextOccurrence(ev, occ);
    }
  }
  return out.sort((a, b) => a.at - b.at).slice(0, max);
}
