// 기기 식별자 — 병합 시 타임스탬프 동률의 결정적 tiebreak용 (기기별 고정, AsyncStorage 영속)
import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'tintol:device:v1';
let cached: string | null = null;

export async function getDeviceId(): Promise<string> {
  if (cached) return cached;
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (raw) {
      cached = raw;
      return raw;
    }
  } catch {
    /* 읽기 실패 — 새로 생성 */
  }
  const id = `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  cached = id;
  try {
    await AsyncStorage.setItem(KEY, id);
  } catch {
    /* 저장 실패해도 세션 동안은 유효 */
  }
  return id;
}
