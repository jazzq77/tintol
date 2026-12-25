// 웹 저장소 — AsyncStorage(localStorage 매핑). 네이티브는 kv.ts 참조
import AsyncStorage from '@react-native-async-storage/async-storage';

export const kv = {
  getItem: (key: string): Promise<string | null> => AsyncStorage.getItem(key),
  setItem: (key: string, value: string): Promise<void> => AsyncStorage.setItem(key, value),
  removeItem: (key: string): Promise<void> => AsyncStorage.removeItem(key),
  multiRemove: (keys: string[]): Promise<void> => AsyncStorage.multiRemove(keys),
};
