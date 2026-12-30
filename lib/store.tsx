// 틴톨 상태 레이어 — 기기 저장소 + React Context (스펙 §5 데이터 모델)
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Alert, AppState, View } from 'react-native';
import { Text } from '@/components/text';
import { C, SkinId, applySkin } from './tokens';
import { loadSkin, saveSkin } from './skin';
import { applyUpdate, applyDelete, applyUndo, withCountEnd } from './repeat-ops';
import { repeatLabel } from './repeat';
import { todayISO } from './date';
import { Event, HistoryEntry, LastDeletedInfo, RepeatScope, SharedCalendar, ToastKind, CalendarRole } from './types';
import { loadEvents, saveEvents } from './event-storage';
import { loadHistories, saveHistories } from './history-storage';
import { loadSharedCalendars, saveSharedCalendars } from './calendar-storage';
import { rescheduleAll } from './notifications';
import { pushAll, pullAll, getAuth, getClockOffset, Snapshot } from './api';
import { mergeSnapshot } from './sync-merge';
import { getDeviceId } from './device';
import { loadTombstones, saveTombstones } from './tombstone-storage';
import { Tombstone } from './types';
import { DuplicateGroup } from './duplicates';
import { BackupData, combineBackup } from './backup-format';

interface ToastInfo {
  kind: ToastKind;
  text: string;
  seq: number;
}

interface StoreValue {
  events: Event[];
  histories: Record<string, HistoryEntry[]>;
  addHistory(date: string, entry: HistoryEntry): void;
  clearHistory(date: string): void;
  selectedDate: string;
  skin: SkinId;
  setSkin(id: SkinId): void;
  toast: ToastInfo | null;
  lastDeleted: LastDeletedInfo | null;
  sharedCalendars: SharedCalendar[];
  addCalendar(name: string): void;
  renameCalendar(id: string, newName: string): void;
  deleteCalendar(id: string): void;
  setDate(d: string): void;
  addEvent(e: Omit<Event, 'id'>): void;
  updateEvent(id: string, patch: Partial<Omit<Event, 'id'>>, scope?: RepeatScope, occDate?: string): void;
  deleteEvent(id: string, scope?: RepeatScope, occDate?: string): void;
  undoDelete(): void;
  clearToast(): void;
  mergeDuplicates(groups: DuplicateGroup[]): () => void; // 되돌리는 함수를 돌려준다
  importEvents(list: Omit<Event, 'id'>[]): void;
  importBackup(data: BackupData): { added: number; updated: number };
  restoreSnapshot(snap: { events: Event[]; calendars: SharedCalendar[]; histories: Record<string, HistoryEntry[]> }): void;
}

const StoreContext = createContext<StoreValue | null>(null);

// 시각 + 난수 — 여러 기기의 백업을 합쳐도 겹치지 않게
function newId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function sortEvents(list: Event[]): Event[] {
  return [...list].sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    if (a.allDay !== b.allDay) return a.allDay ? -1 : 1; // 종일 먼저
    if (a.start !== b.start) return a.start < b.start ? -1 : 1;
    return a.id < b.id ? -1 : 1;
  });
}

// 저장이 안 됐는데 된 것처럼 보이면 안 되므로 바로 알린다
function warnSaveFailed() {
  Alert.alert('저장하지 못했어요', '기기 저장 공간을 확인한 뒤 다시 시도해 주세요. 앱을 닫으면 방금 바꾼 내용이 사라질 수 있어요.');
}

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [events, setEvents] = useState<Event[]>([]);
  const [histories, setHistories] = useState<Record<string, HistoryEntry[]>>({});
  const [selectedDate, setSelectedDate] = useState(todayISO);
  const [toast, setToast] = useState<ToastInfo | null>(null);
  const [lastDeleted, setLastDeleted] = useState<LastDeletedInfo | null>(null);
  const [skin, setSkinId] = useState<SkinId>('classic');
  const [ready, setReady] = useState(false); // 저장된 데이터를 다 읽은 뒤에만 화면을 연다
  const [loadError, setLoadError] = useState(false);
  // AsyncStorage 하이드레이션: 마운트 후 저장된 목록 로드, 완료 전까지 저장 금지(초기 상태 덮어쓰기 방지)
  const eventsHydratedRef = useRef(false); // 이벤트 목록용
  const histHydratedRef = useRef(false); // 과거 기록용
  useEffect(() => {
    let alive = true;
    // 캘린더를 먼저 확정한 뒤 이벤트를 로드한다 (구형 데이터의 calendarId 마이그레이션에 필요)
    (async () => {
      try {
        const savedSkin = await loadSkin();
        applySkin(savedSkin); // 화면이 처음 그려지기 전에 색을 정한다
        setSkinId(savedSkin);
        const cals = await loadSharedCalendars();
        const savedEvents = await loadEvents(cals);
        const savedHistories = await loadHistories();
        if (!alive) return;
        setSharedCalendars(cals);
        setEvents(sortEvents(savedEvents));
        setHistories(savedHistories);
        calHydratedRef.current = true;
        eventsHydratedRef.current = true;
        histHydratedRef.current = true;
        // 자동 동기화가 바로 뒤에 참조하므로 효과를 기다리지 않고 채운다
        snapshotRef.current = { events: savedEvents, calendars: cals, histories: savedHistories };
        setReady(true);
      } catch {
        if (alive) setLoadError(true); // 저장도 막혀 있으므로 기존 데이터는 그대로 남는다
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  // 알림 예약 — 이벤트 변경마다 전체 재예약(웹은 no-op, 권한 없으면 예약만 생략)
  useEffect(() => {
    if (ready) rescheduleAll(events);
  }, [events, ready]);

  // 앱으로 돌아올 때 — 날짜가 바뀌었으면 '오늘'을 새 날짜로 옮기고, 다음 알림들을 다시 채운다
  const eventsRef = useRef<Event[]>([]);
  eventsRef.current = events;
  const todayRef = useRef(todayISO());
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      const now = todayISO();
      const before = todayRef.current;
      if (now !== before) {
        todayRef.current = now;
        setSelectedDate((d) => (d === before ? now : d));
      }
      if (eventsHydratedRef.current) rescheduleAll(eventsRef.current);
    });
    return () => sub.remove();
  }, []);

  // 과거 기록 변경을 AsyncStorage에 반영 (하이드레이션 완료 후에만 저장)
  const persistHistories = useCallback((next: Record<string, HistoryEntry[]>) => {
    if (histHydratedRef.current) saveHistories(next);
  }, []);

  // 공유 캘린더 변경을 AsyncStorage에 반영 (하이드레이션 완료 후에만 저장)
  const persistCalendars = useCallback((next: SharedCalendar[]) => {
    if (calHydratedRef.current) saveSharedCalendars(next).catch(warnSaveFailed);
  }, []);

  // 이벤트 변경을 AsyncStorage에 반영 (하이드레이션 완료 후에만 저장)
  const persistEvents = useCallback((next: Event[]) => {
    if (eventsHydratedRef.current) saveEvents(next).catch(warnSaveFailed);
  }, []);
  const [sharedCalendars, setSharedCalendars] = useState<SharedCalendar[]>([]);
  const calHydratedRef = useRef(false); // 공유 캘린더용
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

  const addCalendar = useCallback(
    (name: string) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      setSharedCalendars((prev) => {
        // 동명 캘린더 허용 — id로 구분하므로 이름 중복 검사 없음
        const next = [...prev, stamp<SharedCalendar>({ id: newId('cal'), name: trimmed, members: 1, role: '소유자' as CalendarRole })];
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
        const next = prev.map((c) => (c.id === id ? stamp({ ...c, name: trimmed }) : c));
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
        recordTombstones([
          { id, kind: 'calendar' },
          ...eventsRef.current.filter((ev) => ev.calendarId === id).map((ev) => ({ id: ev.id, kind: 'event' as const })),
        ]);
        // 스펙: 권한을 잃은 캘린더의 일정은 목록·과거 기록에서도 사라짐 → id 기준 제거
        setEvents((evPrev) => {
          const evNext = sortEvents(evPrev.filter((ev) => ev.calendarId !== id));
          persistEvents(evNext);
          return evNext;
        });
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

  const fireToast = useCallback((kind: ToastKind, text: string) => {
    seqRef.current += 1;
    setToast({ kind, text, seq: seqRef.current });
  }, []);

  const setDate = useCallback((d: string) => {
    setSelectedDate(d);
    setToast(null); // 날짜 변경 시 토스트 정리
  }, []);

  const addEvent = useCallback(
    (e: Omit<Event, 'id'>) => {
      const ev: Event = stamp(withCountEnd({ ...e, id: newId('e') }));
      setEvents((prev) => {
        const next = sortEvents([...prev, ev]);
        persistEvents(next);
        return next;
      });
      const today = todayISO();
      fireToast(
        'saved',
        e.repeat !== '없음'
          ? `${repeatLabel(e)} 반복으로 저장했어요`
          : e.date < today && e.date.slice(5) === today.slice(5)
            ? '10년간의 오늘에 추가됐어요'
            : '약속을 저장했어요'
      );
    },
    [fireToast, persistEvents, stamp]
  );

  const updateEvent = useCallback(
    (id: string, patch: Partial<Omit<Event, 'id'>>, scope?: RepeatScope, occDate?: string) => {
      const splitId = newId('e');
      setEvents((prev) => {
        const target = prev.find((ev) => ev.id === id);
        if (!target) return prev;
        // SCR-22 회차 연산: 이번만(분리)/이번 이후·전체(시리즈 수정) — lib/repeat-ops.ts
        const op = applyUpdate(target, patch, scope, splitId, occDate);
        let next = prev.map((ev) => (ev.id === id ? op.series ?? ev : ev));
        if (op.series === null) next = next.filter((ev) => ev.id !== id);
        if (op.splitSingle) next.push(stamp(op.splitSingle));
        next = next.map((ev) => (ev.id === id && op.series ? stamp(ev) : ev));
        next = sortEvents(next);
        persistEvents(next);
        return next;
      });
      fireToast('saved', '약속을 수정했어요');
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
      fireToast('deleted', '약속을 삭제했어요');
    },
    [fireToast, persistEvents]
  );

  const undoDelete = useCallback(() => {
    setLastDeleted((deleted) => {
      if (deleted) {
        setEvents((prev) => {
          const next = sortEvents(applyUndo(prev, deleted).map((ev) => (ev.id === deleted.event.id ? stamp(ev) : ev)));
          persistEvents(next);
          return next;
        });
        // 복원은 묘비보다 새로운 수정 — 스탬프가 묘비를 이겨 다른 기기에서도 살아남음
        tombRef.current = tombRef.current.filter((t) => !(t.kind === 'event' && t.id === deleted.event.id));
        saveTombstones(tombRef.current);
      }
      return null;
    });
    fireToast('restored', '약속을 되살렸어요');
  }, [fireToast, persistEvents, stamp]);

  // 화면들이 스토어를 구독하므로 상태가 바뀌면 모두 새 색으로 다시 그려진다
  const setSkin = useCallback((id: SkinId) => {
    applySkin(id);
    setSkinId(id);
    saveSkin(id);
  }, []);

  const clearToast = useCallback(() => setToast(null), []);

  // 다른 캘린더에서 가져온 일정 추가 — 지금 일정은 건드리지 않는다
  const importEvents = useCallback(
    (list: Omit<Event, 'id'>[]) => {
      const added = list.map((e, i) => stamp<Event>(withCountEnd({ ...e, id: `${newId('g')}-${i}` })));
      setEvents((prev) => {
        const next = sortEvents([...prev, ...added]);
        persistEvents(next);
        return next;
      });
    },
    [persistEvents, stamp]
  );

  // 겹친 약속 합치기 — 하나만 남기고 나머지는 지운 것으로 기록한다
  const mergeDuplicates = useCallback(
    (groups: DuplicateGroup[]) => {
      const before = groups.flatMap((g) => g.list);
      const ids = new Set(before.map((e) => e.id));
      const extra = groups.flatMap((g) => g.list.slice(1).map((e) => ({ id: e.id, kind: 'event' as const })));
      const put = (items: Event[]) =>
        setEvents((prev) => {
          const next = sortEvents([...prev.filter((e) => !ids.has(e.id)), ...items.map(stamp)]);
          persistEvents(next);
          return next;
        });
      put(groups.map((g) => g.merged));
      recordTombstones(extra);
      return () => {
        const back = new Set(extra.map((x) => x.id));
        tombRef.current = tombRef.current.filter((t) => !(t.kind === 'event' && back.has(t.id)));
        saveTombstones(tombRef.current);
        put(before);
      };
    },
    [persistEvents, recordTombstones, stamp]
  );

  // 백업 파일 가져오기 — 지금 일정은 지우지 않고 합친다. 같은 일정은 더 최근에 수정한 쪽을 남긴다.
  const importBackup = useCallback(
    (data: BackupData) => {
      const r = combineBackup(snapshotRef.current, data);
      const nextEvents = sortEvents(r.events);
      setEvents(nextEvents);
      persistEvents(nextEvents);
      setSharedCalendars(r.calendars);
      persistCalendars(r.calendars);
      // 백업에서 되살린 항목은 삭제 기록에서도 뺀다
      const alive = new Set([...nextEvents.map((e) => `event:${e.id}`), ...r.calendars.map((c) => `calendar:${c.id}`)]);
      tombRef.current = tombRef.current.filter((t) => !alive.has(`${t.kind}:${t.id}`));
      saveTombstones(tombRef.current);
      return { added: r.added, updated: r.updated };
    },
    [persistEvents, persistCalendars]
  );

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
    if (!ready) return; // 로컬을 다 읽기 전에 병합하면 로컬 일정이 빠진다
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
    // 로컬 로드가 끝난 뒤 1회만 실행
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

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
    skin,
    setSkin,
    toast,
    lastDeleted,
    sharedCalendars,
    addCalendar,
    renameCalendar,
    deleteCalendar,
    setDate,
    addEvent,
    updateEvent,
    deleteEvent,
    undoDelete,
    clearToast,
    mergeDuplicates,
    importEvents,
    importBackup,
    restoreSnapshot,
  };

  if (loadError) return <LoadError />;
  if (!ready) return null; // 스플래시 뒤 한순간 — 빈 목록이 깜빡이거나 읽기 전에 편집되는 것을 막는다
  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

function LoadError() {
  return (
    <View style={{ flex: 1, justifyContent: 'center', padding: 32, backgroundColor: C.bg }}>
      <Text style={{ fontSize: 20, fontWeight: '800', color: C.ink }}>저장된 일정을 읽지 못했어요</Text>
      <Text style={{ fontSize: 15, color: C.sub, marginTop: 10, lineHeight: 22 }}>
        일정은 지워지지 않고 그대로 있어요. 앱을 완전히 닫았다가 다시 열어 주세요. 계속되면 앱을 삭제하지 말고 휴대폰을 다시 시작해 보세요.
      </Text>
    </View>
  );
}

export function useStore(): StoreValue {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used inside StoreProvider');
  return ctx;
}
