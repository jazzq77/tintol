// 마지막으로 본 보기(월·주·일) 기억
import { kv } from './kv';

export type ViewMode = 'month' | 'week' | 'day';
const KEY = 'tintol:view-mode:v1';

export async function loadViewMode(): Promise<ViewMode> {
  const v = await kv.getItem(KEY).catch(() => null);
  return v === 'week' || v === 'day' ? v : 'month';
}

export function saveViewMode(mode: ViewMode): void {
  kv.setItem(KEY, mode).catch(() => {}); // 기억하지 못해도 월 보기로 열릴 뿐이다
}
