// 최근 장소 저장 모듈 — AsyncStorage 영구 저장 (앱 재시작 후에도 유지)
// 키: v1 접두 버전 관리. 읽기는 try/catch로 JSON 파싱 실패 시 빈 목록 폴백.
// 웹에서는 AsyncStorage가 localStorage로 매핑됨.
import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'oneaday:recent-locations:v1';

export async function loadRecentLocations(): Promise<string[]> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return []; // 저장된 값 없음 → 빈 목록 (첫 실행)
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return []; // 손상 데이터 폴백
    return parsed.filter((x): x is string => typeof x === 'string').slice(0, 5);
  } catch {
    return []; // 파싱 실패·저장소 오류 → 빈 목록
  }
}

export async function saveRecentLocations(list: string[]): Promise<void> {
  try {
    // 중복 제거 + 최대 5개 캡 (store 쪽 규칙과 동일)
    const deduped: string[] = [];
    for (const item of list) {
      if (typeof item === 'string' && item && !deduped.includes(item)) deduped.push(item);
      if (deduped.length >= 5) break;
    }
    await AsyncStorage.setItem(KEY, JSON.stringify(deduped));
  } catch {
    // 저장 실패는 무시 — 세션 내 목록은 유지
  }
}
