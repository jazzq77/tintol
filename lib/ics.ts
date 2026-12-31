// 구글 캘린더에서 내보낸 파일(.ics) 해석 → 폰 캘린더에서 읽은 것과 같은 형태 (순수 함수)
import { SourceEvent } from './google-import';
import { zonedToEpoch } from './zoned-time';

interface Line {
  name: string;
  params: Record<string, string>;
  value: string;
}

function parseLine(line: string): Line | null {
  // 따옴표 안의 : ; 는 구분자가 아니다
  const m = /^([^:;]+)((?:;[^=:;]+=(?:"[^"]*"|[^:;]*))*):(.*)$/s.exec(line);
  if (!m) return null;
  const params: Record<string, string> = {};
  for (const x of m[2].matchAll(/;([^=]+)=("[^"]*"|[^;]*)/g)) params[x[1].toUpperCase()] = x[2].replace(/^"|"$/g, '');
  return { name: m[1].toUpperCase(), params, value: m[3] };
}

const unescape = (s: string) => s.replace(/\\([nN,;\\])/g, (_, c) => (c === 'n' || c === 'N' ? '\n' : c));

export function parseDuration(s: string): number | null {
  const m = /^([+-]?)P(?:(\d+)W)?(?:(\d+)D)?(?:T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(s.trim());
  if (!m) return null;
  const [, sign, w, d, h, mi, sec] = m;
  const n = (x?: string) => Number(x ?? 0);
  return (sign === '-' ? -1 : 1) * ((((n(w) * 7 + n(d)) * 24 + n(h)) * 60 + n(mi)) * 60 + n(sec)) * 1000;
}

// 20261224 / 20261224T190000 / 20261224T100000Z → ms. 날짜만 있으면 UTC 자정
export function parseStamp(value: string, tz?: string): number | null {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(value.trim());
  if (!m) return null;
  const [, y, mo, d, h, mi, , z] = m;
  if (!h) return Date.UTC(+y, +mo - 1, +d);
  if (z) return Date.UTC(+y, +mo - 1, +d, +h, +mi);
  return zonedToEpoch(`${y}-${mo}-${d}`, `${h}:${mi}`, tz);
}

export function parseIcs(text: string): { name: string; events: SourceEvent[] } {
  if (!/BEGIN:VCALENDAR/i.test(text)) throw new Error('구글 캘린더에서 내보낸 파일이 아니에요.');
  const lines = text.replace(/\r\n?/g, '\n').replace(/\n[ \t]/g, '').split('\n').map(parseLine);
  const events: SourceEvent[] = [];
  let name = '';
  let calTz: string | undefined;
  let ev: Line[] | null = null;
  let alarm: Line[] | null = null;
  let alarms: Line[][] = [];
  for (const l of lines) {
    if (!l) continue;
    const kind = l.value.trim().toUpperCase();
    if (l.name === 'BEGIN' && kind === 'VEVENT') {
      ev = [];
      alarms = [];
    } else if (l.name === 'BEGIN' && kind === 'VALARM') alarm = [];
    else if (l.name === 'END' && kind === 'VALARM') {
      if (alarm) alarms.push(alarm);
      alarm = null;
    } else if (l.name === 'END' && kind === 'VEVENT') {
      const e = ev && toEvent(ev, alarms, calTz);
      if (e) events.push(e);
      ev = null;
    } else if (alarm) alarm.push(l);
    else if (ev) ev.push(l);
    else if (l.name === 'X-WR-CALNAME') name = unescape(l.value);
    else if (l.name === 'X-WR-TIMEZONE') calTz = l.value.trim();
  }
  return { name, events };
}

function toEvent(lines: Line[], alarms: Line[][], calTz?: string): SourceEvent | null {
  const get = (n: string) => lines.find((l) => l.name === n);
  const stamp = (l?: Line) => (l ? parseStamp(l.value, l.params.TZID ?? calTz) : null);
  const stamps = (n: string) =>
    lines.filter((l) => l.name === n).flatMap((l) => l.value.split(',').map((v) => parseStamp(v.split('/')[0], l.params.TZID ?? calTz))).filter((x): x is number => x !== null);
  const dtstart = get('DTSTART');
  const start = stamp(dtstart);
  if (!dtstart || start === null) return null;
  const allDay = /^\d{8}$/.test(dtstart.value.trim());
  const length = parseDuration(get('DURATION')?.value ?? '');
  const end = stamp(get('DTEND')) ?? start + (length ?? (allDay ? 86400000 : 0));
  const uid = get('UID')?.value.trim() || null;
  return {
    uid,
    title: unescape(get('SUMMARY')?.value ?? ''),
    notes: unescape(get('DESCRIPTION')?.value ?? ''),
    location: unescape(get('LOCATION')?.value ?? ''),
    allDay,
    start,
    end,
    tz: dtstart.value.trim().endsWith('Z') ? 'UTC' : (dtstart.params.TZID ?? calTz),
    rrule: get('RRULE')?.value,
    rdates: stamps('RDATE'),
    exdates: stamps('EXDATE'),
    originalUid: get('RECURRENCE-ID') ? uid : null,
    originalStart: stamp(get('RECURRENCE-ID')),
    cancelled: get('STATUS')?.value.trim().toUpperCase() === 'CANCELLED',
    reminders: alarms
      .filter((a) => a.find((l) => l.name === 'ACTION')?.value.trim().toUpperCase() !== 'EMAIL')
      .map((a) => a.find((l) => l.name === 'TRIGGER'))
      .filter((l): l is Line => !!l && l.params.VALUE !== 'DATE-TIME' && l.params.RELATED !== 'END')
      .map((l) => parseDuration(l.value))
      .filter((x): x is number => x !== null)
      .map((x) => -x / 60000),
  };
}
