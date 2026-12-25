// 백엔드 API 클라이언트 — 개발용 동기화 서버(server/index.mjs)와 통신
// 서버 주소: EXPO_PUBLIC_API_URL (웹 빌드 시 인라인) → 개발 기본값 http://localhost:8790
// 계정 정보(토큰)만 AsyncStorage에 저장, 데이터는 수동 백업/복원 방식 (offline-first 유지)
import { kv as AsyncStorage } from './kv';
import { Event, HistoryEntry, SharedCalendar, Tombstone } from './types';

const AUTH_KEY = 'tintol:auth:v1';
const API = process.env.EXPO_PUBLIC_API_URL || 'http://localhost:8790';
// 서버 주소를 넣어 빌드했거나 개발 중일 때만 계정 기능을 보여준다 — 폰에서 localhost는 접속할 수 없음
export const HAS_SERVER = !!process.env.EXPO_PUBLIC_API_URL || __DEV__;

export interface AuthInfo {
  token: string;
  email: string;
}
export interface Snapshot {
  events: Event[];
  calendars: SharedCalendar[];
  histories: Record<string, HistoryEntry[]>;
  tombstones?: Tombstone[]; // 삭제 묘비 — 다른 기기 병합 시 부활 방지용으로 전파
}

export type { Tombstone };

export async function getAuth(): Promise<AuthInfo | null> {
  try {
    const raw = await AsyncStorage.getItem(AUTH_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

// 서버 시계 오프셋 추정 — X-Server-Time 응답 헤더에서 (서버시각 - 로컬시각)
// 로컬 스탬프를 서버 시계 도메인으로 찍어 기기 시계 오차를 무력화. Date 헤더와 달리 CORS 노출을 서버가 허용.
let clockOffsetMs = 0;
export function getClockOffset(): number {
  return clockOffsetMs;
}
function noteServerTime(res: Response): void {
  const raw = res.headers.get('X-Server-Time');
  if (!raw) return;
  const serverMs = Number(raw);
  if (!Number.isFinite(serverMs)) return;
  const off = serverMs - Date.now();
  // 응답 지연 왜곡 방지: 5초 이내 변화는 완만 평균, 그 이상(실제 시계 오차)은 즉시 채택
  clockOffsetMs = Math.abs(off - clockOffsetMs) < 5000 ? Math.round((clockOffsetMs + off) / 2) : off;
}
export async function saveAuth(a: AuthInfo): Promise<void> {
  await AsyncStorage.setItem(AUTH_KEY, JSON.stringify(a));
}
export async function clearAuth(): Promise<void> {
  await AsyncStorage.removeItem(AUTH_KEY);
}

async function call(path: string, init: RequestInit = {}): Promise<Response> {
  const a = await getAuth();
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(a ? { Authorization: `Bearer ${a.token}` } : {}),
      ...(init.headers ?? {}),
    },
  });
  noteServerTime(res);
  return res;
}

export async function signup(email: string, password: string): Promise<AuthInfo> {
  const res = await fetch(`${API}/auth/signup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const body = await res.json();
  noteServerTime(res);
  if (!res.ok) throw new Error(body.error || '가입에 실패했습니다.');
  return body as AuthInfo;
}

export async function login(email: string, password: string): Promise<AuthInfo> {
  const res = await fetch(`${API}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const body = await res.json();
  noteServerTime(res);
  if (!res.ok) throw new Error(body.error || '로그인에 실패했습니다.');
  return body as AuthInfo;
}

// 로컬 전체 → 서버 백업 (서버는 수신 스냅샷을 그대로 저장 — 병합은 클라이언트가 항목별로 수행)
export async function pushAll(snap: Snapshot): Promise<void> {
  const res = await call('/data', { method: 'PUT', body: JSON.stringify(snap) });
  if (!res.ok) throw new Error('백업에 실패했습니다.');
}

// 서버 → 로컬 복원
export async function pullAll(): Promise<Snapshot> {
  const res = await call('/data');
  if (!res.ok) throw new Error('복원에 실패했습니다.');
  return (await res.json()) as Snapshot;
}

// 계정 삭제 — 서버의 계정+데이터를 즉시 삭제하고 로컬 토큰 제거 (스토어 요건)
export async function deleteAccount(): Promise<void> {
  const res = await call('/account', { method: 'DELETE' });
  if (!res.ok) throw new Error('계정 삭제에 실패했습니다.');
  await clearAuth();
}
