// 과거 기록(히스토리) 저장 모듈 — AsyncStorage 영구 저장 (앱 재시작 후에도 유지)
// 키: v1 접두 버전 관리. 읽기는 try/catch로 JSON 파싱 실패·구조 오류 시 빈 객체 폴백.
// 웹에서는 AsyncStorage가 localStorage로 매핑됨.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { HistoryEntry } from './types';

const KEY = 'oneaday:histories:v1';
type HistoryMap = Record<string, HistoryEntry[]>;

// 항목 검증: 필수 필드(title, year) 누락 시 폐기, 나머지는 기본값 보정
function sanitizeEntry(raw: unknown): HistoryEntry | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.title !== 'string' || !r.title) return null;
  const year = typeof r.year === 'number' ? Math.round(r.year) : Number(r.year);
  if (!Number.isFinite(year) || year < 1900 || year > 2100) return null;
  return {
    year,
    label: typeof r.label === 'string' ? r.label : `${new Date().getFullYear() - year}년 전`,
    time: typeof r.time === 'string' ? r.time : '종일',
    title: r.title,
    calendar: typeof r.calendar === 'string' ? r.calendar : '개인',
  };
}

// 날짜 키 검증(YYYY-MM-DD) + 같은 날짜 내 중복 항목 제거(연도·시간·제목 기준)
function sanitizeMap(raw: unknown): HistoryMap {
  if (typeof raw !== 'object' || raw === null) return {};
  const out: HistoryMap = {};
  for (const [date, list] of Object.entries(raw as Record<string, unknown>)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Array.isArray(list)) continue;
    const entries: HistoryEntry[] = [];
    const seen = new Set<string>();
    for (const item of list) {
      const e = sanitizeEntry(item);
      if (!e) continue;
      const dedupeKey = `${e.year}|${e.time}|${e.title}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      entries.push(e);
    }
    if (entries.length > 0) out[date] = entries;
  }
  return out;
}

export async function loadHistories(): Promise<HistoryMap> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return {}; // 저장된 값 없음 → 시드 사용
    return sanitizeMap(JSON.parse(raw));
  } catch {
    return {}; // 파싱 실패·저장소 오류 → 시드 사용
  }
}

export async function saveHistories(map: HistoryMap): Promise<void> {
  try {
    await AsyncStorage.setItem(KEY, JSON.stringify(map));
  } catch {
    // 저장 실패는 무시 — 세션 내 목록은 유지
  }
}
