// iCalendar 반복 규칙(RRULE) 해석과 날짜 전개 (순수 함수 — 날짜 문자열만 다룸)
import { daysBetween, shiftISO } from './repeat-ops';
import { pad2, toDate } from './date';

export interface Rule {
  freq: string;
  interval: number;
  count?: number;
  until?: string; // 원문 (20261231 또는 20261231T145959Z)
  byDay: { n: number; wd: number }[]; // n: 0=모든 주, 2=둘째, -1=마지막
  byMonthDay: number[];
  byMonth: number[];
  bySetPos: number[];
  weekStart: number;
  unsupported: boolean; // BYWEEKNO 등 전개할 수 없는 조건
}

const DAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];

export function parseRule(text: string): Rule {
  const p = new Map(
    text
      .replace(/^RRULE:/i, '')
      .split(';')
      .map((x) => x.split('=') as [string, string])
      .map(([k, v]) => [k.trim().toUpperCase(), (v ?? '').trim().toUpperCase()])
  );
  const nums = (k: string) => (p.get(k) ?? '').split(',').filter(Boolean).map(Number);
  const byDay = (p.get('BYDAY') ?? '').split(',').filter(Boolean).map((x) => ({ n: Number(x.slice(0, -2)) || 0, wd: DAYS.indexOf(x.slice(-2)) }));
  const freq = p.get('FREQ') ?? '';
  return {
    freq,
    interval: Math.max(1, Number(p.get('INTERVAL')) || 1),
    count: Number(p.get('COUNT')) || undefined,
    until: p.get('UNTIL') || undefined,
    byDay,
    byMonthDay: nums('BYMONTHDAY'),
    byMonth: nums('BYMONTH'),
    bySetPos: nums('BYSETPOS'),
    weekStart: Math.max(0, DAYS.indexOf(p.get('WKST') ?? 'MO')),
    unsupported:
      !['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'].includes(freq) ||
      byDay.some((d) => d.wd < 0) ||
      ['BYWEEKNO', 'BYYEARDAY', 'BYHOUR', 'BYMINUTE', 'BYSECOND'].some((k) => p.has(k)),
  };
}

const weekday = (iso: string) => toDate(iso).getDay();
const lastDay = (y: number, m: number) => new Date(y, m, 0).getDate();

// 한 달 안에서 규칙에 맞는 날짜들
function daysInMonth(r: Rule, y: number, m: number, baseDay: number): string[] {
  const last = lastDay(y, m);
  const all = Array.from({ length: last }, (_, i) => `${y}-${pad2(m)}-${pad2(i + 1)}`);
  const monthDay = (iso: string) => {
    const d = Number(iso.slice(8));
    return r.byMonthDay.some((x) => (x > 0 ? x : last + 1 + x) === d);
  };
  const byDay = (iso: string) => {
    const d = Number(iso.slice(8));
    const wd = weekday(iso);
    return r.byDay.some((b) => b.wd === wd && (b.n === 0 || b.n === Math.ceil(d / 7) || b.n === -Math.ceil((last - d + 1) / 7)));
  };
  if (r.byMonthDay.length && r.byDay.length) return all.filter((x) => monthDay(x) && byDay(x));
  if (r.byMonthDay.length) return all.filter(monthDay);
  if (r.byDay.length) return all.filter(byDay);
  return baseDay <= last ? [all[baseDay - 1]] : [];
}

const pickPos = (r: Rule, list: string[]) => (r.bySetPos.length ? list.filter((_, i) => r.bySetPos.some((p) => (p > 0 ? p - 1 : list.length + p) === i)) : list);

// 시작일부터 limit까지의 회차 날짜 (시작일은 항상 첫 회차). COUNT까지만 — UNTIL은 부르는 쪽에서 limit으로 넘긴다
export function expandRule(r: Rule, start: string, limit: string): string[] {
  const out = [start];
  if (r.unsupported) return out;
  const max = r.count ?? Infinity;
  const [y0, m0, d0] = start.split('-').map(Number);
  const inMonth = (iso: string) => !r.byMonth.length || r.byMonth.includes(Number(iso.slice(5, 7)));
  const weekBase = shiftISO(start, -((weekday(start) - r.weekStart + 7) % 7));
  const weekdays = (r.byDay.length ? r.byDay.map((b) => (b.wd - r.weekStart + 7) % 7) : [(weekday(start) - r.weekStart + 7) % 7]).sort((a, b) => a - b);

  for (let i = 0; out.length < max; i++) {
    const step = i * r.interval;
    let from: string; // 이 주기의 첫날
    let list: string[];
    if (r.freq === 'DAILY') {
      from = shiftISO(start, step);
      const d = Number(from.slice(8));
      const last = lastDay(Number(from.slice(0, 4)), Number(from.slice(5, 7)));
      const ok =
        inMonth(from) &&
        (!r.byDay.length || r.byDay.some((b) => b.wd === weekday(from))) &&
        (!r.byMonthDay.length || r.byMonthDay.some((x) => (x > 0 ? x : last + 1 + x) === d));
      list = ok ? [from] : [];
    } else if (r.freq === 'WEEKLY') {
      from = shiftISO(weekBase, step * 7);
      list = weekdays.map((n) => shiftISO(from, n)).filter(inMonth);
    } else if (r.freq === 'MONTHLY') {
      const n = m0 - 1 + step;
      const y = y0 + Math.floor(n / 12);
      const m = (n % 12) + 1;
      from = `${y}-${pad2(m)}-01`;
      list = inMonth(from) ? daysInMonth(r, y, m, d0) : [];
    } else {
      const y = y0 + step;
      from = `${y}-01-01`;
      if (r.byDay.some((b) => b.n) && !r.byMonth.length) list = daysInYear(r, y); // 한 해의 n번째 요일
      else {
        const months = r.byMonth.length ? [...r.byMonth].sort((a, b) => a - b) : r.byDay.length || r.byMonthDay.length ? Array.from({ length: 12 }, (_, k) => k + 1) : [m0];
        list = months.flatMap((m) => daysInMonth(r, y, m, d0));
      }
    }
    if (from > limit) break;
    for (const iso of pickPos(r, list)) {
      if (iso > start && iso <= limit && out.length < max) out.push(iso);
    }
  }
  return out;
}

function daysInYear(r: Rule, y: number): string[] {
  const total = daysBetween(`${y}-01-01`, `${y + 1}-01-01`);
  const out: string[] = [];
  for (let i = 0; i < total; i++) {
    const iso = shiftISO(`${y}-01-01`, i);
    const wd = weekday(iso);
    if (r.byDay.some((b) => b.wd === wd && (b.n === 0 || b.n === Math.floor(i / 7) + 1 || b.n === -(Math.floor((total - 1 - i) / 7) + 1)))) out.push(iso);
  }
  return out;
}
