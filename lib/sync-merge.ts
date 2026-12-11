// 기기 간 스냅샷 병합 — 항목별 타임스탬프 승부 + 삭제 묘비 (last-write-wins 전체 덮어쓰기 대체)
// 규칙:
//   ① id 합집합 — 어느 한쪽에만 있어도 무조건 유지 (손실 없음)
//   ② 같은 id는 updatedAt(변경 시각 ms)이 큰 쪽 승
//   ③ 타임스탬프 동률은 updatedBy(기기 id) 사전순 — 양쪽 기기가 같은 승자를 선택하도록 결정적
//   ④ 삭제는 묘비(deletedAt)로 기록 — 묘비가 항목의 updatedAt보다 새로우면 제거(부활 방지),
//      수정이 묘비보다 새로우면 살아남음(삭제 후 복원 케이스)
// 레거시(스탬프 없는) 항목은 updatedAt=0 취급 — 합집합에서 유지되며 스탬프된 변경이 항상 이김
import type { Tombstone } from './types';
import { Event, HistoryEntry, SharedCalendar } from './types';

interface Stamped {
  updatedAt?: number;
  updatedBy?: string;
}

function winner<T extends Stamped>(a: T, b: T): T {
  const at = a.updatedAt ?? 0;
  const bt = b.updatedAt ?? 0;
  if (at !== bt) return at > bt ? a : b;
  return (a.updatedBy ?? '') >= (b.updatedBy ?? '') ? a : b;
}

function maxTombstone(tombstones: Tombstone[], kind: Tombstone['kind']): Map<string, number> {
  const map = new Map<string, number>();
  for (const t of tombstones) {
    if (t.kind !== kind) continue;
    map.set(t.id, Math.max(map.get(t.id) ?? 0, t.deletedAt));
  }
  return map;
}

export function mergeEvents(local: Event[], remote: Event[], tombstones: Tombstone[]): Event[] {
  const map = new Map<string, Event>();
  for (const ev of local) map.set(ev.id, ev);
  for (const rev of remote) {
    const cur = map.get(rev.id);
    map.set(rev.id, cur ? winner(cur, rev) : rev);
  }
  const dead = maxTombstone(tombstones, 'event');
  return [...map.values()].filter((ev) => {
    const delAt = dead.get(ev.id);
    return !(delAt !== undefined && delAt > (ev.updatedAt ?? 0));
  });
}

export function mergeCalendars(local: SharedCalendar[], remote: SharedCalendar[], tombstones: Tombstone[]): SharedCalendar[] {
  const map = new Map<string, SharedCalendar>();
  for (const c of local) map.set(c.id, c);
  for (const rc of remote) {
    const cur = map.get(rc.id);
    map.set(rc.id, cur ? winner(cur, rc) : rc);
  }
  const dead = maxTombstone(tombstones, 'calendar');
  return [...map.values()].filter((c) => {
    const delAt = dead.get(c.id);
    return !(delAt !== undefined && delAt > (c.updatedAt ?? 0));
  });
}

// 과거 기록 — 날짜별 합집합, 항목 내용(JSON) 기준 중복 제거, 로컬 순서 우선의 결정적 결과
export function mergeHistories(
  local: Record<string, HistoryEntry[]>,
  remote: Record<string, HistoryEntry[]>
): Record<string, HistoryEntry[]> {
  const out: Record<string, HistoryEntry[]> = {};
  const keys = new Set([...Object.keys(local), ...Object.keys(remote)]);
  for (const k of keys) {
    const seen = new Set<string>();
    const list: HistoryEntry[] = [];
    for (const e of [...(local[k] ?? []), ...(remote[k] ?? [])]) {
      const key = JSON.stringify(e);
      if (seen.has(key)) continue;
      seen.add(key);
      list.push(e);
    }
    if (list.length > 0) out[k] = list;
  }
  return out;
}

// 묘비 합집합 — 같은 대상은 deletedAt이 큰(새로운) 쪽만 유지, 다른 기기로의 전파용으로 보존
export function mergeTombstones(local: Tombstone[], remote: Tombstone[]): Tombstone[] {
  const map = new Map<string, Tombstone>();
  for (const t of [...local, ...remote]) {
    const key = `${t.kind}:${t.id}`;
    const cur = map.get(key);
    if (!cur || t.deletedAt > cur.deletedAt) map.set(key, t);
  }
  return [...map.values()];
}

export interface MergeInput {
  events: Event[];
  calendars: SharedCalendar[];
  histories: Record<string, HistoryEntry[]>;
  tombstones: Tombstone[];
}

export function mergeSnapshot(local: MergeInput, remote: MergeInput): MergeInput {
  const tombstones = mergeTombstones(local.tombstones, remote.tombstones);
  return {
    events: mergeEvents(local.events, remote.events, tombstones),
    calendars: mergeCalendars(local.calendars, remote.calendars, tombstones),
    histories: mergeHistories(local.histories, remote.histories),
    tombstones,
  };
}
