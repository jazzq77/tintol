// 백업 파일 형식과 합치기 규칙 (순수 함수 — 화면·저장소와 무관해 단독 검증 가능)
import { sanitizeCalendar } from './calendar-storage';
import { sanitizeEvent } from './event-storage';
import { Event, SharedCalendar } from './types';

export interface BackupData {
  events: Event[];
  calendars: SharedCalendar[];
}

const APP = 'tintol';
const VERSION = 1;

export function serializeBackup(data: BackupData, exportedAt: string): string {
  return JSON.stringify({ app: APP, version: VERSION, exportedAt, calendars: data.calendars, events: data.events });
}

// 틴톨 백업이 아니거나 깨진 파일이면 사용자에게 보여줄 문장으로 예외를 던진다
export function parseBackup(text: string): BackupData {
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('백업 파일을 읽을 수 없어요. 파일이 손상되었거나 틴톨 백업이 아니에요.');
  }
  if (!raw || raw.app !== APP || !Array.isArray(raw.events) || !Array.isArray(raw.calendars)) {
    throw new Error('틴톨 백업 파일이 아니에요.');
  }
  if (typeof raw.version === 'number' && raw.version > VERSION) {
    throw new Error('더 새로운 버전의 틴톨에서 만든 백업이에요. 앱을 업데이트해 주세요.');
  }
  const calendars = raw.calendars.map(sanitizeCalendar).filter((c): c is SharedCalendar => c !== null);
  const events = raw.events.map((e) => sanitizeEvent(e, calendars)).filter((e): e is Event => e !== null);
  return { events, calendars };
}

const newer = <T extends { updatedAt?: number }>(cur: T, inc: T): T => ((inc.updatedAt ?? 0) > (cur.updatedAt ?? 0) ? inc : cur);

export function combineBackup(cur: BackupData, inc: BackupData): BackupData & { added: number; updated: number } {
  const events = new Map(cur.events.map((e) => [e.id, e]));
  let added = 0;
  let updated = 0;
  for (const e of inc.events) {
    const mine = events.get(e.id);
    if (!mine) added++;
    else if (newer(mine, e) === e) updated++;
    events.set(e.id, mine ? newer(mine, e) : e);
  }
  const calendars = new Map(cur.calendars.map((c) => [c.id, c]));
  for (const c of inc.calendars) {
    const mine = calendars.get(c.id);
    calendars.set(c.id, mine ? newer(mine, c) : c);
  }
  return { events: [...events.values()], calendars: [...calendars.values()], added, updated };
}
