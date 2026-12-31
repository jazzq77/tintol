// 구글 일정 → 틴톨 일정 변환과 중복 판정 (순수 함수 — 읽기는 google-source.ts)
//  - 틴톨에 없는 형식은 가장 가까운 것으로 바꾼다: 격주·"둘째 화요일" 같은 반복은 날짜별 일정으로 풀고,
//    여러 요일 반복은 요일마다 하나로, 알림·색상은 틴톨에 있는 가장 가까운 값으로
//  - 참석자·첨부·화상회의 정보는 가져오지 않는다
import { REMINDER_OFFSET_MINUTES } from './alarm-plan';
import { PERSONAL_CAL_ID } from './calendars';
import { toDate } from './date';
import { daysBetween, shiftISO, spanDays } from './repeat-ops';
import { Rule, expandRule, parseRule } from './rrule';
import { EVENT_COLORS } from './tokens';
import { Event } from './types';
import { epochToZoned, zonedToEpoch } from './zoned-time';

export interface SourceEvent {
  uid: string | null;
  title: string;
  notes: string;
  location: string;
  allDay: boolean;
  start: number; // ms. 종일이면 그날의 UTC 자정
  end: number; // 종일이면 마지막 날 다음 날
  tz?: string; // 반복을 계산할 시간대
  rrule?: string;
  rdates: number[];
  exdates: number[];
  originalUid: string | null; // 반복 일정에서 따로 바뀐 회차면 원래 일정의 uid
  originalStart: number | null;
  cancelled: boolean;
  reminders: number[]; // 시작 전 분
  color?: number; // 0xRRGGBB
}

export type NewEvent = Omit<Event, 'id'> & { sourceId: string };
export interface Draft {
  ev: NewEvent;
  dated: boolean; // 반복을 날짜별로 푼 일정 — 다시 가져올 때 새 날짜만 이어서 추가한다
}

export interface ImportPlan {
  add: NewEvent[];
  same: number; // 이미 있어서 건너뛴 일정
  differs: number; // 전에 가져왔지만 지금은 내용이 다른 일정 (틴톨 내용을 그대로 둠)
}

const PAST_YEARS = 10; // 날짜별로 푸는 반복의 범위 (앱이 보여주는 10년)
const UNTITLED = '(제목 없음)';

const cleanUid = (uid: string) => uid.replace(/@google\.com$/i, '').replace(/\|/g, '/'); // | 뒤에는 날짜·요일을 붙인다
const baseOf = (sourceId: string) => sourceId.split('|')[0];

function plainText(s: string): string {
  if (!/<\/?[a-z][^>]*>|&[a-z#0-9]+;/i.test(s)) return s.trim();
  const named: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ', apos: "'" };
  return s
    .replace(/<br\s*\/?>|<\/(p|div|li|h\d)>/gi, '\n')
    .replace(/<\/?[a-z][^>]*>/gi, '')
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, k: string) => {
      if (k[0] !== '#') return named[k.toLowerCase()] ?? all;
      const code = /^#x/i.test(k) ? parseInt(k.slice(2), 16) : Number(k.slice(1));
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : all;
    })
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function reminderText(src: SourceEvent): string {
  const options = Object.entries(REMINDER_OFFSET_MINUTES);
  const labels = new Set(
    src.reminders.map((m) => {
      // 종일 일정은 구글은 자정, 틴톨은 오전 9시를 기준으로 센다. 음수는 '구글 기본값'(30분)
      const min = src.allDay ? Math.max(0, m + 540) : m < 0 ? 30 : m;
      return options.reduce((best, o) => (Math.abs(o[1] - min) < Math.abs(best[1] - min) ? o : best))[0];
    })
  );
  return options.map(([l]) => l).filter((l) => labels.has(l)).join(', ') || '없음';
}

function nearestColor(rgb?: number): number {
  if (rgb === undefined) return 0;
  const parts = (n: number) => [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  const c = parts(rgb);
  const dist = EVENT_COLORS.map((hex) => parts(parseInt(hex.slice(1), 16)).reduce((sum, v, i) => sum + (v - c[i]) ** 2, 0));
  return dist.indexOf(Math.min(...dist));
}

const deviceTz = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Seoul';
const utcDate = (ms: number) => new Date(ms).toISOString().slice(0, 10);

// 회차 하나의 날짜·시각 (기기 시간대)
function when(src: SourceEvent, start: number): Pick<Event, 'date' | 'endDate' | 'start' | 'end'> {
  if (src.allDay) {
    const date = utcDate(start);
    const days = Math.max(1, Math.round((src.end - src.start) / 86400000));
    return { date, endDate: shiftISO(date, days - 1), start: '09:00', end: '10:00' };
  }
  const length = src.end - src.start;
  const a = epochToZoned(start);
  const b = epochToZoned(start + (length >= 60000 ? length : 30 * 60000)); // 길이가 없는 일정은 30분
  return { date: a.date, endDate: b.date, start: a.time, end: b.time };
}

// 두 시간대의 시차가 일 년 내내 같은지 — 다르면 회차마다 우리 시각이 달라진다
function sameShift(tz: string, start: number): boolean {
  const shift = (ms: number) => {
    const z = epochToZoned(ms, tz);
    const l = epochToZoned(ms);
    return daysBetween(z.date, l.date) * 1440 + toMin(l.time) - toMin(z.time);
  };
  const y = new Date().getFullYear();
  return new Set([start, Date.UTC(y, 0, 10), Date.UTC(y, 6, 10)].map(shift)).size === 1;
}
const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

export function convertEvents(list: SourceEvent[], today: string): Draft[] {
  const out: Draft[] = [];
  const zone = deviceTz();
  const moved = new Map<string, number[]>(); // 원래 자리에서 옮겨졌거나 취소된 회차
  const masters = new Map<string, SourceEvent>();
  for (const e of list) {
    if (e.originalUid && e.originalStart !== null) {
      const k = cleanUid(e.originalUid);
      moved.set(k, [...(moved.get(k) ?? []), e.originalStart]);
    } else if (e.uid) masters.set(cleanUid(e.uid), e);
  }

  for (const src of list) {
    if (src.cancelled) continue;
    const at = when(src, src.start);
    // 식별자가 없는 일정은 내용으로 만든다
    const uid = cleanUid(src.uid ?? src.originalUid ?? '') || cleanUid(`${at.date}T${src.allDay ? '' : at.start}:${src.title}`);
    const make = (start: number, sourceId: string, rest: Partial<Event> = {}): NewEvent => ({
      title: src.title.trim() || UNTITLED,
      ...when(src, start),
      allDay: src.allDay,
      timezone: zone,
      repeat: '없음',
      reminder: reminderText(src),
      calendarId: PERSONAL_CAL_ID,
      color: nearestColor(src.color),
      location: src.location.trim() || undefined,
      memo: plainText(src.notes) || undefined,
      ...rest,
      sourceId,
    });

    if (src.originalUid && src.originalStart !== null) {
      const k = cleanUid(src.originalUid);
      const parent = masters.get(k);
      const day = src.allDay ? utcDate(src.originalStart) : epochToZoned(src.originalStart).date;
      out.push({ ev: make(src.start, `${k}|${day}`), dated: !!parent?.rrule && !direct(parent, zone) });
      continue;
    }
    const skip = [...src.exdates, ...(moved.get(uid) ?? [])];
    const skipDays = new Set(skip.map((ms) => (src.allDay ? utcDate(ms) : epochToZoned(ms).date)));
    const single = (start: number) => {
      const ev = make(start, '');
      if (!skipDays.has(ev.date)) out.push({ ev: { ...ev, sourceId: `${uid}|${ev.date}` }, dated: true });
    };

    if (!src.rrule) {
      if (!src.rdates.length) out.push({ ev: make(src.start, uid), dated: false });
      else [...new Set([src.start, ...src.rdates])].forEach(single);
      continue;
    }

    const rule = parseRule(src.rrule);
    const plan = direct(src, zone);
    if (plan) {
      const until = lastDate(src, rule);
      const seen = plan.map((wd) => {
        const date = wd === undefined ? at.date : shiftISO(at.date, (wd - toDate(at.date).getDay() + 7) % 7);
        return { wd, date };
      });
      // 여러 요일 반복에서 횟수로 끝나면 마지막 날짜를 계산해 요일별 종료일로 쓴다
      const counted = rule.count && plan.length > 1 ? shiftISO(expandRule(rule, zoned(src).date, '2200-01-01').at(-1)!, zoned(src).shift) : undefined;
      for (const { wd, date } of seen) {
        const end = counted ?? until;
        if (end && date > end) continue;
        const span = spanDays(at);
        const exDates = [...skipDays].filter((d) => wd === undefined || toDate(d).getDay() === wd).sort();
        out.push({
          ev: make(src.start, plan.length > 1 ? `${uid}|w${wd}` : uid, {
            date,
            endDate: shiftISO(date, span),
            repeat: wd !== undefined ? '매주' : rule.freq === 'DAILY' ? '매일' : rule.freq === 'MONTHLY' ? '매월' : '매년',
            weekday: wd,
            repeatCount: plan.length === 1 ? rule.count : undefined,
            repeatUntil: end,
            exDates: exDates.length ? exDates : undefined,
          }),
          dated: false,
        });
      }
    } else {
      const z = zoned(src);
      const ahead = rule.freq === 'MONTHLY' || rule.freq === 'YEARLY' ? 10 : 2; // 자주 반복되는 일정은 앞으로 2년치만
      const year = Number(today.slice(0, 4));
      const horizon = `${year + ahead}-12-31`;
      const until = lastDate(src, rule);
      const tz = src.allDay ? undefined : src.tz;
      expandRule(rule, z.date, until && until < horizon ? until : horizon)
        .filter((d) => d >= `${year - PAST_YEARS}-01-01`)
        .forEach((d) => single(src.allDay ? Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8)) : zonedToEpoch(d, z.time, tz)));
    }
    src.rdates.forEach(single);
  }
  return out;
}

// 원래 시간대에서 본 시작 날짜·시각과, 기기 시간대로 옮길 때의 날짜 차이
function zoned(src: SourceEvent): { date: string; time: string; shift: number } {
  if (src.allDay) return { date: utcDate(src.start), time: '', shift: 0 };
  const z = epochToZoned(src.start, src.tz);
  return { ...z, shift: daysBetween(z.date, epochToZoned(src.start).date) };
}

// UNTIL → 마지막 회차가 될 수 있는 날짜. 표시할 때 쓰므로 직접 옮기는 반복은 기기 시간대, 날짜별 전개는 원래 시간대
function lastDate(src: SourceEvent, rule: Rule): string | undefined {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})\d{2}(Z)?)?/.exec(rule.until ?? '');
  if (!m) return undefined;
  const date = `${m[1]}-${m[2]}-${m[3]}`;
  if (src.allDay || !m[4]) return date;
  const tz = src.tz;
  const ms = m[6] ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) : zonedToEpoch(date, `${m[4]}:${m[5]}`, tz);
  const inZone = direct(src, deviceTz()) ? undefined : tz;
  const end = epochToZoned(ms, inZone);
  return end.time < epochToZoned(src.start, inZone).time ? shiftISO(end.date, -1) : end.date;
}

// 틴톨 반복 하나(또는 요일별 여러 개)로 그대로 옮길 수 있으면 요일 목록(매주가 아니면 [undefined]), 아니면 null
function direct(src: SourceEvent, zone: string): (number | undefined)[] | null {
  const r = parseRule(src.rrule ?? '');
  if (r.unsupported || r.interval !== 1 || r.bySetPos.length || r.byDay.some((d) => d.n)) return null;
  if (!src.allDay && src.tz && src.tz !== zone && !sameShift(src.tz, src.start)) return null;
  const { date, shift } = zoned(src);
  const [, m, d] = date.split('-').map(Number);
  const ownDay = !r.byMonthDay.length || (r.byMonthDay.length === 1 && r.byMonthDay[0] === d);
  const ownMonth = !r.byMonth.length || (r.byMonth.length === 1 && r.byMonth[0] === m);
  const wd = toDate(date).getDay();
  if (r.freq === 'WEEKLY' || (r.freq === 'DAILY' && r.byDay.length)) {
    if (r.byMonth.length || r.byMonthDay.length) return null;
    const days = r.byDay.length ? [...new Set(r.byDay.map((x) => x.wd))] : [wd];
    if (!days.includes(wd)) return null; // 첫 회차가 규칙 밖에 있음
    return days.map((x) => (x + shift + 7) % 7);
  }
  if (r.byDay.length) return null;
  if (r.freq === 'DAILY') return r.byMonth.length || r.byMonthDay.length ? null : [undefined];
  if (shift !== 0) return null;
  if (r.freq === 'MONTHLY') return ownDay && !r.byMonth.length ? [undefined] : null;
  return ownDay && ownMonth && (!r.byMonthDay.length || r.byMonth.length > 0) ? [undefined] : null;
}

// 같은 일정인지 비교하는 기준 — 제목·날짜·시각·반복
function contentKey(e: Omit<Event, 'id'>, zone: string): string {
  const repeat = e.repeat === '매주 월요일' ? '매주' : e.repeat;
  return [
    e.title.replace(/\s+/g, ' ').trim().toLowerCase(),
    e.date,
    shiftISO(e.date, spanDays(e)),
    e.allDay ? '종일' : `${e.start}~${e.end}`,
    e.allDay || e.timezone === zone ? '' : e.timezone,
    repeat,
    repeat === '매주' ? (e.weekday ?? toDate(e.date).getDay()) : '',
    e.repeatCal === 'lunar' ? '음력' : '',
    e.repeatEvery ?? '',
  ].join('\n');
}

// 이미 있는 일정과 비교해 새로 넣을 것만 고른다. 있던 일정은 바꾸지도 지우지도 않는다
export function planImport(existing: Event[], drafts: Draft[]): ImportPlan {
  const zone = deviceTz();
  const bySource = new Set<string>();
  const series = new Set<string>(); // 통째로 옮긴 적이 있는 원본
  const known = new Set<string>();
  for (const e of existing) {
    if (!e.sourceId) continue;
    bySource.add(e.sourceId);
    known.add(baseOf(e.sourceId));
    if (!/\|\d/.test(e.sourceId)) series.add(baseOf(e.sourceId));
  }
  const contents = new Set(existing.map((e) => contentKey(e, zone)));
  const plan: ImportPlan = { add: [], same: 0, differs: 0 };
  for (const { ev, dated } of drafts) {
    const key = contentKey(ev, zone);
    const base = baseOf(ev.sourceId);
    if (contents.has(key)) plan.same++;
    else if (bySource.has(ev.sourceId) || (known.has(base) && (!dated || series.has(base)))) plan.differs++;
    else {
      contents.add(key);
      plan.add.push(ev);
    }
  }
  return plan;
}

