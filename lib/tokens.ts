// 틴톨 디자인 토큰 — 디자인 원본 TinTol.html(design_handoff_tintol_calendar)의 색·글꼴 값
export const C = {
  bg: '#faf9f6', // 화면·시트 배경
  ink: '#1d1c1a', // 본문, 선택된 버튼
  sub: '#6b6862', // 보조 글자
  faint: '#a8a49c', // 요일·음력·빈 상태
  line: '#e4e1da', // 선·테두리
  accent: '#d05f43',
  saturday: '#3d74d6',
  accentSoft: '#ffe5de',
  selCol: 'rgba(255,229,222,0.45)', // 주 보기에서 고른 날의 세로줄
  track: '#ece9e3', // 월·주·일 전환 배경
  box: '#f6f4f0', // 반복 상자
  memo: '#f5f3ef',
  bar: '#f2f0eb', // 10년 막대 배경
  soft: '#f0eee9', // 취소·닫기 버튼
  switchOff: '#e0ddd6',
  danger: '#bd413f',
  dangerSoft: '#ffece9',
  white: '#ffffff',
  scrim: 'rgba(20,18,15,0.35)',
} as const;

// 일정 색상 4가지 — 진한 색(막대·점)과 옅은 색(시간표 배경)
export const EVENT_COLORS = ['#d05f43', '#00a166', '#4d84df', '#af7c00'] as const;
export const EVENT_SOFT = ['#ffe7df', '#dbf6e7', '#e1f0ff', '#f9edd5'] as const;
export const COLOR_NAMES = ['주황', '초록', '파랑', '황토'] as const;

// 요일 줄의 순서대로: 일요일은 주황, 토요일은 파랑
export const WEEKEND_COLOR: Record<number, { color: string } | undefined> = { 0: { color: C.accent }, 6: { color: C.saturday } };
