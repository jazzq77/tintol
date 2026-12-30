// 날짜별 일정 조회 — 오늘·캘린더·10년 화면 공용
import { pad2 } from './date';
import { occurrenceCovering } from './repeat-ops';
import { Event } from './types';

export interface DayEvent {
  key: string;
  event: Event; // 저장된 원본
  occ?: string; // 반복 일정이면 해당 회차의 시작일
}

export function eventsOn(events: Event[], iso: string): DayEvent[] {
  const out: DayEvent[] = [];
  for (const event of events) {
    if (event.date > iso) continue;
    const start = occurrenceCovering(event, iso);
    if (!start) continue;
    out.push(event.repeat === '없음' ? { key: event.id, event } : { key: `${event.id}@${start}`, event, occ: start });
  }
  return out.sort((a, b) => {
    if (a.event.allDay !== b.event.allDay) return a.event.allDay ? -1 : 1; // 종일 먼저
    if (a.event.start !== b.event.start) return a.event.start < b.event.start ? -1 : 1;
    return a.key < b.key ? -1 : 1;
  });
}

export interface YearDay {
  year: number;
  iso: string | null; // 그 해에 없는 날짜(2월 29일)는 null
  label: string;
  events: DayEvent[];
}

export const DECADE = 10;

const agoLabel = (n: number) => (n === 0 ? '올해' : n > 0 ? `${n}년 전` : `${-n}년 뒤`);

// 해마다 같은 월·일의 일정 10년치 (최근 해가 먼저). 고른 날이 최근 10년 안이면 올해까지, 더 먼 날이면 그 해까지
export function decadeOf(events: Event[], iso: string, today = iso): YearDay[] {
  const [y, m, d] = iso.split('-').map(Number);
  const now = Number(today.slice(0, 4));
  const top = y > now || y <= now - DECADE ? y : now;
  return Array.from({ length: DECADE }, (_, i) => {
    const year = top - i;
    const exists = new Date(year, m, 0).getDate() >= d;
    const day = exists ? `${year}-${pad2(m)}-${pad2(d)}` : null;
    return { year, iso: day, label: agoLabel(now - year), events: day ? eventsOn(events, day) : [] };
  });
}
