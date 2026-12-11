// 틴톨 상태 레이어 — mock 데이터 + React Context (스펙 §5 데이터 모델)
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { applyUpdate, applyDelete, applyUndo, isOccurrenceOn } from './repeat-ops';
import { Event, HistoryEntry, LastDeletedInfo, RepeatRule, RepeatScope, SharedCalendar, ToastKind, CalendarRole } from './types';
import { loadRecentLocations, saveRecentLocations } from './recent-locations';
import { loadEvents, saveEvents } from './event-storage';
import { loadHistories, saveHistories } from './history-storage';
import { loadSharedCalendars, saveSharedCalendars } from './calendar-storage';
import { PERSONAL_CAL_ID } from './calendars';
import { rescheduleAll } from './notifications';
import { pushAll, pullAll, getAuth, getClockOffset, Snapshot } from './api';
import { mergeSnapshot } from './sync-merge';
import { getDeviceId } from './device';
import { loadTombstones, saveTombstones } from './tombstone-storage';
import { Tombstone } from './types';

interface ToastInfo {
  kind: ToastKind;
  seq: number;
}

interface StoreValue {
  events: Event[];
  histories: Record<string, HistoryEntry[]>;
  addHistory(date: string, entry: HistoryEntry): void;
  clearHistory(date: string): void;
  selectedDate: string;
  toast: ToastInfo | null;
  lastDeleted: LastDeletedInfo | null;
  restoredId: string | null;
  showBadge: boolean;
  scope: RepeatScope | null;
  setScope(s: RepeatScope | null): void;
  sharedCalendars: SharedCalendar[];
  addCalendar(name: string): void;
  renameCalendar(id: string, newName: string): void;
  deleteCalendar(id: string): void;
  inviteMember(id: string): void;
  recentLocations: string[];
  addRecentLocation(loc: string): void;
  setDate(d: string): void;
  addEvent(e: Omit<Event, 'id'>): void;
  updateEvent(id: string, patch: Partial<Omit<Event, 'id'>>, scope?: RepeatScope, occDate?: string): void;
  deleteEvent(id: string, scope?: RepeatScope, occDate?: string): void;
  undoDelete(): void;
  clearToast(): void;
  clearBadge(): void;
  ensureDemoEvent(): string;
  restoreSnapshot(snap: { events: Event[]; calendars: SharedCalendar[]; histories: Record<string, HistoryEntry[]> }): void;
}

const StoreContext = createContext<StoreValue | null>(null);

// 시나리오 시드 — SCR-21(12/15)의 2건. 12/14는 SCR-01처럼 빈 날짜로 시작.
const SEED_EVENTS: Event[] = [
  {
    id: 'e-hospital',
    title: '병원 예약',
    date: '2026-12-15',
    start: '11:00',
    end: '12:00',
    allDay: false,
    timezone: 'Asia/Seoul',
    repeat: '없음' as RepeatRule,
    reminder: '없음',
    calendarId: PERSONAL_CAL_ID,
  },
  {
    id: 'e-dinner',
    title: '가족 저녁 식사',
    date: '2026-12-15',
    start: '19:00',
    end: '20:30',
    allDay: false,
    timezone: 'Asia/Seoul',
    repeat: '없음' as RepeatRule,
    reminder: '없음',
    calendarId: 'cal-family',
  },
  // SCR-22 데모 — 반복 일정(매주 월요일). 삭제·저장 시 범위 선택 시트가 선행됨
  {
    id: 'e-standup',
    title: '주간 회의',
    date: '2026-12-21',
    start: '10:00',
    end: '11:00',
    allDay: false,
    timezone: 'Asia/Seoul',
    repeat: '매주' as RepeatRule,
    weekday: 1,
    reminder: '없음',
    calendarId: PERSONAL_CAL_ID,
  },
];

// SCR-23 공유 캘린더 시드 — 소유자/편집자/보기 전용 각 1개 (첫 실행 기본값)
const SEED_CALENDARS: SharedCalendar[] = [
  { id: 'cal-family', name: '가족 캘린더', members: 3, role: '소유자' },
  { id: 'cal-team', name: '프로젝트 팀 캘린더', members: 6, role: '편집자' },
  { id: 'cal-book', name: '독서 모임 캘린더', members: 8, role: '보기 전용' },
];

// SCR-01/13/21의 과거 기록(지난 10년의 이 날짜)
const SEED_HISTORIES: Record<string, HistoryEntry[]> = {
  '2026-12-14': [
    { year: 2025, label: '1년 전', time: '14:00', title: '연말 전시 관람', calendar: '개인' },
    { year: 2022, label: '4년 전', time: '종일', title: '겨울 여행', calendar: '개인' },
  ],
  '2026-12-15': [
    { year: 2024, label: '2년 전', time: '15:00', title: '연말 보고서 제출', calendar: '개인' },
    { year: 2021, label: '5년 전', time: '19:30', title: '동창 모임', calendar: '개인' },
  ],
};

const DEMO_EVENT_ID = 'e-deadline';
const DEMO_DATE = '2026-12-14';

function sortEvents(list: Event[]): Event[] {
  return [...list].sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    if (a.allDay !== b.allDay) return a.allDay ? -1 : 1; // 종일 먼저
    if (a.start !== b.start) return a.start < b.start ? -1 : 1;
    return a.id < b.id ? -1 : 1;
  });
}

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [events, setEvents] = useState<Event[]>(SEED_EVENTS);
  const [histories, setHistories] = useState<Record<string, HistoryEntry[]>>(SEED_HISTORIES);
  const [selectedDate, setSelectedDate] = useState(DEMO_DATE);
  const [toast, setToast] = useState<ToastInfo | null>(null);
  const [lastDeleted, setLastDeleted] = useState<LastDeletedInfo | null>(null);
  const [restoredId, setRestoredId] = useState<string | null>(null);
  const [recentLocations, setRecentLocations] = useState<string[]>([
    '강남 사무실 4층 회의실',
    '스타벅스 시청점',
    '우리 집',
  ]);
  // AsyncStorage 하이드레이션: 마운트 후 저장된 목록 로드, 완료 전까지 저장 금지(초기 상태 덮어쓰기 방지)
  const hydratedRef = useRef(false); // 장소 목록용
  const eventsHydratedRef = useRef(false); // 이벤트 목록용
  const histHydratedRef = useRef(false); // 과거 기록용
  useEffect(() => {
    let alive = true;
    loadRecentLocations().then((saved) => {
      if (!alive) return;
      hydratedRef.current = true;
      if (saved.length > 0) setRecentLocations(saved);
    });
    // 이벤트·공유 캘린더: 구형(이름만) 저장 데이터의 calendarId 마이그레이션을 위해
    // 캘린더를 먼저 확정한 뒤 이벤트를 로드한다(체이닝)
    loadSharedCalendars()
      .then((cals) => {
        if (!alive) return null;
        calHydratedRef.current = true;
        const effective = cals.length > 0 ? cals : SEED_CALENDARS;
        setSharedCalendars(effective);
        if (cals.length === 0) saveSharedCalendars(SEED_CALENDARS);
        return loadEvents(effective);
      })
      .then((savedEvents) => {
        if (!alive || savedEvents === null) return;
        eventsHydratedRef.current = true;
        if (savedEvents.length > 0) setEvents(sortEvents(savedEvents));
      });
    // 과거 기록: 저장된 값이 있으면 시드 대신 사용, 없으면 시드를 저장해 이후 변경부터 유지
    loadHistories().then((saved) => {
      if (!alive) return;
      histHydratedRef.current = true;
      if (Object.keys(saved).length > 0) setHistories(saved);
      else saveHistories(SEED_HISTORIES);
    });
    // 공유 캘린더 로드는 위 이벤트 체이닝에서 처리
    return () => {
      alive = false;
    };
  }, []);

  // 알림 예약 — 이벤트 변경마다 전체 재예약(웹은 no-op, 권한 없으면 예약만 생략)
  useEffect(() => {
    rescheduleAll(events);
  }, [events]);

  // 과거 기록 변경을 AsyncStorage에 반영 (하이드레이션 완료 후에만 저장)
  const persistHistories = useCallback((next: Record<string, HistoryEntry[]>) => {
    if (histHydratedRef.current) saveHistories(next);
  }, []);

  // 공유 캘린더 변경을 AsyncStorage에 반영 (하이드레이션 완료 후에만 저장)
  const persistCalendars = useCallback((next: SharedCalendar[]) => {
    if (calHydratedRef.current) saveSharedCalendars(next);
  }, []);

  const addCalendar = useCallback(
    (name: string) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      setSharedCalendars((prev) => {
        // 동명 캘린더 허용 — id로 구분하므로 이름 중복 검사 없음
        const next = [...prev, { id: `cal-${Date.now()}`, name: trimmed, members: 1, role: '소유자' as CalendarRole }];
        persistCalendars(next);
        return next;
      });
    },
    [persistCalendars]
  );

  const renameCalendar = useCallback(
    (id: string, newName: string) => {
      const trimmed = newName.trim();
      if (!trimmed) return;
      setSharedCalendars((prev) => {
        const target = prev.find((c) => c.id === id);
        if (!target || target.name === trimmed) return prev;
        const next = prev.map((c) => (c.id === id ? { ...c, name: trimmed } : c));
        persistCalendars(next);
        // calendarId로 참조하므로 이벤트 재작성 불필요 — 이름은 표시 시점에 조회됨
        return next;
      });
    },
    [persistCalendars]
  );

  const deleteCalendar = useCallback(
    (id: string) => {
      setSharedCalendars((prev) => {
        const target = prev.find((c) => c.id === id);
        if (!target) return prev;
        const next = prev.filter((c) => c.id !== id);
        persistCalendars(next);
        // 스펙: 권한을 잃은 캘린더의 일정은 목록·과거 기록에서도 사라짐 → id 기준 제거
        setEvents((evPrev) => {
          const evNext = sortEvents(evPrev.filter((ev) => ev.calendarId !== id));
          if (eventsHydratedRef.current) saveEvents(evNext);
          return evNext;
        });
        return next;
      });
    },
    [persistCalendars]
  );

  const inviteMember = useCallback(
    (id: string) => {
      setSharedCalendars((prev) => {
        const next = prev.map((c) => (c.id === id ? { ...c, members: Math.min(c.members + 1, 999) } : c));
        persistCalendars(next);
        return next;
      });
    },
    [persistCalendars]
  );

  const addHistory = useCallback(
    (date: string, entry: HistoryEntry) => {
      setHistories((prev) => {
        const next = { ...prev, [date]: [...(prev[date] ?? []), entry] };
        persistHistories(next);
        return next;
      });
    },
    [persistHistories]
  );

  const clearHistory = useCallback(
    (date: string) => {
      setHistories((prev) => {
        if (!(date in prev)) return prev;
        const next = { ...prev };
        delete next[date];
        persistHistories(next);
        return next;
      });
    },
    [persistHistories]
  );

  // 이벤트 변경을 AsyncStorage에 반영 (하이드레이션 완료 후에만 저장)
  const persistEvents = useCallback((next: Event[]) => {
    if (eventsHydratedRef.current) saveEvents(next);
  }, []);
  const [sharedCalendars, setSharedCalendars] = useState<SharedCalendar[]>(SEED_CALENDARS);
  const [showBadge, setShowBadge] = useState(false);
  const calHydratedRef = useRef(false); // 공유 캘린더용
  const [scope, setScopeState] = useState<RepeatScope | null>(null);
  const seqRef = useRef(0);

  // ── 자동 동기화 상태 ──
  const pullingRef = useRef(false); // pull 중 push 스킵 (루프 방지)
  const bootSyncRef = useRef(false); // 시작 pull 시도 전 push 금지 (구형 로컬이 서버를 덮는 것 방지)
  const snapshotRef = useRef<Snapshot>({ events: [], calendars: [], histories: {} });
  const lastSyncJsonRef = useRef<string | null>(null); // 마지막 동기화 내용 — 동일하면 push 스킵 (루프 방지)
  const pushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const deviceIdRef = useRef(''); // 타임스탬프 동률 시 결정적 tiebreak용 기기 id
  const tombRef = useRef<Tombstone[]>([]); // 삭제 묘비 — hard delete 대신 기록, 병합 시 부활 방지

  // 기기 id 로드 + 로컬 묘비 복원 (마운트 1회)
  useEffect(() => {
    getDeviceId().then((id) => {
      deviceIdRef.current = id;
    });
    loadTombstones().then((t) => {
      tombRef.current = t;
    });
  }, []);

  // 최신 스냅샷 유지 — push 시 이 참조값 사용
  useEffect(() => {
    snapshotRef.current = { events, calendars: sharedCalendars, histories };
  }, [events, sharedCalendars, histories]);

  // 항목 스탬프 — 병합 시 항목별 신규 승부 기준 (updatedAt + 기기 id)
  // 시각은 서버 수신 시각 정규화에 대비해 서버 시계 도메인(local + 오프셋)으로 찍음
  const stamp = useCallback(
    <T extends { updatedAt?: number; updatedBy?: string }>(item: T): T => ({
      ...item,
      updatedAt: Date.now() + getClockOffset(),
      updatedBy: deviceIdRef.current,
    }),
    []
  );

  // 삭제 묘비 기록 — 병합 시 "삭제가 수정보다 새로우면" 항목이 부활하지 않음
  const recordTombstones = useCallback((removed: Array<{ id: string; kind: Tombstone['kind'] }>) => {
    if (removed.length === 0) return;
    const now = Date.now() + getClockOffset(); // 서버 시계 도메인 — 기기 시계 오차 무력화
    tombRef.current = [
      ...tombRef.current,
      ...removed.map((r) => ({ id: r.id, kind: r.kind, deletedAt: now, deletedBy: deviceIdRef.current })),
    ];
    saveTombstones(tombRef.current);
  }, []);

  // 일정 저장·수정·삭제 후 자동 백업 — 1.5초 디바운스, fire-and-forget (네트워크 실패가 로컬 저장을 막지 않음)
  const scheduleSync = useCallback(() => {
    if (pushTimerRef.current) clearTimeout(pushTimerRef.current);
    pushTimerRef.current = setTimeout(() => {
      const snap: Snapshot = { ...snapshotRef.current, tombstones: tombRef.current };
      const json = JSON.stringify(snap);
      if (json === lastSyncJsonRef.current) return; // pull로 받은 내용과 동일 — push 스킵 (루프 방지)
      getAuth()
        .then((a) => {
          if (!a || pullingRef.current) return; // 로그아웃·가져오기 중 — 조용히 스킵
          return pushAll(snap).then(() => {
            lastSyncJsonRef.current = json;
          });
        })
        .catch(() => {
          /* 오프라인·서버 꺼짐 — 조용히 스킵 (다음 변경 시 재시도) */
        });
    }, 1500);
  }, []);

  const fireToast = useCallback((kind: ToastKind) => {
    seqRef.current += 1;
    setToast({ kind, seq: seqRef.current });
  }, []);

  const setDate = useCallback((d: string) => {
    setSelectedDate(d);
    setToast(null); // 날짜 변경 시 토스트 정리
    setScopeState(null); // 날짜 변경 시 범위 선택 상태 초기화
  }, []);

  const setScope = useCallback((s: RepeatScope | null) => setScopeState(s), []);

  const addEvent = useCallback(
    (e: Omit<Event, 'id'>) => {
      const ev: Event = stamp({ ...e, id: `e-${Date.now()}` });
      setEvents((prev) => {
        const next = sortEvents([...prev, ev]);
        persistEvents(next);
        return next;
      });
      fireToast('saved');
    },
    [fireToast, persistEvents, stamp]
  );

  const updateEvent = useCallback(
    (id: string, patch: Partial<Omit<Event, 'id'>>, scope?: RepeatScope, occDate?: string) => {
      setEvents((prev) => {
        const target = prev.find((ev) => ev.id === id);
        if (!target) return prev;
        // SCR-22 회차 연산: 이번만(분리)/이번 이후·전체(시리즈 수정) — lib/repeat-ops.ts
        const op = applyUpdate(target, patch, scope, `e-${Date.now()}-one`, occDate);
        let next = prev.map((ev) => (ev.id === id ? op.series ?? ev : ev));
        if (op.series === null) next = next.filter((ev) => ev.id !== id);
        if (op.splitSingle) next.push(stamp(op.splitSingle));
        next = next.map((ev) => (ev.id === id && op.series ? stamp(ev) : ev));
        next = sortEvents(next);
        persistEvents(next);
        return next;
      });
      fireToast('saved');
    },
    [fireToast, persistEvents]
  );

  const deleteEvent = useCallback(
    (id: string, scope?: RepeatScope, occDate?: string) => {
      setEvents((prev) => {
        const target = prev.find((ev) => ev.id === id);
        if (!target) return prev;
        // SCR-22 회차 연산: 이번만(exDate)/이번 이후(repeatUntil 종료)/전체(레코드 삭제)
        const op = applyDelete(target, scope, occDate);
        setLastDeleted({ event: target, excludedDate: op.excludedDate ?? undefined });
        let next: Event[];
        if (op.excludedDate) {
          // 이번만 삭제 — 시리즈는 유지, 이번 회차만 제외
          next = prev.map((ev) => (ev.id === id ? stamp({ ...ev, exDates: [...(ev.exDates ?? []), op.excludedDate!] }) : ev));
        } else {
          next = op.series === null ? prev.filter((ev) => ev.id !== id) : prev.map((ev) => (ev.id === id ? stamp(op.series!) : ev));
          if (op.series === null) recordTombstones([{ id, kind: 'event' }]); // hard delete — 묘비로 다른 기기 부활 방지
        }
        next = sortEvents(next);
        persistEvents(next);
        return next;
      });
      fireToast('deleted');
    },
    [fireToast, persistEvents]
  );

  const undoDelete = useCallback(() => {
    setLastDeleted((deleted) => {
      if (deleted) {
        setEvents((prev) => {
          const next = sortEvents(applyUndo(prev, deleted));
          persistEvents(next);
          return next;
        });
        // 복원은 묘비보다 새로운 수정 — 스탬프가 묘비를 이겨 다른 기기에서도 살아남음
        tombRef.current = tombRef.current.filter((t) => !(t.kind === 'event' && t.id === deleted.event.id));
        saveTombstones(tombRef.current);
        setRestoredId(deleted.event.id);
        setShowBadge(true); // SCR-18 상세 복원 배지
      }
      return null;
    });
    fireToast('restored');
  }, [fireToast, persistEvents, stamp]);

  const clearToast = useCallback(() => setToast(null), []);
  const clearBadge = useCallback(() => setShowBadge(false), []);

  const addRecentLocation = useCallback((loc: string) => {
    setRecentLocations((prev) => {
      const next = [loc, ...prev.filter((x) => x !== loc)].slice(0, 5); // 최대 5개 유지
      if (hydratedRef.current) saveRecentLocations(next); // 하이드레이션 완료 후에만 저장
      return next;
    });
  }, []);

  // SCR 딥링크(jump)용 데모 일정 보장 — SCR-04 이후 상태 재현에 사용
  const ensureDemoEvent = useCallback((): string => {
    const exists = events.some((ev) => ev.id === DEMO_EVENT_ID);
    if (!exists) {
      const demo: Event = {
        id: DEMO_EVENT_ID,
        title: '프로젝트 최종 마감(확정)',
        date: DEMO_DATE,
        start: '09:00',
        end: '10:00',
        allDay: false,
        timezone: 'Asia/Seoul',
        repeat: '없음' as RepeatRule,
        reminder: '없음',
        calendarId: PERSONAL_CAL_ID,
      };
      setEvents((prev) => {
        const next = sortEvents([...prev, demo]);
        persistEvents(next);
        return next;
      });
    }
    return DEMO_EVENT_ID;
  }, [events, persistEvents]);

  // 서버 복원 — 스냅샷으로 로컬 전체 교체 (sanitize 없음: 서버 데이터는 저장 시점의 검증된 값)
  const restoreSnapshot = useCallback(
    (snap: { events: Event[]; calendars: SharedCalendar[]; histories: Record<string, HistoryEntry[]> }) => {
      const nextEvents = sortEvents(snap.events ?? []);
      setEvents(nextEvents);
      persistEvents(nextEvents);
      const nextHist = snap.histories ?? {};
      setHistories(nextHist);
      persistHistories(nextHist);
      if ((snap.calendars ?? []).length > 0) {
        setSharedCalendars(snap.calendars);
        persistCalendars(snap.calendars);
      }
    },
    [persistEvents, persistHistories, persistCalendars]
  );

  // 앱 시작 시 자동 동기화 — 로그인 상태에서 서버 스냅샷을 가져와 항목별 병합 (최초 1회)
  // 전체 교체(구 last-write-wins) 대신 lib/sync-merge.ts의 mergeSnapshot으로:
  //   ① id 합집합(어느 한쪽만 있어도 유지) ② 같은 id는 updatedAt 승 ③ 동률은 기기 id 사전순
  //   ④ 삭제는 묘비로 판정 — 묘비가 수정보다 새로우면 제거(부활 방지)
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const a = await getAuth();
        if (!a || !alive) return; // 로그아웃 상태 — 조용히 스킵
        pullingRef.current = true;
        const snap = await pullAll();
        if (!alive) return;
        const merged = mergeSnapshot(
          { ...snapshotRef.current, tombstones: tombRef.current },
          {
            events: snap.events ?? [],
            calendars: snap.calendars ?? [],
            histories: snap.histories ?? {},
            tombstones: snap.tombstones ?? [],
          }
        );
        lastSyncJsonRef.current = JSON.stringify({ ...merged }); // 병합 결과는 push하지 않음 (루프 방지)
        tombRef.current = merged.tombstones;
        saveTombstones(merged.tombstones);
        const nextEvents = sortEvents(merged.events);
        setEvents(nextEvents);
        persistEvents(nextEvents);
        setHistories(merged.histories);
        persistHistories(merged.histories);
        if (merged.calendars.length > 0) {
          setSharedCalendars(merged.calendars);
          persistCalendars(merged.calendars);
        }
      } catch {
        /* 서버 꺼짐·오프라인 — 조용히 스킵 */
      } finally {
        pullingRef.current = false;
        bootSyncRef.current = true; // 시작 pull 완료 후부터 push 허용
      }
    })();
    return () => {
      alive = false;
    };
    // 최초 마운트 1회만 실행
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 로컬 데이터 변경 → 자동 백업 예약 (하이드레이션·시작 pull 완료 후에만)
  useEffect(() => {
    if (!eventsHydratedRef.current || !histHydratedRef.current || !calHydratedRef.current) return;
    if (!bootSyncRef.current) return;
    scheduleSync();
  }, [events, histories, sharedCalendars, scheduleSync]);

  const value: StoreValue = {
    events,
    histories,
    addHistory,
    clearHistory,
    selectedDate,
    toast,
    lastDeleted,
    restoredId,
    showBadge,
    scope,
    setScope,
    sharedCalendars,
    addCalendar,
    renameCalendar,
    deleteCalendar,
    inviteMember,
    recentLocations,
    addRecentLocation,
    setDate,
    addEvent,
    updateEvent,
    deleteEvent,
    undoDelete,
    clearToast,
    clearBadge,
    ensureDemoEvent,
    restoreSnapshot,
  };

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): StoreValue {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used inside StoreProvider');
  return ctx;
}
