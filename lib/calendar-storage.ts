// 공유 캘린더 저장 모듈 — AsyncStorage 영구 저장 (앱 재시작 후에도 유지)
// 키: v1 접두 버전 관리. 읽기는 try/catch로 JSON 파싱 실패·구조 오류 시 빈 배열 폴백.
// 웹에서는 AsyncStorage가 localStorage로 매핑됨.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { CalendarRole, SharedCalendar } from './types';

const KEY = 'oneaday:shared-calendars:v1';

const ROLES: CalendarRole[] = ['소유자', '편집자', '보기 전용'];

// 항목 검증: 이름 누락 항목 폐기, 권한·인원수는 기본값 보정, id 누락 시 이름 기반 파생
function sanitizeEntry(raw: unknown): SharedCalendar | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  const name = typeof r.name === 'string' ? r.name.trim() : '';
  if (!name) return null;
  const role = ROLES.includes(r.role as CalendarRole) ? (r.role as CalendarRole) : '보기 전용';
  const membersRaw = typeof r.members === 'number' ? Math.round(r.members) : Number(r.members);
  const members = Number.isFinite(membersRaw) && membersRaw >= 1 ? Math.min(membersRaw, 999) : 1;
  const id = typeof r.id === 'string' && r.id.trim() ? r.id.trim() : `cal-${name}`;
  return { id, name, members, role };
}

export async function loadSharedCalendars(): Promise<SharedCalendar[]> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return []; // 저장된 값 없음 → 시드 사용
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return []; // 손상 데이터 폴백
    const out: SharedCalendar[] = [];
    const seen = new Set<string>(); // id 중복 제거
    for (const item of parsed) {
      const c = sanitizeEntry(item);
      if (!c || seen.has(c.id)) continue;
      seen.add(c.id);
      out.push(c);
    }
    return out;
  } catch {
    return []; // 파싱 실패·저장소 오류 → 시드 사용
  }
}

export async function saveSharedCalendars(list: SharedCalendar[]): Promise<void> {
  try {
    const seen = new Set<string>(); // 저장 시에도 id 중복 제거
    const deduped = list.filter((c) => (seen.has(c.id) ? false : (seen.add(c.id), true)));
    await AsyncStorage.setItem(KEY, JSON.stringify(deduped));
  } catch {
    // 저장 실패는 무시 — 세션 내 목록은 유지
  }
}
