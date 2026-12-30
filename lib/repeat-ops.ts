// 반복 일정 회차 연산 — SCR-22 범위(이번만/이번 이후/전체)의 실제 적용 로직 (순수 함수, 저장소 독립)
// 모델: 반복 시리즈는 1개 레코드 + 제외 날짜(exDates). iCalendar의 EXDATE 방식.
//  - 이번만 수정: 이번 회차를 시리즈에서 제외(exDates 추가) + 새 단일 일정(반복 없음)으로 분리
//  - 이번만 삭제: 이번 회차만 exDates 추가 (시리즈는 유지)
//  - 이번 이후 삭제: repeatUntil을 이번 회차 전날로 설정 (시리즈 종료)
//  - 전체: 시리즈 레코드를 직접 수정/삭제
import { lunarOf, solarOf } from './lunar';
import { Event, RepeatScope } from './types';

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

export function shiftISO(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00`);
  d.setDate(d.getDate() + days);
  const p = pad;
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

// 두 날짜의 일수 차이 (b - a) — UTC 기준 계산이라 서머타임 영향 없음
export function daysBetween(a: string, b: string): number {
  const utc = (iso: string) => Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)));
  return Math.round((utc(b) - utc(a)) / 86400000);
}

// 일정이 걸친 추가 일수 (하루짜리 = 0)
export function spanDays(ev: Pick<Event, 'date' | 'endDate'>): number {
  return ev.endDate && ev.endDate > ev.date ? daysBetween(ev.date, ev.endDate) : 0;
}

// 달력 기준이 결과에 영향을 주는 반복인지 (매일·매주는 양력·음력이 같다)
export function isLunar(ev: Pick<Event, 'repeat' | 'repeatCal'>): boolean {
  return ev.repeatCal === 'lunar' && (ev.repeat === '매월' || ev.repeat === '매년');
}

// 몇 개월마다 반복하는지 (임의선택이 아니면 1)
const everyOf = (ev: Pick<Event, 'repeat' | 'repeatEvery'>) => (ev.repeat === '매월' ? ev.repeatEvery ?? 1 : 1);
const solarMonth = (iso: string) => Number(iso.slice(0, 4)) * 12 + Number(iso.slice(5, 7)) - 1;

// 몇 개월마다 반복의 n번째 간격에 해당하는 날짜. 31일처럼 그 달에 없는 날은 말일로 맞춘다
function everyNth(ev: Event, n: number): string | null {
  const step = n * everyOf(ev);
  if (isLunar(ev)) {
    const b = lunarOf(ev.date);
    if (!b) return null;
    const at = b.y * 12 + b.m - 1 + step;
    return n === 0 ? ev.date : solarOf(Math.floor(at / 12), (at % 12) + 1, b.d);
  }
  const at = solarMonth(ev.date) + step;
  const last = new Date(Math.floor(at / 12), (at % 12) + 1, 0).getDate();
  return `${Math.floor(at / 12)}-${pad((at % 12) + 1)}-${pad(Math.min(Number(ev.date.slice(8)), last))}`;
}

// 음력 반복 회차인지 — 매년은 평달만, 30일이 없는 작은달은 그믐(29일)으로 본다
function isLunarOccurrence(ev: Event, iso: string): boolean {
  if (iso === ev.date) return true;
  const base = lunarOf(ev.date);
  const l = lunarOf(iso);
  if (!base || !l) return false;
  if (l.d !== base.d && !(l.last && base.d > l.d)) return false;
  return ev.repeat === '매월' || (l.m === base.m && !l.leap);
}

// 주어진 날짜 이후의 다음 회차 (afterISO 제외). 없으면 null.
// 매월 31일·2월 29일처럼 없는 날짜는 건너뛴다 (윤년 간격 최대 8년까지 탐색)
export function nextOccurrence(ev: Event, afterISO: string): string | null {
  if (ev.repeat === '없음') return ev.date > afterISO ? ev.date : null;
  if (everyOf(ev) > 1) {
    if (afterISO < ev.date) afterISO = shiftISO(ev.date, -1);
    const start = Math.max(0, Math.floor((solarMonth(afterISO) - solarMonth(ev.date)) / everyOf(ev)) - 1);
    for (let n = start; n < start + 60; n++) {
      const iso = everyNth(ev, n);
      if (!iso || (ev.repeatUntil && iso > ev.repeatUntil)) return null;
      if (iso > afterISO && isOccurrenceOn(ev, iso)) return iso;
    }
    return null;
  }
  if (ev.repeat === '매년' && isLunar(ev)) {
    if (afterISO < ev.date && isOccurrenceOn(ev, ev.date)) return ev.date;
    const base = lunarOf(ev.date);
    const from = lunarOf(afterISO < ev.date ? ev.date : afterISO);
    if (!base || !from) return null;
    for (let y = from.y; y <= from.y + 8; y++) {
      const iso = solarOf(y, base.m, base.d);
      if (!iso) return null;
      if (iso > afterISO && isOccurrenceOn(ev, iso)) return iso;
    }
    return null;
  }
  if (ev.repeat === '매년') {
    // 해마다 한 번뿐이라 날짜를 훑지 않고 연도만 올린다
    const from = Math.max(Number(ev.date.slice(0, 4)), Number(afterISO.slice(0, 4)));
    for (let y = from; y <= from + 8; y++) {
      const iso = `${y}${ev.date.slice(4)}`;
      if (iso <= afterISO) continue;
      if (ev.repeatUntil && iso > ev.repeatUntil) return null;
      if (shiftISO(iso, 0) === iso && isOccurrenceOn(ev, iso)) return iso; // 2월 29일이 없는 해는 건너뜀
    }
    return null;
  }
  let iso = afterISO < ev.date ? ev.date : shiftISO(afterISO, 1);
  for (let i = 0; i < 400; i++) {
    if (ev.repeatUntil && iso > ev.repeatUntil) return null;
    if (isOccurrenceOn(ev, iso)) return iso;
    iso = shiftISO(iso, 1);
  }
  return null;
}

// 주어진 날짜가 이 시리즈의 실제 회차인지 (목록 전개용 — exDates·종료 조건 반영)
export function isOccurrenceOn(ev: Event, iso: string): boolean {
  if (ev.repeat === '없음') return ev.date === iso;
  if ((ev.exDates ?? []).includes(iso)) return false; // 이번만 삭제·분리로 제외된 회차
  if (iso < ev.date) return false; // 시작 회차 이전
  if (ev.repeatUntil && iso > ev.repeatUntil) return false; // 종료 조건 이후
  const every = everyOf(ev);
  if (every > 1) {
    const base = isLunar(ev) ? lunarOf(ev.date) : null;
    const at = base && lunarOf(iso);
    const months = at && base ? (at.y - base.y) * 12 + at.m - base.m : solarMonth(iso) - solarMonth(ev.date);
    return months % every === 0 && everyNth(ev, months / every) === iso;
  }
  if (isLunar(ev)) return isLunarOccurrence(ev, iso);
  const d = new Date(`${iso}T00:00:00`);
  const base = new Date(`${ev.date}T00:00:00`);
  switch (ev.repeat) {
    case '매일':
      return true;
    case '매주': {
      const wd = ev.weekday ?? base.getDay();
      return d.getDay() === wd;
    }
    case '매주 월요일': // 구형 규칙값
      return d.getDay() === 1;
    case '매월':
      return d.getDate() === base.getDate();
    case '매년':
      return d.getMonth() === base.getMonth() && d.getDate() === base.getDate();
    default:
      return false;
  }
}

// iso 날짜에 보여야 하는 회차의 시작일. 여러 날에 걸친 일정은 중간 날짜에서도 찾는다. 없으면 null.
export function occurrenceCovering(ev: Event, iso: string): string | null {
  // 대부분의 일정이 여기 해당 — 10년치를 훑어도 빠르도록 문자열 비교만 한다
  if (ev.repeat === '없음') return ev.date === iso || (ev.date < iso && !!ev.endDate && iso <= ev.endDate) ? ev.date : null;
  const span = spanDays(ev);
  for (let k = 0; k <= Math.min(span, 366); k++) {
    const start = k === 0 ? iso : shiftISO(iso, -k);
    if (isOccurrenceOn(ev, start)) return start;
  }
  return null;
}

// 제외된 회차까지 포함해 센 n번째 회차(0 = 첫 회차)의 날짜
export function nthOccurrence(ev: Event, n: number): string | null {
  const plain: Event = { ...ev, exDates: undefined, repeatUntil: undefined };
  let iso: string | null = nextOccurrence(plain, shiftISO(ev.date, -1));
  for (let i = 0; i < n && iso; i++) iso = nextOccurrence(plain, iso);
  return iso;
}

// 회차 날짜가 시리즈의 몇 번째인지 (0부터)
export function occurrenceIndex(ev: Event, iso: string): number {
  const plain: Event = { ...ev, exDates: undefined, repeatUntil: undefined };
  let n = 0;
  for (let cur = nextOccurrence(plain, shiftISO(ev.date, -1)); cur && cur < iso; cur = nextOccurrence(plain, cur)) n++;
  return n;
}

// 횟수로 끝나는 반복이면 마지막 회차 날짜를 종료일로 채운다 — 조회·알림은 repeatUntil만 보면 된다
export function withCountEnd<T extends Event>(ev: T): T {
  if (ev.repeat === '없음') return { ...ev, repeatCal: undefined, repeatEvery: undefined, repeatCount: undefined, repeatUntil: undefined };
  if (!ev.repeatCount) return ev;
  return { ...ev, repeatUntil: nthOccurrence(ev, ev.repeatCount - 1) ?? undefined };
}

// 양력↔음력 기준을 바꿀 때 — 보고 있던 회차의 날짜(음력 또는 양력 월·일)를 첫 회차가 있던 해·달로 옮긴다
function rebase(ev: Event, seriesStart: string, seen: string): string {
  if (isLunar(ev)) {
    const s = lunarOf(seriesStart);
    const t = lunarOf(seen);
    if (!s || !t) return seriesStart;
    return solarOf(s.y, ev.repeat === '매년' ? t.m : s.m, t.d) ?? seriesStart;
  }
  const iso = ev.repeat === '매년' ? `${seriesStart.slice(0, 4)}${seen.slice(4)}` : `${seriesStart.slice(0, 7)}${seen.slice(7)}`;
  return shiftISO(iso, 0) === iso ? iso : seriesStart;
}

export interface SeriesOpResult {
  series: Event | null; // 갱신된 시리즈 레코드 (null = 제거)
  splitSingle: Event | null; // 이번만 수정 시 새로 생성되는 단일 일정
  excludedDate: string | null; // 이번만 삭제 시 추가된 exDate
}

// updateEvent 적용 — scope 없으면 전체(시리즈) 수정. occDate = 편집한 회차의 날짜.
// 편집 화면은 회차 날짜를 기준으로 보여주므로 patch.date도 회차 기준이다.
export function applyUpdate(orig: Event, patch: Partial<Omit<Event, 'id'>>, scope?: RepeatScope, newId?: string, occDate?: string): SeriesOpResult {
  const none = { splitSingle: null, excludedDate: null };
  if (orig.repeat === '없음') return { series: withCountEnd({ ...orig, ...patch }), ...none };
  const anchor = occDate ?? orig.date;
  const newDate = patch.date ?? anchor;
  const newEnd = patch.endDate ?? shiftISO(newDate, spanDays(orig));
  const delta = daysBetween(anchor, newDate); // 회차를 며칠 옮겼는지

  if (scope === 'THIS_ONLY') {
    // 이번 회차를 시리즈에서 제외 + 변경값을 가진 단일 일정 생성
    return {
      series: { ...orig, exDates: [...(orig.exDates ?? []), anchor] },
      splitSingle: {
        ...orig,
        ...patch,
        date: newDate,
        endDate: newEnd,
        repeat: '없음',
        weekday: undefined,
        repeatUntil: undefined,
        repeatCal: undefined,
        repeatEvery: undefined,
        repeatCount: undefined,
        exDates: undefined,
        id: newId ?? `e-${Date.now()}-one`,
      },
      excludedDate: null,
    };
  }
  const shifted = (list?: string[]) => (list && delta !== 0 ? list.map((d) => shiftISO(d, delta)) : list);
  if (scope === 'THIS_AND_AFTER' && anchor > orig.date) {
    // 지난 회차는 그대로 두고 전날로 끝낸 뒤, 이번 회차부터 새 시리즈를 시작한다
    const sameRule = (patch.repeat ?? orig.repeat) === orig.repeat && isLunar({ ...orig, ...patch }) === isLunar(orig) && everyOf({ ...orig, ...patch }) === everyOf(orig);
    const count = 'repeatCount' in patch ? patch.repeatCount : orig.repeatCount;
    return {
      series: { ...orig, repeatCount: undefined, repeatUntil: shiftISO(anchor, -1) },
      splitSingle: withCountEnd({
        ...orig,
        ...patch,
        date: newDate,
        endDate: newEnd,
        exDates: shifted((orig.exDates ?? []).filter((d) => d >= anchor)),
        repeatCount: count && sameRule ? Math.max(1, count - occurrenceIndex(orig, anchor)) : count, // 이미 지난 횟수를 뺀다
        id: newId ?? `e-${Date.now()}-after`,
      }),
      excludedDate: null,
    };
  }
  // 전체 — 회차를 옮긴 만큼 시리즈 시작일도 옮긴다. 반복을 없애면 보고 있던 회차만 남는다.
  const merged = { ...orig, ...patch };
  const date =
    patch.repeat === '없음' ? newDate : isLunar(merged) !== isLunar(orig) ? rebase(merged, orig.date, newDate) : shiftISO(orig.date, delta);
  return {
    series: withCountEnd({ ...merged, date, endDate: shiftISO(date, daysBetween(newDate, newEnd)), exDates: shifted(orig.exDates) }),
    ...none,
  };
}

// deleteEvent 적용 — scope 없으면 전체 삭제. occDate = 삭제 대상 회차(기본 시리즈 시작일)
export function applyDelete(orig: Event, scope?: RepeatScope, occDate?: string): SeriesOpResult {
  if (!scope || scope === 'ALL' || orig.repeat === '없음') {
    return { series: null, splitSingle: null, excludedDate: null };
  }
  const anchor = occDate ?? orig.date;
  if (scope === 'THIS_AND_AFTER') {
    // 앵커 회차 전날로 시리즈 종료 → 이번 회차부터 모든 회차 삭제
    return { series: { ...orig, repeatCount: undefined, repeatUntil: shiftISO(anchor, -1) }, splitSingle: null, excludedDate: null };
  }
  // THIS_ONLY: 앵커 회차만 제외
  return { series: orig, splitSingle: null, excludedDate: anchor };
}

// 실행취소용 — 삭제로 인해 사라진 "것"을 복원 (exDate 제거 또는 시리즈 재삽입)
export function applyUndo(events: Event[], lastDeleted: { event: Event; excludedDate?: string; wasExdateOnly?: boolean }): Event[] {
  if (lastDeleted.excludedDate) {
    // 이번만 삭제였던 경우: 시리즈는 살아있고 exDate만 제거
    return events.map((ev) =>
      ev.id === lastDeleted.event.id
        ? { ...ev, exDates: (ev.exDates ?? []).filter((d) => d !== lastDeleted.excludedDate) }
        : ev
    );
  }
  // 시리즈/단일 삭제였던 경우: 레코드 재삽입 (이번만 수정으로 분리된 단일 일정 포함)
  // 이번 이후 삭제였던 경우: 줄어든 시리즈를 삭제 전 상태로 되돌림
  if (events.some((ev) => ev.id === lastDeleted.event.id)) {
    return events.map((ev) => (ev.id === lastDeleted.event.id ? lastDeleted.event : ev));
  }
  return [...events, lastDeleted.event];
}
