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

// 같은 월·일을 해마다 모은다. dir=-1: 1~10년 전, dir=1: 1~10년 후
export function sameDayAcrossYears(events: Event[], iso: string, dir: -1 | 1): YearDay[] {
  const [y, m, d] = iso.split('-').map(Number);
  return Array.from({ length: DECADE }, (_, i) => {
    const year = y + dir * (i + 1);
    const exists = new Date(year, m, 0).getDate() >= d;
    const day = exists ? `${year}-${pad2(m)}-${pad2(d)}` : null;
    return { year, iso: day, label: `${i + 1}년 ${dir < 0 ? '전' : '후'}`, events: day ? eventsOn(events, day) : [] };
  });
}
