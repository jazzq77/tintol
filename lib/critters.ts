// 시간대마다 바뀌는 위쪽 곤충 (순수 데이터)
import { toISO } from './date';
import { kv } from './kv';

export type Critter = 'owl' | 'caterpillar' | 'ant' | 'bee' | 'butterfly' | 'ladybug' | 'cricket' | 'firefly';

// 시작 시각(시) 순서. 다음 항목이 시작되기 직전까지 나온다
const SLOTS: [number, Critter][] = [
  [0, 'owl'],
  [5, 'caterpillar'],
  [7, 'ant'],
  [9, 'bee'],
  [12, 'butterfly'],
  [15, 'ladybug'],
  [18, 'cricket'],
  [21, 'firefly'],
];

export function critterAt(now: Date): Critter {
  const h = now.getHours();
  return SLOTS.reduce((cur, [from, c]) => (h >= from ? c : cur), SLOTS[0][1]);
}

export const CRITTER_NAMES: Record<Critter, string> = {
  owl: '부엉이',
  caterpillar: '애벌레',
  ant: '개미',
  bee: '꿀벌',
  butterfly: '나비',
  ladybug: '무당벌레',
  cricket: '귀뚜라미',
  firefly: '반딧불이',
};

// 설정의 '곤충 보이기'
const KEY = 'tintol:critter:v1';
export const loadCritterOn = (): Promise<boolean> =>
  kv
    .getItem(KEY)
    .then((v) => v !== 'off')
    .catch(() => true);
export const saveCritterOn = (on: boolean): void => {
  kv.setItem(KEY, on ? 'on' : 'off').catch(() => {}); // 기억하지 못해도 다음에 다시 보일 뿐이다
};

// 인사 — 아침·점심·저녁마다 처음 한 번만
const GREETINGS = [
  { from: 5, to: 12, key: 'morning', text: '좋은 아침' },
  { from: 12, to: 15, key: 'noon', text: '맛점 하세요.' },
  { from: 18, to: 21, key: 'evening', text: '행복한 저녁 되셔용' },
];
export interface Greeting {
  id: string; // 날짜와 때 — 이미 인사했는지 구분
  text: string;
}
export function greetingAt(now: Date): Greeting | null {
  const h = now.getHours();
  const g = GREETINGS.find((x) => h >= x.from && h < x.to);
  return g ? { id: `${toISO(now)}:${g.key}`, text: g.text } : null;
}

const GREETED = 'tintol:greeted:v1';
// 아직 하지 않은 인사면 true를 돌려주고 한 것으로 기억한다
export async function takeGreeting(id: string): Promise<boolean> {
  try {
    if ((await kv.getItem(GREETED)) === id) return false;
    await kv.setItem(GREETED, id);
    return true;
  } catch {
    return false;
  }
}

// 가끔 건네는 한마디 — 밤 9시부터 새벽 5시 전까지는 잠자리 인사만
const DAY_WORDS = ['안녕', '반가워', '좋은일 있을거야', '행복해', '사랑해', '잘 될거야'];
const NIGHT_WORDS = ['내꿈꿔', '잘자', '널 사랑해'];
export function whisperAt(now: Date, last?: string, pick = Math.random()): string {
  const h = now.getHours();
  const words = (h >= 21 || h < 5 ? NIGHT_WORDS : DAY_WORDS).filter((w) => w !== last); // 같은 말을 잇달아 하지 않는다
  return words[Math.floor(pick * words.length)];
}
// 다음 한마디까지 기다리는 시간(ms). 화면을 연 뒤 첫 한마디는 조금 일찍 건넨다
export const whisperDelay = (first: boolean, pick = Math.random()): number => (first ? 12000 + pick * 13000 : 45000 + pick * 55000);
