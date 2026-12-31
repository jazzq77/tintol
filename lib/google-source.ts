// 구글 일정 읽기 — 폰에 동기화된 구글 캘린더(안드로이드) 또는 구글에서 내보낸 파일(.zip, .ics)
import { File } from 'expo-file-system';
import { strFromU8, unzipSync } from 'fflate';
import { PermissionsAndroid, Platform } from 'react-native';
import DeviceCalendars, { DeviceEvent } from '@/modules/device-calendar';
import { SourceEvent } from './google-import';
import { parseDuration, parseIcs, parseStamp } from './ics';

export interface SourceCalendar {
  id: string;
  name: string;
  account: string; // 파일에서 읽은 캘린더는 빈 문자열
  owned: boolean;
  events: SourceEvent[];
}

export const CAN_READ_PHONE = Platform.OS === 'android' && DeviceCalendars !== null;

export async function requestAccess(): Promise<'granted' | 'denied' | 'blocked'> {
  const r = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.READ_CALENDAR);
  return r === 'granted' ? 'granted' : r === 'never_ask_again' ? 'blocked' : 'denied';
}

export async function readPhoneCalendars(): Promise<SourceCalendar[]> {
  const native = DeviceCalendars;
  if (!native) return [];
  const list = await native.getGoogleCalendars();
  return Promise.all(
    list.map(async (c) => ({ id: c.id, name: c.name, account: c.account, owned: c.owned, events: fromDevice(await native.getEvents(c.id)) }))
  );
}

// 제외·추가 날짜 표기: "20260101T010000Z,..." 또는 "Asia/Seoul;20260101T100000,...", 여러 줄 가능
function stamps(text: string | null, tz?: string): number[] {
  return (text ?? '')
    .split('\n')
    .flatMap((line) => {
      const cut = line.lastIndexOf(';');
      const zone = cut > 0 ? line.slice(0, cut).replace(/^.*TZID=/i, '') : tz;
      return line.slice(cut + 1).split(',').map((v) => parseStamp(v, zone));
    })
    .filter((x): x is number => x !== null);
}

export function fromDevice(rows: DeviceEvent[]): SourceEvent[] {
  const uidOf = (r: DeviceEvent) => r.syncId ?? r.uid ?? `phone-${r.id}`;
  const uids = new Map(rows.map((r) => [r.id, uidOf(r)]));
  return rows.flatMap((r) => {
    if (r.start === null) return [];
    const changed = r.originalStart !== null && !!(r.originalId ?? r.originalSyncId);
    const tz = r.tz ?? undefined;
    return {
      uid: uidOf(r),
      title: r.title ?? '',
      notes: r.notes ?? '',
      location: r.location ?? '',
      allDay: r.allDay,
      start: r.start,
      end: r.end ?? r.start + (parseDuration(r.duration ?? '') ?? (r.allDay ? 86400000 : 0)),
      tz,
      rrule: r.rrule?.split('\n')[0] || undefined,
      rdates: stamps(r.rdate, tz),
      exdates: stamps(r.exdate, tz),
      originalUid: changed ? (uids.get(r.originalId ?? '') ?? r.originalSyncId) : null,
      originalStart: changed ? r.originalStart : null,
      cancelled: r.cancelled,
      reminders: r.reminders,
      color: r.color ? r.color & 0xffffff : undefined,
    };
  });
}

export function parseGoogleFile(bytes: Uint8Array, fileName: string): SourceCalendar[] {
  const zipped = bytes[0] === 0x50 && bytes[1] === 0x4b;
  const files = zipped ? Object.entries(unzipSync(bytes, { filter: (f) => /\.ics$/i.test(f.name) })) : [[fileName, bytes] as const];
  if (!files.length) throw new Error('이 파일에는 구글 일정이 없어요. 구글 캘린더에서 내보낸 파일인지 확인해 주세요.');
  return files.map(([name, data], i) => {
    const cal = parseIcs(strFromU8(data));
    return { id: `file-${i}`, name: cal.name || name.replace(/^.*\/|\.ics$/gi, ''), account: '', owned: true, events: cal.events };
  });
}

// 파일을 고르지 않으면 null
export async function pickGoogleFile(): Promise<SourceCalendar[] | null> {
  if (Platform.OS === 'web') {
    const file = await new Promise<globalThis.File | undefined>((done) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.onchange = () => done(input.files?.[0]);
      input.oncancel = () => done(undefined);
      input.click();
    });
    return file ? parseGoogleFile(new Uint8Array(await file.arrayBuffer()), file.name) : null;
  }
  const picked = await File.pickFileAsync({ mimeTypes: '*/*' });
  return picked.canceled ? null : parseGoogleFile(await picked.result.bytes(), picked.result.name);
}
