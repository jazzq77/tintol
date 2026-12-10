// 이벤트 저장 모듈 — AsyncStorage 영구 저장 (앱 재시작 후에도 유지)
// 키: v1 접두 버전 관리. 읽기는 try/catch로 JSON 파싱 실패·구조 오류 시 빈 목록 폴백.
// calendarId 리팩터링: 저장 데이터에 calendarId가 없고 이름(calendar)만 있던 구형 항목은
// 공유 캘린더 목록을 보고 id로 마이그레이션한다(모르는 이름 → 개인 폴백, 이벤트는 절대 폐기 안 함).
// 웹에서는 AsyncStorage가 localStorage로 매핑됨.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Event, RepeatRule, SharedCalendar } from './types';
import { PERSONAL_CAL_ID, migrateLegacyCalendarName } from './calendars';

const KEY = 'oneaday:events:v1';

// 저장된 데이터의 필수 필드를 검증해 손상 항목 제거 (필드 일부 누락은 기본값으로 보정)
function sanitize(raw: unknown, cals: SharedCalendar[]): Event | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== 'string' || !r.id.trim() || typeof r.title !== 'string' || !r.title || typeof r.date !== 'string') return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(r.date)) return null;
  // calendarId 복원: 신형(id)이면 검증 후 사용, 구형(이름만)이면 이름→id 마이그레이션
  let calendarId = PERSONAL_CAL_ID;
  if (typeof r.calendarId === 'string' && r.calendarId.trim()) {
    const valid = r.calendarId === PERSONAL_CAL_ID || cals.some((c) => c.id === r.calendarId);
    calendarId = valid ? r.calendarId : PERSONAL_CAL_ID; // 삭제된 캘린더 id → 개인 폴백
  } else {
    calendarId = migrateLegacyCalendarName(typeof r.calendar === 'string' ? r.calendar : undefined, cals);
  }
  return {
    id: r.id,
    title: r.title,
    date: r.date,
    start: typeof r.start === 'string' ? r.start : '09:00',
    end: typeof r.end === 'string' ? r.end : '10:00',
    allDay: r.allDay === true,
    timezone:
      typeof r.timezone === 'string'
        ? r.timezone === '서울'
          ? 'Asia/Seoul' // 구형 한국어 라벨 → IANA id 마이그레이션
          : r.timezone
        : 'Asia/Seoul',
    repeat: (typeof r.repeat === 'string' ? r.repeat : '없음') as RepeatRule,
    reminder: typeof r.reminder === 'string' ? r.reminder : '없음',
    calendarId,
    location: typeof r.location === 'string' ? r.location : undefined,
    memo: typeof r.memo === 'string' ? r.memo : undefined,
    endDate: typeof r.endDate === 'string' ? r.endDate : undefined,
    weekday: typeof r.weekday === 'number' ? r.weekday : undefined,
    repeatUntil: typeof r.repeatUntil === 'string' ? r.repeatUntil : undefined,
    exDates: Array.isArray(r.exDates) ? r.exDates.filter((x): x is string => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x)) : undefined,
  };
}

export async function loadEvents(cals: SharedCalendar[]): Promise<Event[]> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return []; // 저장된 값 없음 → 시드 사용
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return []; // 손상 데이터 폴백
    return parsed.map((x) => sanitize(x, cals)).filter((e): e is Event => e !== null);
  } catch {
    return []; // 파싱 실패·저장소 오류 → 시드 사용
  }
}

export async function saveEvents(list: Event[]): Promise<void> {
  try {
    await AsyncStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    // 저장 실패는 무시 — 세션 내 목록은 유지
  }
}

// 앱 첫 실행 판별: 저장된 이벤트가 아예 없으면 true (시드 사용), 있으면 false
export async function hasStoredEvents(): Promise<boolean> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    return raw !== null && JSON.parse(raw) !== null;
  } catch {
    return false;
  }
}
