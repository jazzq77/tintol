// 기기 저장소 (안드로이드·iOS) — 앱 전용 SQLite 파일에 저장
// AsyncStorage(안드로이드)는 전체 6MB·항목당 약 2MB 제한이 있어 10년치 일정이 쌓이면 읽기에 실패할 수 있다.
// expo-sqlite/kv-store는 이 제한이 없고, 동기 쓰기라 저장 직후 앱이 종료돼도 유실되지 않는다.
// 웹 빌드는 kv.web.ts(localStorage)를 사용한다.
import Storage from 'expo-sqlite/kv-store';

export const kv = {
  async getItem(key: string): Promise<string | null> {
    return Storage.getItemSync(key);
  },
  async setItem(key: string, value: string): Promise<void> {
    Storage.setItemSync(key, value);
  },
  async removeItem(key: string): Promise<void> {
    Storage.removeItemSync(key);
  },
  async multiRemove(keys: string[]): Promise<void> {
    for (const k of keys) Storage.removeItemSync(k);
  },
};
