// 시간표(주·일 보기) 배치 계산 — 겹치는 약속 나누기, 종일 막대 줄 나누기 (순수 함수)
import { DayEvent, eventsOn } from './day-events';
import { daysBetween, spanDays } from './repeat-ops';
import { Event } from './types';

export const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

// 종일·여러 날 일정은 시간표가 아니라 위쪽 종일 줄에 놓는다
export const isStrip = (e: Event) => e.allDay || spanDays(e) > 0;

export const duration = (e: Event) => Math.max(15, toMin(e.end) - toMin(e.start));

export interface Block {
  item: DayEvent;
  col: number;
  cols: number;
}

export function layoutBlocks(list: DayEvent[]): Block[] {
  const out: Block[] = [];
  let group: Block[] = [];
  let ends: number[] = []; // 열마다 마지막 약속이 끝나는 시각
  const close = () => {
    for (const b of group) b.cols = ends.length;
    group = [];
    ends = [];
  };
  for (const item of list.filter((d) => !isStrip(d.event))) {
    const start = toMin(item.event.start);
    if (ends.length && ends.every((e) => e <= start)) close();
    let col = ends.findIndex((e) => e <= start);
    if (col < 0) col = ends.length;
    ends[col] = start + duration(item.event);
    const block = { item, col, cols: 1 };
    group.push(block);
    out.push(block);
  }
  close();
  return out;
}

export interface Bar {
  item: DayEvent;
  from: number; // 0~6
  to: number;
  lane: number;
}

// 주 보기 종일 줄 — 여러 날 일정은 이어진 막대 하나로, 지난주에 시작한 일정은 일요일부터
export function layoutBars(events: Event[], week: string[]): Bar[] {
  const bars: Bar[] = [];
  week.forEach((iso, from) => {
    for (const item of eventsOn(events, iso)) {
      const start = item.occ ?? item.event.date;
      if (!isStrip(item.event) || (start !== iso && from > 0)) continue;
      const to = Math.min(6, daysBetween(week[0], start) + spanDays(item.event));
      let lane = 0;
      while (bars.some((b) => b.lane === lane && b.to >= from && b.from <= to)) lane++;
      bars.push({ item, from, to, lane });
    }
  });
  return bars;
}

// 시간표가 시작하는 시각 — 보통 7시, 더 이른 약속이 있으면 그 시각부터
export function firstHour(blocks: Block[]): number {
  return blocks.reduce((h, b) => Math.min(h, Math.floor(toMin(b.item.event.start) / 60)), 7);
}
