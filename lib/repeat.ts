// 반복 요약 라벨 — 매주+요일/종료 조건을 사람이 읽는 문장으로 (예: 매주 월요일 · 2027.01.31까지)
import { WEEKDAYS } from './date';
import { RepeatRule } from './types';

export function repeatSummary(repeat: RepeatRule, weekday?: number, repeatUntil?: string): string {
  if (repeat === '없음') return '없음';
  let base: string = repeat;
  if (repeat === '매주' && weekday !== undefined) base = `매주 ${WEEKDAYS[weekday]}요일`;
  if (repeatUntil) base += ` · ${repeatUntil.replaceAll('-', '.')}까지`;
  return base;
}

export function repeatLabel(ev: { repeat: RepeatRule; weekday?: number; repeatUntil?: string }): string {
  return repeatSummary(ev.repeat, ev.weekday, ev.repeatUntil);
}
