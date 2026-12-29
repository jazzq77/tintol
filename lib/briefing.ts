// 곤충을 눌렀을 때 알려주는 내용 — 곧 시작하거나 진행 중인 약속, 오늘 약속, 다음 약속 (순수 함수)
import { shiftISO, toISO } from './date';
import { DayEvent, eventsOn } from './day-events';
import { daysBetween, nextOccurrence, spanDays } from './repeat-ops';
import { Event } from './types';
import { zonedToEpoch } from './zoned-time';

export type BriefState = 'now' | 'soon' | 'later' | 'allDay' | 'done';
export interface BriefItem {
  d: DayEvent;
  state: BriefState;
  when: string; // '25분 뒤', '진행 중', '내일 00:30' 등
}
export interface Briefing {
  urgent: BriefItem[]; // 진행 중이거나 두 시간 안에 시작
  rest: BriefItem[]; // 오늘의 나머지 (끝난 약속은 맨 뒤)
  next: { d: DayEvent; when: string } | null; // 오늘 남은 약속이 없을 때만
}

export const SOON_MINUTES = 120;

export function untilText(min: number): string {
  if (min < 1) return '곧 시작';
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${[h && `${h}시간`, m && `${m}분`].filter(Boolean).join(' ')} 뒤`;
}

function dayText(today: string, iso: string): string {
  const n = daysBetween(today, iso);
  return n === 1 ? '내일' : n === 2 ? '모레' : `${Number(iso.slice(5, 7))}월 ${Number(iso.slice(8, 10))}일`;
}

export function briefing(events: Event[], now: Date): Briefing {
  const today = toISO(now);
  const at = now.getTime();
  const out: Briefing = { urgent: [], rest: [], next: null };
  const done: BriefItem[] = [];

  const span = (d: DayEvent) => {
    const e = d.event;
    const from = d.occ ?? e.date;
    return { start: zonedToEpoch(from, e.start, e.timezone), end: zonedToEpoch(shiftISO(from, spanDays(e)), e.end, e.timezone) };
  };

  for (const d of eventsOn(events, today)) {
    if (d.event.allDay) {
      out.rest.push({ d, state: 'allDay', when: '종일' });
      continue;
    }
    const { start, end } = span(d);
    const min = Math.ceil((start - at) / 60000);
    if (start <= at && at < end) out.urgent.push({ d, state: 'now', when: '진행 중' });
    else if (start <= at) done.push({ d, state: 'done', when: '끝남' });
    else if (min <= SOON_MINUTES) out.urgent.push({ d, state: 'soon', when: untilText(min) });
    else out.rest.push({ d, state: 'later', when: d.event.start });
  }
  // 밤늦게는 자정을 넘긴 약속도 곧 시작할 수 있다
  const tomorrow = shiftISO(today, 1);
  for (const d of eventsOn(events, tomorrow)) {
    if (d.event.allDay || (d.occ ?? d.event.date) !== tomorrow) continue;
    const min = Math.ceil((span(d).start - at) / 60000);
    if (min > 0 && min <= SOON_MINUTES) out.urgent.push({ d, state: 'soon', when: untilText(min) });
  }
  out.urgent.sort((a, b) => span(a.d).start - span(b.d).start);

  if (!out.urgent.length && !out.rest.length) {
    let best: { d: DayEvent; iso: string } | null = null;
    for (const event of events) {
      const iso = nextOccurrence(event, today);
      if (!iso || (best && (iso > best.iso || (iso === best.iso && event.start >= best.d.event.start)))) continue;
      best = { iso, d: event.repeat === '없음' ? { key: event.id, event } : { key: `${event.id}@${iso}`, event, occ: iso } };
    }
    if (best) out.next = { d: best.d, when: `${dayText(today, best.iso)}${best.d.event.allDay ? '' : ` ${best.d.event.start}`}` };
  }
  out.rest.push(...done);
  return out;
}

// 인사 다음에 잠깐 띄우는 한 줄 — 임박한 약속, 없으면 오늘 남은 첫 약속
export function briefLine({ urgent, rest }: Briefing): string | null {
  const first = urgent[0] ?? rest.find((i) => i.state !== 'done');
  if (!first) return null;
  const left = urgent.length + rest.filter((i) => i.state !== 'done').length;
  const when = first.state === 'now' ? '지금' : first.state === 'allDay' ? '오늘' : first.when;
  return `${when} ${first.d.event.title}${left > 1 ? ` 외 ${left - 1}개` : ''}`;
}
