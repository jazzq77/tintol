// 틴톨 날짜 유틸 — 스펙 문자열 규칙 (예: 2026년 12월 / 14일 월요일 / 2026.12.14 (월))
export const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'] as const;


export function toDate(iso: string): Date {
  return new Date(`${iso}T00:00:00`);
}

export function toISO(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

// 오늘 날짜 (기기 시간대 기준)
export function todayISO(): string {
  return toISO(new Date());
}

export function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function fullDate(iso: string): string {
  const d = toDate(iso);
  return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일 ${WEEKDAYS[d.getDay()]}요일`;
}

export function fieldDate(iso: string): string {
  const d = toDate(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}.${p(d.getMonth() + 1)}.${p(d.getDate())} (${WEEKDAYS[d.getDay()]})`;
}

// 날짜 이동 (주 단위 탐색용)
export function shiftISO(iso: string, days: number): string {
  const d = toDate(iso);
  d.setDate(d.getDate() + days);
  return toISO(d);
}

// 선택 날짜가 속한 주(일요일 시작)의 ISO 날짜 7개
export function weekOf(iso: string): string[] {
  const sunday = shiftISO(iso, -toDate(iso).getDay());
  return Array.from({ length: 7 }, (_, i) => shiftISO(sunday, i));
}

// 예: 12월 23일 수요일
export function dayLabel(iso: string): string {
  const d = toDate(iso);
  return `${d.getMonth() + 1}월 ${d.getDate()}일 ${WEEKDAYS[d.getDay()]}요일`;
}
