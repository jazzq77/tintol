// 반복 라벨 — 목록 옆 표시(매년 · 음력)와 저장 알림에 사용
import { Event } from './types';

export const MAX_EVERY = 99; // 임의선택에서 고를 수 있는 가장 긴 간격(개월)

export function repeatLabel(ev: Pick<Event, 'repeat' | 'repeatCal' | 'repeatEvery'>): string {
  if (ev.repeat === '없음') return '';
  if (ev.repeat === '매일') return '매일';
  const every = ev.repeat === '매월' && (ev.repeatEvery ?? 1) > 1 ? `${ev.repeatEvery}개월마다` : '';
  return `${every || (ev.repeat === '매주 월요일' ? '매주' : ev.repeat)} · ${ev.repeatCal === 'lunar' ? '음력' : '양력'}`;
}
