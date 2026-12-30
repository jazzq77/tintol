// 약속 창의 입력값 모델 — 저장된 일정과의 변환, 자동 보정, 바뀐 항목 찾기 (순수 함수)
import { calendarLabel, eventColor, PERSONAL_CAL_ID } from './calendars';
import { fieldDate, pad2, toDate } from './date';
import { daysBetween, isLunar, shiftISO, spanDays } from './repeat-ops';
import { repeatLabel } from './repeat';
import { tzLabel } from './timezones';
import { COLOR_NAMES } from './tokens';
import { Event, RepeatRule, SharedCalendar } from './types';

export interface EventFormValues {
  title: string;
  allDay: boolean;
  date: string; // 시작 날짜
  endDate: string; // 종료 날짜
  start: string; // HH:mm
  end: string; // HH:mm
  timezone: string; // IANA
  repeat: RepeatRule;
  repeatCal: 'solar' | 'lunar';
  repeatEvery?: number; // 임의선택을 골랐을 때만 — 몇 개월마다 (1~99)
  repeatUntil?: string; // 반복 종료: 날짜
  repeatCount?: number; // 반복 종료: 횟수
  reminders: string[]; // [] = 없음
  calendarId: string;
  color: number; // 0~3
  location: string;
  memo: string;
}

export const DEFAULT_TZ = 'Asia/Seoul';

export const defaultFormValues = (date: string): EventFormValues => ({
  title: '',
  allDay: false,
  date,
  endDate: date,
  start: '19:00',
  end: '20:00',
  timezone: DEFAULT_TZ,
  repeat: '없음',
  repeatCal: 'solar',
  reminders: [],
  calendarId: PERSONAL_CAL_ID,
  color: 0,
  location: '',
  memo: '',
});

// occ: 반복 일정의 특정 회차를 열었을 때 그 회차 날짜로 채운다
export function eventToFormValues(ev: Event, cals: SharedCalendar[], occ?: string): EventFormValues {
  const date = occ ?? ev.date;
  return {
    title: ev.title,
    allDay: ev.allDay,
    date,
    endDate: shiftISO(date, spanDays(ev)),
    start: ev.start,
    end: ev.end,
    timezone: ev.timezone,
    repeat: ev.repeat === '매주 월요일' ? '매주' : ev.repeat,
    repeatCal: isLunar(ev) ? 'lunar' : 'solar',
    repeatEvery: ev.repeat === '매월' ? ev.repeatEvery : undefined,
    repeatUntil: ev.repeatCount ? undefined : ev.repeatUntil,
    repeatCount: ev.repeatCount,
    reminders: ev.reminder === '없음' ? [] : ev.reminder.split(', '),
    calendarId: ev.calendarId,
    color: eventColor(ev, cals),
    location: ev.location ?? '',
    memo: ev.memo ?? '',
  };
}

export function formToEventFields(v: EventFormValues): Omit<Event, 'id'> {
  const repeating = v.repeat !== '없음';
  return {
    title: v.title.trim(),
    allDay: v.allDay,
    date: v.date,
    endDate: v.endDate,
    start: v.start,
    end: v.end,
    timezone: v.timezone,
    repeat: v.repeat,
    repeatCal: isLunar(v) ? 'lunar' : undefined,
    repeatEvery: v.repeat === '매월' && (v.repeatEvery ?? 1) > 1 ? v.repeatEvery : undefined,
    weekday: v.repeat === '매주' ? toDate(v.date).getDay() : undefined,
    repeatUntil: repeating ? v.repeatUntil : undefined,
    repeatCount: repeating ? v.repeatCount : undefined,
    reminder: v.reminders.join(', ') || '없음',
    calendarId: v.calendarId,
    color: v.color,
    location: v.location.trim() || undefined,
    memo: v.memo.trim() || undefined,
  };
}

function repeatText(v: EventFormValues): string {
  if (v.repeat === '없음') return '없음';
  const end = v.repeatCount ? ` · ${v.repeatCount}회` : v.repeatUntil ? ` · ${fieldDate(v.repeatUntil)}까지` : '';
  return `${repeatLabel({ ...v, repeatCal: isLunar(v) ? 'lunar' : 'solar' })}${end}`;
}

function cmpDT(a: { date: string; time: string }, b: { date: string; time: string }): number {
  if (a.date !== b.date) return a.date < b.date ? -1 : 1;
  return a.time.localeCompare(b.time);
}

function isRangeValid(v: EventFormValues): boolean {
  if (v.allDay) return v.endDate >= v.date;
  if (v.endDate < v.date) return false;
  if (v.endDate === v.date) return cmpDT({ date: v.date, time: v.end }, { date: v.date, time: v.start }) > 0;
  return true;
}

const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

function addMinutes(date: string, time: string, minutes: number): { date: string; time: string } {
  const total = toMin(time) + minutes;
  const rest = ((total % 1440) + 1440) % 1440;
  return { date: shiftISO(date, Math.floor(total / 1440)), time: `${pad2(Math.floor(rest / 60))}:${pad2(rest % 60)}` };
}

// 시작을 옮기면 일정 길이를 유지한 채 종료도 함께 옮긴다. 종료가 시작보다 빠르면 시작+30분으로 보정.
export function applyPatch(prev: EventFormValues, p: Partial<EventFormValues>): EventFormValues {
  const out = { ...prev, ...p };
  if ((out.date !== prev.date || out.start !== prev.start) && p.endDate === undefined && p.end === undefined) {
    if (out.allDay) out.endDate = shiftISO(out.date, daysBetween(prev.date, prev.endDate));
    else {
      const length = daysBetween(prev.date, prev.endDate) * 1440 + toMin(prev.end) - toMin(prev.start);
      const end = addMinutes(out.date, out.start, Math.max(length, 5));
      out.endDate = end.date;
      out.end = end.time;
    }
  }
  if (!isRangeValid(out)) {
    if (out.allDay) out.endDate = out.date;
    else {
      const end = addMinutes(out.date, out.start, 30);
      out.endDate = end.date;
      out.end = end.time;
    }
  }
  return out;
}

// 바뀐 항목 — 저장하지 않고 닫을 때와 반복 범위 선택에 사용
export function formDiffs(v: EventFormValues, orig: Event, cals: SharedCalendar[], occ?: string): { field: string; from: string; to: string }[] {
  const o = eventToFormValues(orig, cals, occ);
  const pairs: [string, string, string, boolean][] = [
    ['제목', o.title || '(없음)', v.title.trim() || '(없음)', o.title !== v.title.trim()],
    ['종일', o.allDay ? '켜짐' : '꺼짐', v.allDay ? '켜짐' : '꺼짐', o.allDay !== v.allDay],
    ['시작 날짜', fieldDate(o.date), fieldDate(v.date), o.date !== v.date],
    ['종료 날짜', fieldDate(o.endDate), fieldDate(v.endDate), o.endDate !== v.endDate],
    ['시작 시간', o.start, v.start, o.start !== v.start],
    ['종료 시간', o.end, v.end, o.end !== v.end],
    ['시간대', tzLabel(o.timezone), tzLabel(v.timezone), o.timezone !== v.timezone],
    ['반복', repeatText(o), repeatText(v), repeatText(o) !== repeatText(v)],
    ['알림', o.reminders.join(', ') || '없음', v.reminders.join(', ') || '없음', o.reminders.join(', ') !== v.reminders.join(', ')],
    ['캘린더', calendarLabel(o.calendarId, cals), calendarLabel(v.calendarId, cals), o.calendarId !== v.calendarId],
    ['장소', o.location || '(없음)', v.location || '(없음)', (o.location || '') !== (v.location || '')],
    ['메모', o.memo || '(없음)', v.memo || '(없음)', (o.memo || '') !== (v.memo || '')],
    ['색상', COLOR_NAMES[o.color], COLOR_NAMES[v.color], o.color !== v.color],
  ];
  return pairs.filter(([, , , diff]) => diff).map(([field, from, to]) => ({ field, from, to }));
}
