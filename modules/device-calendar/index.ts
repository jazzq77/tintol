// 안드로이드 폰에 동기화된 구글 캘린더 읽기 (iOS·웹에는 없음 — null)
import { requireOptionalNativeModule } from 'expo';

export interface DeviceCalendar {
  id: string;
  name: string;
  account: string;
  color: number;
  owned: boolean; // 구독한 캘린더(공휴일 등)가 아니라 직접 쓰는 캘린더
}

export interface DeviceEvent {
  id: string;
  syncId: string | null;
  uid: string | null;
  title: string | null;
  notes: string | null;
  location: string | null;
  start: number | null;
  end: number | null;
  duration: string | null; // 반복 일정은 end 대신 길이(P3600S)
  allDay: boolean;
  tz: string | null;
  rrule: string | null;
  rdate: string | null;
  exdate: string | null;
  originalId: string | null; // 반복 일정에서 따로 바뀐 회차면 원래 일정
  originalSyncId: string | null;
  originalStart: number | null;
  cancelled: boolean;
  color: number;
  reminders: number[]; // 시작 전 분
}

interface DeviceCalendarModule {
  getGoogleCalendars(): Promise<DeviceCalendar[]>;
  getEvents(calendarId: string): Promise<DeviceEvent[]>;
}

export default requireOptionalNativeModule<DeviceCalendarModule>('DeviceCalendar');
