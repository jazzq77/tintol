// 틴톨 데이터 모델 — 개발 명세서 §5 (Event / HistoryEntry / 화면 상태값)
export type RepeatRule = '없음' | '매일' | '매주' | '매주 월요일' | '매월' | '매년';

// SCR-22 반복 일정 적용 범위
export type RepeatScope = 'THIS_ONLY' | 'THIS_AND_AFTER' | 'ALL';

// 실행취소용 삭제 정보 — 이번만 삭제는 exDate 제거로 복원, 그 외는 레코드 재삽입
export interface LastDeletedInfo {
  event: Event;
  excludedDate?: string;
}

// SCR-23 공유 캘린더 권한
export type CalendarRole = '소유자' | '편집자' | '보기 전용';
export interface SharedCalendar {
  id: string; // 저장·액션용 고유 식별자 (이름 변경에도 유지)
  name: string;
  members: number;
  role: CalendarRole;
  updatedAt?: number; // 마지막 변경 시각(ms) — 병합 승부 기준
  updatedBy?: string; // 마지막 변경 기기 id — 동률 tiebreak
}

export interface Event {
  id: string;
  title: string; // 필수
  date: string; // YYYY-MM-DD
  start: string; // HH:mm
  end: string; // HH:mm
  allDay: boolean;
  timezone: string; // 기본 서울
  repeat: RepeatRule;
  reminder: string; // 없음 | ...
  calendarId: string; // 개인='personal' 또는 공유 캘린더 id (이름은 표시 시 조회)
  location?: string;
  memo?: string;
  endDate?: string; // 종료 날짜 (다일 일정, 기본=date)
  weekday?: number; // repeat='매주'일 때 요일 (0=일 … 6=토)
  repeatUntil?: string; // 반복 종료 조건 (YYYY-MM-DD, 없으면 종료 없음)
  repeatCal?: 'solar' | 'lunar'; // 매월·매년 반복의 달력 기준 (없으면 양력)
  repeatEvery?: number; // 임의선택 — repeat='매월'을 몇 개월마다로 넓힌다 (2~99, 없으면 1)
  repeatCount?: number; // 횟수로 끝나는 반복의 전체 횟수 — 실제 종료일은 repeatUntil에 함께 저장
  color?: number; // 색상 번호 0~3 (없으면 캘린더에서 정함)
  exDates?: string[]; // 반복 시리즈에서 제외된 회차 날짜 (SCR-22 '이번만' 삭제·분리 — iCalendar EXDATE 방식)
  sourceId?: string; // 구글에서 가져온 일정의 원래 식별자 — 다시 가져올 때 중복을 막는 기준
  updatedAt?: number; // 마지막 변경 시각(ms) — 기기 간 병합 시 항목별 신규 승부 기준
  updatedBy?: string; // 마지막 변경 기기 id — 타임스탬프 동률 시 결정적 tiebreak
}

// 삭제 묘비 — hard delete 대신 "언제 어느 기기가 지웠는지"만 남겨 병합 시 부활을 막음
export interface Tombstone {
  id: string;
  kind: 'event' | 'calendar';
  deletedAt: number; // ms
  deletedBy: string; // 기기 id
}

export interface HistoryEntry {
  year: number;
  label: string; // 상대 라벨 (예: 1년 전)
  time: string; // HH:mm 또는 '종일'
  title: string;
  calendar: string;
}

export type ToastKind = 'saved' | 'deleted' | 'restored';

export interface LastDeleted {
  event: Event;
}

// SCR-20: 편집 중 저장하지 않은 변경 (field, from, to)
export interface PendingChange {
  field: string;
  from: string;
  to: string;
}
