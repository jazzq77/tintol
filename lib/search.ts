// 전체 일정 검색 (순수 함수) — 제목·장소·메모·캘린더 이름·날짜에서 찾는다
import { calendarLabel } from './calendars';
import { fullDate } from './date';
import { DayEvent } from './day-events';
import { nextOccurrence, shiftISO } from './repeat-ops';
import { repeatLabel } from './repeat';
import { Event, SharedCalendar } from './types';

export interface SearchHit extends DayEvent {
  date: string; // 보여줄 날짜 — 반복 일정은 오늘부터 가장 가까운 회차, 끝났으면 첫 회차
}
export interface SearchYear {
  title: string;
  data: SearchHit[];
}

const plain = (t: string) => t.normalize('NFC').toLowerCase().replace(/\s+/g, '');

// 띄어쓰기로 나눈 말이 모두 들어 있는 일정을 해마다 묶어 최근 해부터. 빈 검색어면 전체
export function searchEvents(events: Event[], query: string, today: string, cals: SharedCalendar[] = []): SearchYear[] {
  const words = query.split(/\s+/).map(plain).filter(Boolean);
  const hits: SearchHit[] = [];
  for (const event of events) {
    const occ = event.repeat === '없음' ? undefined : nextOccurrence(event, shiftISO(today, -1)) ?? nextOccurrence(event, shiftISO(event.date, -1)) ?? event.date;
    const date = occ ?? event.date;
    // 칸 사이에 줄바꿈을 두어 제목 끝과 장소 앞이 이어져 엉뚱하게 걸리지 않게 한다
    const text = [event.title, event.location, event.memo, calendarLabel(event.calendarId, cals), fullDate(date), fullDate(event.date), date, repeatLabel(event)].map((x) => plain(x ?? '')).join('\n');
    if (words.every((w) => text.includes(w))) hits.push({ key: event.id, event, occ, date });
  }
  hits.sort((a, b) => (a.date !== b.date ? (a.date < b.date ? 1 : -1) : a.event.start !== b.event.start ? (a.event.start < b.event.start ? -1 : 1) : a.key < b.key ? -1 : 1));
  const years: SearchYear[] = [];
  for (const h of hits) {
    const title = `${h.date.slice(0, 4)}년`;
    if (years[years.length - 1]?.title !== title) years.push({ title, data: [] });
    years[years.length - 1].data.push(h);
  }
  return years;
}
