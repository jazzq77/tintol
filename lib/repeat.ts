// 반복 라벨 — 목록 옆 표시(매년 · 음력)와 저장 알림에 사용
import { Event } from './types';

export function repeatLabel(ev: Pick<Event, 'repeat' | 'repeatCal'>): string {
  if (ev.repeat === '없음') return '';
  if (ev.repeat === '매일') return '매일';
  return `${ev.repeat === '매주 월요일' ? '매주' : ev.repeat} · ${ev.repeatCal === 'lunar' ? '음력' : '양력'}`;
}
