// 틴톨 디자인 토큰 — 기본 스킨은 디자인 원본 TinTol.html(design_handoff_tintol_calendar)의 색 값
// 스킨을 바꾸면 C의 값이 통째로 바뀐다. 색을 쓰는 스타일은 themed()로 감싸야 새 색으로 다시 만들어진다.
export interface Palette {
  dark: boolean; // 상태바·내비게이션 바 글자를 밝게
  bg: string; // 화면·시트 배경
  card: string; // 배경 위에 올라온 판 (아래 시트, 입력칸, 말풍선)
  ink: string; // 본문, 선택된 버튼
  onInk: string; // ink 위의 글자
  inkPress: string;
  sub: string; // 보조 글자
  faint: string; // 요일·음력·빈 상태
  line: string; // 선·테두리
  accent: string;
  onAccent: string;
  sunday: string;
  saturday: string;
  accentSoft: string;
  selCol: string; // 주 보기에서 고른 날의 세로줄
  track: string; // 월·주·일 전환 배경
  thumb: string; // 전환 버튼에서 고른 칸
  box: string; // 반복 상자
  memo: string;
  bar: string; // 10년 막대 배경
  soft: string; // 취소·닫기 버튼
  switchOff: string;
  danger: string;
  onDanger: string;
  dangerSoft: string;
  scrim: string;
  paper: string; // 넘길 때 보이는 종이 뒷면
  shine: string; // 종이가 휜 자리의 빛
  glow: string; // 어두운 배경에서 곤충이 묻히지 않게 두르는 빛
}
interface Skin {
  name: string;
  colors: Palette;
  soft: readonly string[]; // 일정 색 4가지의 옅은 바탕
}

const classic: Palette = {
  dark: false,
  bg: '#faf9f6',
  card: '#ffffff',
  ink: '#1d1c1a',
  onInk: '#faf9f6',
  inkPress: '#33312d',
  sub: '#6b6862',
  faint: '#a8a49c',
  line: '#e4e1da',
  accent: '#d05f43',
  onAccent: '#ffffff',
  sunday: '#d05f43',
  saturday: '#3d74d6',
  accentSoft: '#ffe5de',
  selCol: 'rgba(255,229,222,0.45)',
  track: '#ece9e3',
  thumb: '#ffffff',
  box: '#f6f4f0',
  memo: '#f5f3ef',
  bar: '#f2f0eb',
  soft: '#f0eee9',
  switchOff: '#e0ddd6',
  danger: '#bd413f',
  onDanger: '#ffffff',
  dangerSoft: '#ffece9',
  scrim: 'rgba(20,18,15,0.35)',
  paper: '#f3efe6',
  shine: 'rgba(255,255,255,0.8)',
  glow: 'transparent',
};

export const SKINS = {
  classic: { name: '기본', colors: classic, soft: ['#ffe7df', '#dbf6e7', '#e1f0ff', '#f9edd5'] },
  black: {
    name: '블랙',
    colors: {
      dark: true,
      bg: '#121213',
      card: '#1c1c1e',
      ink: '#f3f1ec',
      onInk: '#121213',
      inkPress: '#d5d3ce',
      sub: '#b9b6af',
      faint: '#8b8881',
      line: '#33322f',
      accent: '#ec7f62',
      onAccent: '#1a0f0b',
      sunday: '#ec7f62',
      saturday: '#82a9f5',
      accentSoft: '#40261f',
      selCol: 'rgba(236,127,98,0.13)',
      track: '#242426',
      thumb: '#3b3b3e',
      box: '#1e1e20',
      memo: '#29292b',
      bar: '#29292b',
      soft: '#2b2b2d',
      switchOff: '#48474a',
      danger: '#ff8f88',
      onDanger: '#1f0b0a',
      dangerSoft: '#3a2120',
      scrim: 'rgba(0,0,0,0.6)',
      paper: '#2a2a2d',
      shine: 'rgba(255,255,255,0.13)',
      glow: 'rgba(255,255,255,0.75)',
    },
    soft: ['#4d2a20', '#123f2c', '#20395f', '#46360d'],
  },
  lavender: {
    name: '라벤더',
    colors: {
      ...classic,
      bg: '#f4f0fb',
      ink: '#241d33',
      onInk: '#f8f5fd',
      inkPress: '#3c3352',
      sub: '#635a75',
      faint: '#988fab',
      line: '#ddd5ec',
      accent: '#7a55c7',
      accentSoft: '#e6dbfa',
      selCol: 'rgba(214,199,245,0.4)',
      track: '#e6dff3',
      box: '#efe9f9',
      memo: '#f3eefb',
      bar: '#efe9f8',
      soft: '#eae3f6',
      switchOff: '#d5cbe7',
      scrim: 'rgba(28,20,45,0.38)',
      paper: '#e8e0f5',
    },
    soft: ['#ffddd1', '#cdf2de', '#d3e6ff', '#faeac6'],
  },
  cherry: {
    name: '벚꽃',
    colors: {
      ...classic,
      bg: '#fdf1f4',
      ink: '#331d24',
      onInk: '#fff6f8',
      inkPress: '#4d3039',
      sub: '#75585f',
      faint: '#ad8d96',
      line: '#f0d9df',
      accent: '#c23c6d',
      accentSoft: '#fbd9e4',
      selCol: 'rgba(248,196,213,0.36)',
      track: '#f6e1e7',
      box: '#fbeaee',
      memo: '#fcf0f3',
      bar: '#faeaee',
      soft: '#f8e5ea',
      switchOff: '#ecccd5',
      scrim: 'rgba(45,18,28,0.36)',
      paper: '#f8e3e8',
    },
    soft: ['#ffdbcf', '#cdf2de', '#d3e6ff', '#faeac6'],
  },
} satisfies Record<string, Skin>;
export type SkinId = keyof typeof SKINS;

// 지금 스킨의 색
export const C: Palette = { ...classic };

// 일정 색상 4가지 — 진한 색(막대·점)은 어느 스킨에서나 같고, 옅은 색(시간표 배경)은 스킨을 따른다
export const EVENT_COLORS = ['#d05f43', '#00a166', '#4d84df', '#af7c00'] as const;
export const EVENT_SOFT: string[] = [...SKINS.classic.soft];
export const COLOR_NAMES = ['주황', '초록', '파랑', '황토'] as const;

// 요일 줄의 순서대로: 일요일은 붉은색, 토요일은 파랑
export const WEEKEND_COLOR: Record<number, { color: string } | undefined> = { 0: { color: C.sunday }, 6: { color: C.saturday } };

let version = 0;
export function applySkin(id: SkinId): void {
  const skin: Skin = SKINS[id];
  Object.assign(C, skin.colors);
  EVENT_SOFT.splice(0, EVENT_SOFT.length, ...skin.soft);
  WEEKEND_COLOR[0] = { color: C.sunday };
  WEEKEND_COLOR[6] = { color: C.saturday };
  version++;
}

// 스킨이 바뀐 뒤 처음 읽을 때 스타일을 다시 만든다
export function themed<T extends object>(make: () => T): T {
  let built = -1;
  let styles: T;
  return new Proxy({} as T, {
    get(_, key) {
      if (built !== version) {
        styles = make();
        built = version;
      }
      return styles[key as keyof T];
    },
  });
}
