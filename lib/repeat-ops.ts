// 반복 일정 회차 연산 — SCR-22 범위(이번만/이번 이후/전체)의 실제 적용 로직 (순수 함수, 저장소 독립)
// 모델: 반복 시리즈는 1개 레코드 + 제외 날짜(exDates). iCalendar의 EXDATE 방식.
//  - 이번만 수정: 이번 회차를 시리즈에서 제외(exDates 추가) + 새 단일 일정(반복 없음)으로 분리
//  - 이번만 삭제: 이번 회차만 exDates 추가 (시리즈는 유지)
//  - 이번 이후 삭제: repeatUntil을 이번 회차 전날로 설정 (시리즈 종료)
//  - 전체: 시리즈 레코드를 직접 수정/삭제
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

// 주어진 날짜의 "다음 반복 회차" (반복 규칙 기준). 없으면 null.
export function nextOccurrence(ev: Event, afterISO: string): string | null {
  if (ev.repeat === '없음') return null;
  // repeatUntil이 afterISO 이전이면 다음 회차 없음
  if (ev.repeatUntil && ev.repeatUntil <= afterISO) return null;
  let next: string;
  switch (ev.repeat) {
    case '매일':
      next = shiftISO(afterISO, 1);
      break;
    case '매주': {
      // 다음 주 같은 요일 (weekday 미지정이면 시작 요일)
      const start = new Date(`${ev.date}T00:00:00`);
      const wd = ev.weekday ?? start.getDay();
      const after = new Date(`${afterISO}T00:00:00`);
      const afterWd = after.getDay();
      const delta = (wd - afterWd + 7) % 7 || 7; // 같은 요일이면 다음 주
      next = shiftISO(afterISO, delta);
      break;
    }
    case '매월': {
      const d = new Date(`${afterISO}T00:00:00`);
      next = `${d.getFullYear()}-${pad(d.getMonth() + 2)}-${pad(d.getDate())}`;
      break;
    }
    case '매년': {
      const d = new Date(`${afterISO}T00:00:00`);
      next = `${d.getFullYear() + 1}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
      break;
    }
    default:
      return null;
  }
  if (ev.repeatUntil && next > ev.repeatUntil) return null;
  return next;
}

// 주어진 날짜가 이 시리즈의 실제 회차인지 (목록 전개용 — exDates·종료 조건 반영)
export function isOccurrenceOn(ev: Event, iso: string): boolean {
  if (ev.repeat === '없음') return ev.date === iso;
  if ((ev.exDates ?? []).includes(iso)) return false; // 이번만 삭제·분리로 제외된 회차
  if (iso < ev.date) return false; // 시작 회차 이전
  if (ev.repeatUntil && iso > ev.repeatUntil) return false; // 종료 조건 이후
  const d = new Date(`${iso}T00:00:00`);
  const base = new Date(`${ev.date}T00:00:00`);
  switch (ev.repeat) {
    case '매일':
      return true;
    case '매주': {
      const wd = ev.weekday ?? base.getDay();
      return d.getDay() === wd;
    }
    case '매월':
      return d.getDate() === base.getDate();
    case '매년':
      return d.getMonth() === base.getMonth() && d.getDate() === base.getDate();
    default:
      return false;
  }
}

export interface SeriesOpResult {
  series: Event | null; // 갱신된 시리즈 레코드 (null = 제거)
  splitSingle: Event | null; // 이번만 수정 시 새로 생성되는 단일 일정
  excludedDate: string | null; // 이번만 삭제 시 추가된 exDate
}

// updateEvent 적용 — scope 없으면 전체(시리즈) 수정. occDate = 회차 화면에서 넘어온 해당 회차 날짜
export function applyUpdate(orig: Event, patch: Partial<Omit<Event, 'id'>>, scope?: RepeatScope, newId?: string, occDate?: string): SeriesOpResult {
  if (!scope || scope === 'ALL' || orig.repeat === '없음') {
    return { series: { ...orig, ...patch }, splitSingle: null, excludedDate: null };
  }
  if (scope === 'THIS_AND_AFTER') {
    // 이번 회차 포함 이후 전부 변경 = 시리즈 전체 변경 (시리즈가 이번 회차에서 시작하므로 동치)
    return { series: { ...orig, ...patch }, splitSingle: null, excludedDate: null };
  }
  // THIS_ONLY: 이번 회차를 시리즈에서 제외 + 변경값을 가진 단일 일정 생성 (분리 날짜 = 해당 회차)
  const anchor = occDate ?? orig.date;
  const single: Omit<Event, 'id'> = {
    ...orig,
    ...patch,
    date: anchor,
    repeat: '없음',
    weekday: undefined,
    repeatUntil: undefined,
    exDates: undefined,
  };
  return {
    series: { ...orig, exDates: [...(orig.exDates ?? []), anchor] },
    splitSingle: { ...single, id: newId ?? `e-${Date.now()}-one` },
    excludedDate: null,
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
    return { series: { ...orig, repeatUntil: shiftISO(anchor, -1) }, splitSingle: null, excludedDate: null };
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
  if (events.some((ev) => ev.id === lastDeleted.event.id)) return events;
  return [...events, lastDeleted.event];
}
