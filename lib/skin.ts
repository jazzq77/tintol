// 고른 배경 스킨 기억
import { kv } from './kv';
import { SKINS, SkinId } from './tokens';

const KEY = 'tintol:skin:v1';

export async function loadSkin(): Promise<SkinId> {
  const v = await kv.getItem(KEY).catch(() => null);
  return v && v in SKINS ? (v as SkinId) : 'classic';
}

export function saveSkin(id: SkinId): void {
  kv.setItem(KEY, id).catch(() => {}); // 기억하지 못해도 기본 스킨으로 열릴 뿐이다
}
