// 오늘결 디자인 토큰 — 개발 명세서 §2 (색상·타이포·반경·간격)
export const C = {
  ink: '#202731', // 본문 텍스트
  navy: '#23374a', // 포인트/선택
  rust: '#804324', // 과거 기록 강조
  sub: '#535d67', // 보조 텍스트
  bg: '#fffefa', // 화면 배경
  listBg: '#f2f0eb', // 목록 화면 배경
  card: '#eaf0f5', // 상세 카드 배경
  pastCard: '#f8ede3', // 과거 기록 카드 배경
  fieldBg: '#f5f3ef', // 입력 필드 배경
  divider: '#e3e0d8', // 구분선
  toggleTrack: '#e8e6e0',
  delBg: '#fbeeed',
  delText: '#8c302c',
  delBorder: '#e6c9c6',
  restoredRow: '#f2f6ee', // 복원 행 강조
  green: '#3d6b4f', // 초록 (편집자 배지)
  white: '#ffffff',
} as const;

export const F = {
  status: 15,
  monthLabel: 13,
  dateTitle: 32,
  section: 22,
  count: 14,
  rowTime: 15,
  rowTitle: 17,
  rowSub: 13,
  histYear: 15,
  body: 14,
  head: 16,
  sheetTitle: 20,
  emptyMsg: 16,
  label: 12,
  small: 12,
} as const;

export const R = {
  pill: 26,
  addBtn: 15,
  dayField: 12,
  delBtn: 12,
  field: 9,
  sheet: 22,
  toast: 11,
  emptyCard: 12,
  badge: 9,
  emptyCta: 11,
} as const;

export const S = {
  timeCol: 74,
  dayGap: 12,
  dayW: 44,
  dayH: 56,
  addBtn: 52,
  rowMinH: 52,
  titleH: 48,
  tabPadT: 10,
  tabPadB: 26,
  homebarW: 134,
  homebarH: 5,
  sheetPad: 12,
  sheetPadX: 20,
  sheetPadB: 30,
  toastBottom: 110,
} as const;
