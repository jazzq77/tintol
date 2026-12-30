// 겹쳐 등록된 약속 찾기와 합치기 (순수 함수) — 설정의 '중복 일정 합치기'
import { toDate } from './date';
import { spanDays } from './repeat-ops';
import { Event } from './types';

const clean = (t?: string) => (t ?? '').replace(/\s+/g, ' ').trim();

// 제목·날짜·시각·반복이 모두 같으면 같은 약속으로 본다
function keyOf(e: Event): string {
  const repeat = e.repeat === '매주 월요일' ? '매주' : e.repeat;
  return [
    clean(e.title).toLowerCase(),
    e.date,
    spanDays(e),
    e.allDay ? '종일' : `${e.start}~${e.end}~${e.timezone}`,
    repeat,
    repeat === '매주' ? (e.weekday ?? toDate(e.date).getDay()) : '',
    repeat === '없음' ? '' : [e.repeatEvery ?? 1, e.repeatCal === 'lunar' ? '음력' : '', e.repeatUntil ?? ''].join('~'),
  ].join('\n');
}

export interface DuplicateGroup {
  list: Event[]; // 겹친 약속들 — 첫 번째를 남긴다
  merged: Event;
}

function merge(list: Event[]): Event {
  const [keep] = list;
  const reminders = [...new Set(list.flatMap((e) => (e.reminder === '없음' ? [] : e.reminder.split(', '))))];
  const memos = list.map((e) => e.memo?.trim()).filter((m): m is string => !!m);
  // 이번만 지운 회차는 겹친 약속 모두에서 지웠을 때만 지운 것으로 본다 — 합치면서 사라지는 약속이 없게
  const exDates = (keep.exDates ?? []).filter((d) => list.every((e) => e.exDates?.includes(d)));
  return {
    ...keep,
    reminder: reminders.join(', ') || '없음',
    location: list.map((e) => e.location).find((x) => clean(x)),
    memo: memos.filter((m, i) => !memos.some((o, j) => (j < i ? o.includes(m) : j > i && o !== m && o.includes(m)))).join('\n') || undefined,
    exDates: exDates.length ? exDates : undefined,
    sourceId: list.map((e) => e.sourceId).find(Boolean),
  };
}

export function findDuplicates(events: Event[]): DuplicateGroup[] {
  const same = new Map<string, Event[]>();
  for (const e of events) {
    const k = keyOf(e);
    same.set(k, [...(same.get(k) ?? []), e]);
  }
  const out: DuplicateGroup[] = [];
  for (const found of same.values()) {
    if (found.length < 2) continue;
    // 장소가 서로 다르게 적힌 약속은 다른 약속일 수 있어 합치지 않는다
    const places = [...new Set(found.map((e) => clean(e.location).toLowerCase()).filter(Boolean))];
    const sets = places.length < 2 ? [found] : places.map((p) => found.filter((e) => clean(e.location).toLowerCase() === p));
    for (const set of sets) {
      if (set.length < 2) continue;
      const list = [...set].sort((a, b) => Number(!!a.sourceId) - Number(!!b.sourceId)); // 직접 적은 약속을 남긴다
      out.push({ list, merged: merge(list) });
    }
  }
  return out;
}
