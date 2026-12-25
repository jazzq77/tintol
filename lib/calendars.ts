// 캘린더 헬퍼 — id 기준 조회·표시 라벨·색상·구형 데이터 마이그레이션
// 이벤트는 캘린더를 calendarId(안정 id)로 참조하고, 이름은 표시 시점에만 조회한다.
import { EVENT_COLORS } from './tokens';
import { Event, SharedCalendar } from './types';

// 개인 캘린더의 고정 id (시드·기본값·마이그레이션 폴백 공용)
export const PERSONAL_CAL_ID = 'personal';

// id → 표시 이름 (개인='개인', 공유=캘린더 이름, 사라진 id는 개인으로 폴백)
export function calendarLabel(id: string, cals: SharedCalendar[]): string {
  if (id === PERSONAL_CAL_ID) return '개인';
  const c = cals.find((x) => x.id === id);
  return c ? c.name : '개인';
}

// 일정 색상 번호 — 직접 고른 색, 없으면 캘린더 순서대로 정한 색
export function eventColor(ev: Pick<Event, 'color' | 'calendarId'>, cals: SharedCalendar[]): number {
  if (ev.color !== undefined) return ev.color;
  return ev.calendarId === PERSONAL_CAL_ID ? 0 : (cals.findIndex((x) => x.id === ev.calendarId) + 1) % EVENT_COLORS.length;
}

// 캘린더의 기본 색
export function calendarColor(id: string, cals: SharedCalendar[]): string {
  return EVENT_COLORS[eventColor({ calendarId: id }, cals)];
}

// 구형 저장 데이터 마이그레이션: 이벤트에 calendarId가 없고 이름만 있던 시절 값 매핑
// - '개인' → 개인 캘린더 id
// - '공유·X' 또는 캘린더 이름과 일치 → 해당 캘린더 id
// - 동명 캘린더가 여러 개면 저장 순서 기준 첫 번째(결정적 선택)
// - 모르는 이름이면 기본 캘린더(개인)로 폴백 — 이벤트는 절대 폐기하지 않는다
export function migrateLegacyCalendarName(legacy: string | undefined, cals: SharedCalendar[]): string {
  if (!legacy) return PERSONAL_CAL_ID;
  if (legacy === '개인') return PERSONAL_CAL_ID;
  const bare = legacy.startsWith('공유·') ? legacy.slice('공유·'.length) : legacy;
  const candidates = cals.filter(
    (c) => c.name === legacy || c.name === `${bare} 캘린더` || c.name === bare || c.name.replace(/ 캘린더$/, '') === bare
  );
  if (candidates.length > 0) return candidates[0].id;
  return PERSONAL_CAL_ID;
}
