// 개발 전용 시드 헬퍼 — 구형(마이그레이션 전) 데이터를 저장소에 심어
// calendarId 마이그레이션 로직을 실제 앱에서 검증하게 한다. __DEV__에서만 사용.
//
// 실제 키·스키마 기준 (lib/event-storage.ts / lib/calendar-storage.ts):
// - 이벤트 키: 'oneaday:events:v1' — 구형 항목은 calendarId 없이 calendar(이름 문자열)만 가짐
// - 캘린더 키: 'oneaday:shared-calendars:v1' — 구형 항목은 id 없이 name/members/role만 가짐
// 읽기 시점에 sanitize가 id를 파생하고, migrateLegacyCalendarName이 이름→id를 매핑한다.
import AsyncStorage from '@react-native-async-storage/async-storage';

export const EVENTS_KEY = 'oneaday:events:v1';
export const CALENDARS_KEY = 'oneaday:shared-calendars:v1';
export const HISTORIES_KEY = 'oneaday:histories:v1';
export const RECENT_LOCATIONS_KEY = 'oneaday:recent-locations:v1';

const ALL_KEYS = [EVENTS_KEY, CALENDARS_KEY, HISTORIES_KEY, RECENT_LOCATIONS_KEY];

// 구형(레거시) 데이터 — 마이그레이션이 처리하는 케이스 전부 포함
// 캘린더: id 없는 구형 1건 + 동명 2건(한 건은 id 있음, 한 건은 id 없음) + 별도 캘린더
// 이벤트: ① 정상 이름 매칭(공유·X) ② 풀네임 매칭 ③ 동명 캘린더(첫 번째로 결정적 매핑)
//         ④ 모르는 이름 → 개인 폴백 ⑤ 개인 ⑥ 종일+구형 시간대('서울') ⑦ 손상 항목(id 누락 → 폐기)
export const legacyFixture = {
  calendars: [
    { name: '가족 캘린더', members: 3, role: '소유자' }, // id 없음 → 'cal-가족 캘린더' 파생
    { id: 'cal-team-gajung', name: '가족 캘린더', members: 2, role: '편집자' }, // 동명 + id 있음
    { id: 'cal-work', name: '회사 캘린더', members: 6, role: '편집자' },
  ],
  events: [
    {
      id: 'e-legacy-1',
      title: '가족 캘린더 일정(구형·공유·X)',
      date: '2026-12-14',
      start: '09:00',
      end: '10:00',
      allDay: false,
      timezone: '서울',
      repeat: '없음',
      reminder: '없음',
      calendar: '공유·가족', // ① 짧은 이름 → 첫 번째 '가족 캘린더'
    },
    {
      id: 'e-legacy-2',
      title: '가족 캘린더 일정(구형·풀네임)',
      date: '2026-12-14',
      start: '11:00',
      end: '12:00',
      allDay: false,
      timezone: '서울',
      repeat: '없음',
      reminder: '없음',
      calendar: '가족 캘린더', // ② 풀네임 매칭
    },
    {
      id: 'e-legacy-3',
      title: '회사 캘린더 일정(구형)',
      date: '2026-12-14',
      start: '14:00',
      end: '15:00',
      allDay: false,
      timezone: '서울',
      repeat: '없음',
      reminder: '없음',
      calendar: '회사 캘린더', // ③ 고유 이름 매칭 → cal-work
    },
    {
      id: 'e-legacy-4',
      title: '사라진 캘린더 일정(구형)',
      date: '2026-12-14',
      start: '16:00',
      end: '17:00',
      allDay: false,
      timezone: '서울',
      repeat: '없음',
      reminder: '없음',
      calendar: '공유·없는캘', // ④ 모르는 이름 → 개인 폴백(폐기 없음)
    },
    {
      id: 'e-legacy-5',
      title: '종일 개인 일정(구형)',
      date: '2026-12-14',
      start: '09:00',
      end: '10:00',
      allDay: true,
      timezone: '서울',
      repeat: '없음',
      reminder: '없음',
      calendar: '개인', // ⑤ 개인 → personal
    },
    { id: '', title: '손상 항목', date: '2026-12-14' }, // ⑦ sanitize에서 폐기
  ],
};

// 저장소에 구형 데이터 심기 — 이후 앱 재시작(웹은 새로고침)하면 하이드레이션 체인이 마이그레이션 수행
export async function seedLegacyFixture(): Promise<void> {
  await AsyncStorage.setItem(CALENDARS_KEY, JSON.stringify(legacyFixture.calendars));
  await AsyncStorage.setItem(EVENTS_KEY, JSON.stringify(legacyFixture.events));
}

// 저장소 전체 초기화 — 앱 재시작 시 시드 데이터로 다시 시작
export async function clearOneadayStorage(): Promise<void> {
  await AsyncStorage.multiRemove(ALL_KEYS);
}

// 마이그레이션 결과 확인용 — 콘솔에서 현재 저장값 덤프 (웹 DevTools 등)
export async function dumpOneadayStorage(): Promise<void> {
  for (const k of ALL_KEYS) {
    const raw = await AsyncStorage.getItem(k);
    console.log(`[oneaday] ${k} =`, raw ? raw : '(없음)');
  }
}
