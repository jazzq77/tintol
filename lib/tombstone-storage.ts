// 삭제 묘비 저장 모듈 — AsyncStorage 영구 저장 (웹에서는 localStorage로 매핑)
// 묘비는 스냅샷에 실려 다른 기기로 전파되고, 로컬에도 남아 부활을 막음
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Tombstone } from './types';

const KEY = 'tintol:tombstones:v1';

export async function loadTombstones(): Promise<Tombstone[]> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export async function saveTombstones(list: Tombstone[]): Promise<void> {
  await AsyncStorage.setItem(KEY, JSON.stringify(list));
}
