// 특정 시간대의 날짜·시각 → 실제 시점(ms)
const formats = new Map<string, Intl.DateTimeFormat>(); // 만드는 비용이 커서 시간대별로 하나만 둔다

function offsetAt(ms: number, tz: string): number {
  let f = formats.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
    });
    formats.set(tz, f);
  }
  const parts = f.formatToParts(new Date(ms));
  const v = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  return Date.UTC(v('year'), v('month') - 1, v('day'), v('hour') % 24, v('minute'), v('second')) - ms;
}

// tz를 생략하면 기기 시간대
export function zonedToEpoch(iso: string, time: string, tz?: string): number {
  const local = new Date(`${iso}T${time}:00`).getTime();
  try {
    if (!tz || tz === Intl.DateTimeFormat().resolvedOptions().timeZone) return local;
    const wall = Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10), +time.slice(0, 2), +time.slice(3, 5));
    const first = wall - offsetAt(wall, tz);
    const result = wall - offsetAt(first, tz); // 서머타임 경계 보정
    return Number.isFinite(result) ? result : local;
  } catch {
    return local;
  }
}

// 실제 시점(ms) → 특정 시간대의 날짜·시각. tz를 생략하거나 모르는 시간대면 기기 시간대
export function epochToZoned(ms: number, tz?: string): { date: string; time: string } {
  let shift = -new Date(ms).getTimezoneOffset() * 60000;
  try {
    if (tz) shift = offsetAt(Math.floor(ms / 1000) * 1000, tz);
  } catch {
    /* 모르는 시간대 이름 */
  }
  const iso = new Date(ms + shift).toISOString();
  return { date: iso.slice(0, 10), time: iso.slice(11, 16) };
}
