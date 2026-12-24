// 공유 캘린더 저장 모듈 — AsyncStorage 영구 저장 (앱 재시작 후에도 유지)
// 키: v1 접두 버전 관리. 읽기는 try/catch로 JSON 파싱 실패·구조 오류 시 빈 배열 폴백.
// 웹에서는 AsyncStorage가 localStorage로 매핑됨.
import { kv as AsyncStorage } from './kv';
import { CalendarRole, SharedCalendar } from './types';

const KEY = 'tintol:shared-calendars:v1';

const ROLES: CalendarRole[] = ['소유자', '편집자', '보기 전용'];

// 항목 검증: 이름 누락 항목 폐기, 권한·인원수는 기본값 보정, id 누락 시 이름 기반 파생
export function sanitizeCalendar(raw: unknown): SharedCalendar | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  const name = typeof r.name === 'string' ? r.name.trim() : '';
  if (!name) return null;
  const role = ROLES.includes(r.role as CalendarRole) ? (r.role as CalendarRole) : '보기 전용';
  const membersRaw = typeof r.members === 'number' ? Math.round(r.members) : Number(r.members);
  const members = Number.isFinite(membersRaw) && membersRaw >= 1 ? Math.min(membersRaw, 999) : 1;
  const id = typeof r.id === 'string' && r.id.trim() ? r.id.trim() : `cal-${name}`;
  return {
    id,
    name,
    members,
    role,
    updatedAt: typeof r.updatedAt === 'number' ? r.updatedAt : undefined,
    updatedBy: typeof r.updatedBy === 'string' ? r.updatedBy : undefined,
  };
}

export async function loadSharedCalendars(): Promise<SharedCalendar[]> {
  const raw = await AsyncStorage.getItem(KEY); // 읽기 실패는 예외로 전달 (loadEvents와 같은 이유)
  if (!raw) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const out: SharedCalendar[] = [];
  const seen = new Set<string>(); // id 중복 제거
  for (const item of parsed) {
    const c = sanitizeCalendar(item);
    if (!c || seen.has(c.id)) continue;
    seen.add(c.id);
    out.push(c);
  }
  return out;
}

export async function saveSharedCalendars(list: SharedCalendar[]): Promise<void> {
  await AsyncStorage.setItem(KEY, JSON.stringify(list));
}
