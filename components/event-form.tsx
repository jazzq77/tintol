// 일정 폼 공통 — 시작/종료(날짜+시간), 반복(+요일·종료 조건), 알림(다중 오프셋), 시간대(검색형 IANA) 선택기
// 웹 호환: 네이티브 datetimepicker 미사용, 전부 순수 RN 바텀시트로 구현
// 검증: 종료 ≥ 시작 (같은 날짜면 종료 시간 > 시작 시간), 위반 시 자동 보정(+30분)
import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { PropRow, RadioOption, SheetModal, StripScroll, TitleField, Toggle } from './components';
import { useStore } from '@/lib/store';
import { C } from '@/lib/tokens';
import { Event, RepeatRule, SharedCalendar } from '@/lib/types';
import { PERSONAL_CAL_ID, calendarColor, calendarLabel } from '@/lib/calendars';
import { TZ_OPTIONS, tzLabel, tzPreview } from '@/lib/timezones';
import { daysBetween, shiftISO, spanDays } from '@/lib/repeat-ops';
import { repeatSummary } from '@/lib/repeat';
import { fieldDate, WEEKDAYS } from '@/lib/date';

/* ---------- 폼 값 모델 ---------- */
export interface EventFormValues {
  title: string;
  allDay: boolean;
  date: string; // 시작 날짜
  endDate: string; // 종료 날짜
  start: string; // HH:mm
  end: string; // HH:mm
  timezone: string; // IANA
  repeat: RepeatRule;
  weekday?: number; // repeat='매주'일 때 (0=일 … 6=토)
  repeatUntil?: string; // 반복 종료 조건
  reminders: string[]; // [] = 없음
  calendarId: string; // 개인='personal' 또는 공유 캘린더 id
  location?: string;
  memo?: string;
}

export const REMINDER_OPTIONS = ['정시', '10분 전', '30분 전', '1시간 전', '2시간 전', '하루 전', '이틀 전', '1주 전'];

export const defaultFormValues = (date: string): EventFormValues => ({
  title: '',
  allDay: false,
  date,
  endDate: date,
  start: '09:00',
  end: '10:00',
  timezone: 'Asia/Seoul',
  repeat: '없음',
  reminders: [],
  calendarId: PERSONAL_CAL_ID,
});

// occ: 반복 일정의 특정 회차를 열었을 때 그 회차 날짜로 채운다
export function eventToFormValues(ev: Event, occ?: string): EventFormValues {
  const date = occ ?? ev.date;
  return {
    title: ev.title,
    allDay: ev.allDay,
    date,
    endDate: shiftISO(date, spanDays(ev)),
    start: ev.start,
    end: ev.end,
    timezone: ev.timezone,
    repeat: ev.repeat,
    weekday: ev.weekday,
    repeatUntil: ev.repeatUntil,
    reminders: ev.reminder === '없음' ? [] : ev.reminder.split(', '),
    calendarId: ev.calendarId,
    location: ev.location,
    memo: ev.memo,
  };
}

export function formToEventFields(v: EventFormValues): Partial<Omit<Event, 'id'>> {
  return {
    title: v.title.trim(),
    allDay: v.allDay,
    date: v.date,
    endDate: v.endDate,
    start: v.start,
    end: v.end,
    timezone: v.timezone,
    repeat: v.repeat,
    weekday: v.repeat === '매주' ? v.weekday : undefined,
    repeatUntil: v.repeatUntil,
    reminder: v.reminders.length ? v.reminders.join(', ') : '없음',
    calendarId: v.calendarId,
    location: v.location,
    memo: v.memo,
  };
}

/* ---------- 검증 · 자동 보정 ---------- */
function cmpDT(a: { date: string; time: string }, b: { date: string; time: string }): number {
  if (a.date !== b.date) return a.date < b.date ? -1 : 1;
  return a.time.localeCompare(b.time);
}

export function isRangeValid(v: EventFormValues): boolean {
  if (v.allDay) return v.endDate >= v.date;
  if (v.endDate < v.date) return false;
  if (v.endDate === v.date) return cmpDT({ date: v.date, time: v.end }, { date: v.date, time: v.start }) > 0;
  return true;
}

const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

function addMinutes(date: string, time: string, minutes: number): { date: string; time: string } {
  const total = toMin(time) + minutes;
  const rest = ((total % 1440) + 1440) % 1440;
  return { date: shiftISO(date, Math.floor(total / 1440)), time: `${pad(Math.floor(rest / 60))}:${pad(rest % 60)}` };
}

// 시작을 옮기면 일정 길이를 유지한 채 종료도 함께 옮긴다. 종료가 시작보다 빠르면 시작+30분으로 보정.
export function applyPatch(prev: EventFormValues, p: Partial<EventFormValues>): EventFormValues {
  const out = { ...prev, ...p };
  // 매주 반복: 시작 날짜와 요일을 항상 맞춘다
  if (out.repeat === '매주') {
    if (p.date !== undefined || out.weekday === undefined) out.weekday = new Date(`${out.date}T00:00:00`).getDay();
    else out.date = shiftISO(out.date, (out.weekday - new Date(`${out.date}T00:00:00`).getDay() + 7) % 7);
  }
  if ((out.date !== prev.date || out.start !== prev.start) && p.endDate === undefined && p.end === undefined) {
    if (out.allDay) out.endDate = shiftISO(out.date, daysBetween(prev.date, prev.endDate));
    else {
      const length = daysBetween(prev.date, prev.endDate) * 1440 + toMin(prev.end) - toMin(prev.start);
      const end = addMinutes(out.date, out.start, Math.max(length, 5));
      out.endDate = end.date;
      out.end = end.time;
    }
  }
  if (!isRangeValid(out)) {
    if (out.allDay) out.endDate = out.date;
    else {
      const end = addMinutes(out.date, out.start, 30);
      out.endDate = end.date;
      out.end = end.time;
    }
  }
  return out;
}

export function useEventFormValues(init: EventFormValues): [EventFormValues, (p: Partial<EventFormValues>) => void] {
  const [v, setV] = useState<EventFormValues>(init);
  const patch = (p: Partial<EventFormValues>) => setV((prev) => applyPatch(prev, p));
  return [v, patch];
}

/* ---------- 반복 변경 감지 (SCR-20 pendingChanges · SCR-22 범위 선행 판정) ---------- */
export function formDiffs(v: EventFormValues, orig: Event, cals: SharedCalendar[], occ?: string): { field: string; from: string; to: string }[] {
  const o = eventToFormValues(orig, occ);
  const pairs: [string, string, string, boolean][] = [
    ['제목', o.title || '(없음)', v.title.trim() || '(없음)', o.title !== v.title.trim()],
    ['종일', o.allDay ? '켜짐' : '꺼짐', v.allDay ? '켜짐' : '꺼짐', o.allDay !== v.allDay],
    ['시작 날짜', fieldDate(o.date), fieldDate(v.date), o.date !== v.date],
    ['종료 날짜', fieldDate(o.endDate), fieldDate(v.endDate), o.endDate !== v.endDate],
    ['시작 시간', o.start, v.start, o.start !== v.start],
    ['종료 시간', o.end, v.end, o.end !== v.end],
    ['시간대', tzLabel(o.timezone), tzLabel(v.timezone), o.timezone !== v.timezone],
    [
      '반복',
      repeatSummary(o.repeat, o.weekday, o.repeatUntil),
      repeatSummary(v.repeat, v.weekday, v.repeatUntil),
      o.repeat !== v.repeat || o.weekday !== v.weekday || o.repeatUntil !== v.repeatUntil,
    ],
    ['알림', o.reminders.join(', ') || '없음', v.reminders.join(', ') || '없음', o.reminders.join(', ') !== v.reminders.join(', ')],
    ['캘린더', calendarLabel(o.calendarId, cals), calendarLabel(v.calendarId, cals), o.calendarId !== v.calendarId],
    ['장소', o.location || '(없음)', v.location || '(없음)', (o.location || '') !== (v.location || '')],
    ['메모', o.memo || '(없음)', v.memo || '(없음)', (o.memo || '') !== (v.memo || '')],
  ];
  return pairs.filter(([, , , diff]) => diff).map(([field, from, to]) => ({ field, from, to }));
}

/* ---------- 선택기 키 ---------- */
type PickerKey = 'start' | 'end' | 'repeat' | 'reminder' | 'tz' | 'calendar' | 'location' | 'memo' | null;

/* ---------- 월 달력 ---------- */
function pad(n: number) {
  return String(n).padStart(2, '0');
}

export function MonthCalendar({ selected, onPick }: { selected: string; onPick: (iso: string) => void }) {
  const init = selected ? new Date(`${selected}T00:00:00`) : new Date();
  const [ym, setYm] = useState({
    y: Number.isNaN(init.getTime()) ? new Date().getFullYear() : init.getFullYear(),
    m: Number.isNaN(init.getTime()) ? new Date().getMonth() : init.getMonth(),
  });
  const daysInMonth = new Date(ym.y, ym.m + 1, 0).getDate();
  const lead = new Date(ym.y, ym.m, 1).getDay();
  const cells: (string | null)[] = [
    ...Array.from({ length: lead }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => `${ym.y}-${pad(ym.m + 1)}-${pad(i + 1)}`),
  ];
  return (
    <View>
      <View style={sh.calHead}>
        <Pressable onPress={() => setYm((p) => ({ ...p, y: p.y - 1 }))} hitSlop={8} accessibilityLabel="이전 해">
          <Text style={sh.calNav}>«</Text>
        </Pressable>
        <Pressable onPress={() => setYm((p) => ({ y: p.m === 0 ? p.y - 1 : p.y, m: p.m === 0 ? 11 : p.m - 1 }))} hitSlop={8}>
          <Text style={sh.calNav}>‹</Text>
        </Pressable>
        <Text style={sh.calMonth}>
          {ym.y}년 {ym.m + 1}월
        </Text>
        <Pressable onPress={() => setYm((p) => ({ y: p.m === 11 ? p.y + 1 : p.y, m: p.m === 11 ? 0 : p.m + 1 }))} hitSlop={8}>
          <Text style={sh.calNav}>›</Text>
        </Pressable>
        <Pressable onPress={() => setYm((p) => ({ ...p, y: p.y + 1 }))} hitSlop={8} accessibilityLabel="다음 해">
          <Text style={sh.calNav}>»</Text>
        </Pressable>
      </View>
      <View style={sh.calWeek}>
        {WEEKDAYS.map((w) => (
          <Text key={w} style={sh.calWeekDay}>
            {w}
          </Text>
        ))}
      </View>
      <View style={sh.calGrid}>
        {cells.map((iso, i) =>
          iso === null ? (
            <View key={`e${i}`} style={sh.calCell} />
          ) : (
            <Pressable key={iso} style={[sh.calCell, iso === selected && sh.calCellSel]} onPress={() => onPick(iso)}>
              <Text style={[sh.calDay, iso === selected && { color: C.white }]}>{Number(iso.slice(8, 10))}</Text>
            </Pressable>
          )
        )}
      </View>
    </View>
  );
}

/* ---------- 시간 선택 (시 + 5분 단위) ---------- */
const HOURS = Array.from({ length: 24 }, (_, i) => pad(i));
const MINUTES = Array.from({ length: 12 }, (_, i) => pad(i * 5));
const CHIP_STEP = 56; // 칩 너비 48 + 간격 8

function ChipStrip({ options, value, suffix, onPick }: { options: string[]; value: string; suffix: string; onPick: (v: string) => void }) {
  const index = Math.max(0, options.indexOf(value));
  return (
    <StripScroll startX={(index - 2) * CHIP_STEP} contentContainerStyle={{ gap: 8 }} style={{ marginTop: 8 }}>
      {options.map((o) => (
        <Pressable key={o} style={[sh.chip, sh.timeChip, o === value && sh.chipSel]} onPress={() => onPick(o)} accessibilityLabel={`${o}${suffix}`}>
          <Text style={[sh.chipTxt, o === value && { color: C.white }]}>{o}</Text>
        </Pressable>
      ))}
    </StripScroll>
  );
}

function TimePicker({ value, onPick }: { value: string; onPick: (t: string) => void }) {
  const [h, m] = value.split(':');
  const minutes = MINUTES.includes(m) ? MINUTES : [...MINUTES, m].sort();
  return (
    <>
      <Text style={sh.sectionLabel}>시간 {value}</Text>
      <ChipStrip options={HOURS} value={h} suffix="시" onPick={(x) => onPick(`${x}:${m}`)} />
      <ChipStrip options={minutes} value={m} suffix="분" onPick={(x) => onPick(`${h}:${x}`)} />
    </>
  );
}

/* ---------- 시작/종료 날짜·시간 시트 ---------- */
function DateTimeSheet({
  title,
  allDay,
  date,
  time,
  onApply,
  onClose,
}: {
  title: string;
  allDay: boolean;
  date: string;
  time: string;
  onApply: (date: string, time: string) => void;
  onClose: () => void;
}) {
  const [d, setD] = useState(date);
  const [t, setT] = useState(time);
  return (
    <SheetModal
      onClose={onClose}
      footer={
        <View style={sh.btnRow}>
          <Pressable style={sh.btnGhost} onPress={onClose}>
            <Text style={sh.btnGhostTxt}>취소</Text>
          </Pressable>
          <Pressable
            style={sh.btnPrimary}
            onPress={() => onApply(d, t)}
          >
            <Text style={sh.btnPrimaryTxt}>적용</Text>
          </Pressable>
        </View>
      }
    >
      <Text style={sh.sheetTitle}>{title}</Text>
      <Text style={sh.sheetBody}>{allDay ? '날짜를' : '날짜와 시간을'} 선택해 주세요.</Text>
      <MonthCalendar selected={d} onPick={setD} />
      {!allDay && <TimePicker value={t} onPick={setT} />}
    </SheetModal>
  );
}

/* ---------- 반복 시트 ---------- */
const REPEAT_OPTIONS: RepeatRule[] = ['없음', '매일', '매주', '매월', '매년'];

function RepeatSheet({
  value,
  weekday,
  startWeekday,
  until,
  onApply,
  onClose,
}: {
  value: RepeatRule;
  weekday?: number;
  startWeekday: number;
  until?: string;
  onApply: (repeat: RepeatRule, weekday?: number, repeatUntil?: string) => void;
  onClose: () => void;
}) {
  const [repeat, setRepeat] = useState<RepeatRule>(value);
  const [wd, setWd] = useState<number>(weekday ?? startWeekday);
  const [untilMode, setUntilMode] = useState<'none' | 'date'>(until ? 'date' : 'none');
  const [untilDate, setUntilDate] = useState<string>(until ?? '');

  const apply = () => {
    onApply(repeat, repeat === '매주' ? wd : undefined, repeat !== '없음' && untilMode === 'date' && untilDate ? untilDate : undefined);
  };

  return (
    <SheetModal
      onClose={onClose}
      footer={
        <View style={sh.btnRow}>
          <Pressable style={sh.btnGhost} onPress={onClose}>
            <Text style={sh.btnGhostTxt}>취소</Text>
          </Pressable>
          <Pressable style={sh.btnPrimary} onPress={apply}>
            <Text style={sh.btnPrimaryTxt}>적용</Text>
          </Pressable>
        </View>
      }
    >
      <Text style={sh.sheetTitle}>반복</Text>
      <Text style={sh.sheetBody}>반복 주기를 선택해 주세요.</Text>
      <View style={{ marginTop: 6 }}>
        {REPEAT_OPTIONS.map((r) => (
          <RadioOption
            key={r}
            label={r === '매주' ? '매주 (요일 선택)' : r}
            selected={repeat === r}
            onSelect={() => setRepeat(r)}
          />
        ))}
      </View>
      {repeat === '매주' && (
        <>
          <Text style={sh.sectionLabel}>반복 요일</Text>
          <View style={sh.chipWrap}>
            {WEEKDAYS.map((w, i) => (
              <Pressable key={w} style={[sh.chip, wd === i && sh.chipSel]} onPress={() => setWd(i)}>
                <Text style={[sh.chipTxt, wd === i && { color: C.white }]}>{w}</Text>
              </Pressable>
            ))}
          </View>
        </>
      )}
      {repeat !== '없음' && (
        <>
          <Text style={sh.sectionLabel}>종료 조건</Text>
          <View style={sh.untilRow}>
            <Pressable style={[sh.untilChip, untilMode === 'none' && sh.chipSel]} onPress={() => setUntilMode('none')}>
              <Text style={[sh.chipTxt, untilMode === 'none' && { color: C.white }]}>종료 없음</Text>
            </Pressable>
            <Pressable style={[sh.untilChip, untilMode === 'date' && sh.chipSel]} onPress={() => setUntilMode('date')}>
              <Text style={[sh.chipTxt, untilMode === 'date' && { color: C.white }]}>날짜 지정</Text>
            </Pressable>
          </View>
          {untilMode === 'date' && (
            <MonthCalendar selected={untilDate} onPick={setUntilDate} />
          )}
          {untilMode === 'date' && !untilDate && (
            <Text style={sh.hintTxt}>종료 날짜를 선택하면 반복이 그날까지 진행돼요.</Text>
          )}
        </>
      )}
    </SheetModal>
  );
}

/* ---------- 알림 시트 (다중 선택) ---------- */
function ReminderSheet({
  selected,
  onApply,
  onClose,
}: {
  selected: string[];
  onApply: (reminders: string[]) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<string[]>(selected);
  const toggle = (r: string) => setDraft((prev) => (prev.includes(r) ? prev.filter((x) => x !== r) : [...prev, r]));
  return (
    <SheetModal
      onClose={onClose}
      footer={
        <View style={sh.btnRow}>
          <Pressable style={sh.btnGhost} onPress={onClose}>
            <Text style={sh.btnGhostTxt}>취소</Text>
          </Pressable>
          <Pressable style={sh.btnPrimary} onPress={() => onApply(draft)}>
            <Text style={sh.btnPrimaryTxt}>적용</Text>
          </Pressable>
        </View>
      }
    >
      <Text style={sh.sheetTitle}>알림</Text>
      <Text style={sh.sheetBody}>여러 개를 함께 선택할 수 있어요.</Text>
      <View style={sh.chipWrap}>
        {REMINDER_OPTIONS.map((r) => (
          <Pressable key={r} style={[sh.chip, draft.includes(r) && sh.chipSel]} onPress={() => toggle(r)}>
            <Text style={[sh.chipTxt, draft.includes(r) && { color: C.white }]}>{r}</Text>
          </Pressable>
        ))}
      </View>
    </SheetModal>
  );
}

/* ---------- 시간대 시트 (검색형 IANA 목록) ---------- */
function TzSheet({
  value,
  onApply,
  onClose,
}: {
  value: string;
  onApply: (tz: string) => void;
  onClose: () => void;
}) {
  const [q, setQ] = useState('');
  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return TZ_OPTIONS;
    return TZ_OPTIONS.filter(
      (t) => t.label.toLowerCase().includes(needle) || t.id.toLowerCase().includes(needle)
    );
  }, [q]);
  return (
    <SheetModal
      onClose={onClose}
      footer={
        <View style={sh.btnRow}>
          <Pressable style={sh.btnGhost} onPress={onClose}>
            <Text style={sh.btnGhostTxt}>닫기</Text>
          </Pressable>
        </View>
      }
    >
      <Text style={sh.sheetTitle}>시간대</Text>
      <TextInput
        style={sh.search}
        value={q}
        onChangeText={setQ}
        placeholder="도시 또는 영문 검색 (예: 런던, London)"
        placeholderTextColor={C.sub}
      />
      <ScrollView style={sh.tzList} nestedScrollEnabled keyboardShouldPersistTaps="handled">
        {list.map((t) => (
          <Pressable
            key={t.id}
            style={[sh.tzRow, t.id === value && sh.tzRowSel]}
            onPress={() => onApply(t.id)}
          >
            <Text style={[sh.tzLabel, t.id === value && { color: C.navy }]}>{t.label}</Text>
            <Text style={sh.tzId}>{t.id}</Text>
            <Text style={sh.tzPreview}>{tzPreview(t.id)}</Text>
          </Pressable>
        ))}
        {list.length === 0 && <Text style={sh.hintTxt}>검색 결과가 없어요.</Text>}
      </ScrollView>
    </SheetModal>
  );
}

/* ---------- 캘린더 선택 시트 — 기본(개인) + 직접 만든 캘린더 ---------- */
function CalendarSheet({ value, onApply, onClose }: { value: string; onApply: (v: string) => void; onClose: () => void }) {
  const store = useStore();
  const options = [PERSONAL_CAL_ID, ...store.sharedCalendars.map((c) => c.id)].map((id) => ({
    value: id,
    name: calendarLabel(id, store.sharedCalendars),
    color: calendarColor(id, store.sharedCalendars),
  }));
  return (
    <SheetModal
      onClose={onClose}
      footer={
        <View style={sh.btnRow}>
          <Pressable style={sh.btnGhost} onPress={onClose}>
            <Text style={sh.btnGhostTxt}>닫기</Text>
          </Pressable>
        </View>
      }
    >
      <Text style={sh.sheetTitle}>캘린더</Text>
      <Text style={sh.sheetBody}>이 일정을 기록할 캘린더를 선택해 주세요. 새 캘린더는 설정에서 만들 수 있어요.</Text>
      <View style={{ marginTop: 6 }}>
        {options.map((o) => (
          <Pressable key={o.value} style={[sh.calRow, o.value === value && sh.tzRowSel]} onPress={() => onApply(o.value)}>
            <View style={[sh.calDot, { backgroundColor: o.color }]} />
            <View style={{ flex: 1 }}>
              <Text style={[sh.calName, o.value === value && { color: C.navy }]}>{o.name}</Text>
            </View>
            {o.value === value && <Text style={sh.calCheck}>✓</Text>}
          </Pressable>
        ))}
      </View>
    </SheetModal>
  );
}

/* ---------- 장소 시트 — 자유 입력 + 최근 장소 (지도·지오코딩 API 미사용) ---------- */
function LocationSheet({
  value,
  recents,
  onApply,
  onClose,
}: {
  value?: string;
  recents: string[];
  onApply: (v?: string) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(value ?? '');
  return (
    <SheetModal
      onClose={onClose}
      footer={
        <View style={sh.btnRow}>
          <Pressable
            style={sh.btnGhost}
            onPress={() => {
              setDraft('');
              onApply(undefined); // 장소 제거
            }}
          >
            <Text style={sh.btnGhostTxt}>제거</Text>
          </Pressable>
          <Pressable style={sh.btnPrimary} onPress={() => onApply(draft.trim() || undefined)}>
            <Text style={sh.btnPrimaryTxt}>적용</Text>
          </Pressable>
        </View>
      }
    >
      <Text style={sh.sheetTitle}>장소</Text>
      <Text style={sh.sheetBody}>장소를 입력하거나 최근 장소를 선택해 주세요.</Text>
      <TextInput
        style={sh.search}
        value={draft}
        onChangeText={setDraft}
        placeholder="장소 입력 (예: 강남 사무실)"
        placeholderTextColor={C.sub}
      />
      {recents.length > 0 && (
        <>
          <Text style={sh.sectionLabel}>최근 장소</Text>
          <View style={sh.chipWrap}>
            {recents.map((r) => (
              <Pressable key={r} style={[sh.chip, r === draft && sh.chipSel]} onPress={() => setDraft(r)}>
                <Text style={[sh.chipTxt, r === draft && { color: C.white }]} numberOfLines={1}>
                  {r}
                </Text>
              </Pressable>
            ))}
          </View>
        </>
      )}
    </SheetModal>
  );
}

/* ---------- 메모 시트 — 여러 줄 입력, 적용 시 저장 ---------- */
function MemoSheet({ value, onApply, onClose }: { value?: string; onApply: (v?: string) => void; onClose: () => void }) {
  const [draft, setDraft] = useState(value ?? '');
  return (
    <SheetModal
      onClose={onClose}
      footer={
        <View style={sh.btnRow}>
          <Pressable
            style={sh.btnGhost}
            onPress={() => {
              setDraft('');
              onApply(undefined); // 메모 제거
            }}
          >
            <Text style={sh.btnGhostTxt}>제거</Text>
          </Pressable>
          <Pressable style={sh.btnPrimary} onPress={() => onApply(draft.trim() || undefined)}>
            <Text style={sh.btnPrimaryTxt}>적용</Text>
          </Pressable>
        </View>
      }
    >
      <Text style={sh.sheetTitle}>메모</Text>
      <Text style={sh.sheetBody}>여러 줄로 입력할 수 있어요.</Text>
      <TextInput
        style={[sh.search, sh.memoInput]}
        value={draft}
        onChangeText={setDraft}
        placeholder="메모 입력"
        placeholderTextColor={C.sub}
        multiline
        textAlignVertical="top"
      />
    </SheetModal>
  );
}

/* ---------- 폼 본문 (제목 + 속성 행 + 선택기 시트) ---------- */
export function EventFormFields({
  values,
  patch,
  isNew,
  onTitleTyping,
}: {
  values: EventFormValues;
  patch: (p: Partial<EventFormValues>) => void;
  isNew: boolean;
  onTitleTyping?: () => void;
}) {
  const [picker, setPicker] = useState<PickerKey>(null);
  const store = useStore();
  const close = () => setPicker(null);

  return (
    <>
      <TitleField
        value={values.title}
        onChange={(t) => {
          onTitleTyping?.();
          patch({ title: t });
        }}
        autoFocus={isNew}
      />
      <View style={sh.props}>
        <View style={sh.row}>
          <Text style={sh.prLabel}>종일</Text>
          <Toggle on={values.allDay} onChange={(on) => patch({ allDay: on })} />
        </View>
        <View style={sh.divider} />
        <PropRow
          label="시작"
          value={`${fieldDate(values.date)}${values.allDay ? '' : ` ${values.start}`}`}
          onPress={() => setPicker('start')}
        />
        <PropRow
          label="종료"
          value={`${fieldDate(values.endDate)}${values.allDay ? '' : ` ${values.end}`}`}
          onPress={() => setPicker('end')}
        />
        <PropRow label="시간대" value={values.allDay ? '해당 없음' : tzLabel(values.timezone)} onPress={values.allDay ? undefined : () => setPicker('tz')} />
        <PropRow
          label="반복"
          value={repeatSummary(values.repeat, values.weekday, values.repeatUntil)}
          onPress={() => setPicker('repeat')}
        />
        <PropRow
          label="알림"
          value={values.reminders.join(', ') || '없음'}
          onPress={() => setPicker('reminder')}
        />
        <PropRow
          label="캘린더"
          value={calendarLabel(values.calendarId, store.sharedCalendars)}
          onPress={() => setPicker('calendar')}
        />
        <PropRow label="장소" value={values.location || '추가'} onPress={() => setPicker('location')} />
        <PropRow label="메모" value={values.memo || '추가'} onPress={() => setPicker('memo')} />
      </View>

      {picker === 'start' && (
        <DateTimeSheet
          title="시작"
          allDay={values.allDay}
          date={values.date}
          time={values.start}
          onApply={(d, t) => {
            patch({ date: d, ...(values.allDay ? {} : { start: t }) });
            close();
          }}
          onClose={close}
        />
      )}
      {picker === 'end' && (
        <DateTimeSheet
          title="종료"
          allDay={values.allDay}
          date={values.endDate}
          time={values.end}
          onApply={(d, t) => {
            patch({ endDate: d, ...(values.allDay ? {} : { end: t }) });
            close();
          }}
          onClose={close}
        />
      )}
      {picker === 'repeat' && (
        <RepeatSheet
          value={values.repeat}
          weekday={values.weekday}
          startWeekday={new Date(`${values.date}T00:00:00`).getDay()}
          until={values.repeatUntil}
          onApply={(repeat, weekday, repeatUntil) => {
            patch({ repeat, weekday, repeatUntil });
            close();
          }}
          onClose={close}
        />
      )}
      {picker === 'reminder' && (
        <ReminderSheet
          selected={values.reminders}
          onApply={(reminders) => {
            patch({ reminders });
            close();
          }}
          onClose={close}
        />
      )}
      {picker === 'tz' && (
        <TzSheet
          value={values.timezone}
          onApply={(timezone) => {
            patch({ timezone });
            close();
          }}
          onClose={close}
        />
      )}
      {picker === 'calendar' && (
        <CalendarSheet
          value={values.calendarId}
          onApply={(calendarId) => {
            patch({ calendarId });
            close();
          }}
          onClose={close}
        />
      )}
      {picker === 'location' && (
        <LocationSheet
          value={values.location}
          recents={store.recentLocations}
          onApply={(location) => {
            patch({ location });
            if (location) store.addRecentLocation(location);
            close();
          }}
          onClose={close}
        />
      )}
      {picker === 'memo' && (
        <MemoSheet
          value={values.memo}
          onApply={(memo) => {
            patch({ memo });
            close();
          }}
          onClose={close}
        />
      )}
    </>
  );
}

const sh = StyleSheet.create({
  props: { paddingHorizontal: 20, marginTop: 16 },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 52, paddingVertical: 8, justifyContent: 'space-between' },
  prLabel: { width: 96, fontSize: 15, fontWeight: '700', color: C.ink },
  divider: { height: 1, backgroundColor: C.divider },
  sheetTitle: { fontSize: 20, fontWeight: '800', color: C.ink, marginTop: 4 },
  sheetBody: { fontSize: 14, color: C.sub, marginTop: 6 },
  sectionLabel: { fontSize: 12, fontWeight: '700', color: C.sub, marginTop: 14, marginBottom: 8 },
  calHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 10 },
  calNav: { fontSize: 20, fontWeight: '700', color: C.navy, paddingHorizontal: 8 },
  calMonth: { fontSize: 15, fontWeight: '800', color: C.ink },
  calWeek: { flexDirection: 'row', marginTop: 10 },
  calWeekDay: { flex: 1, textAlign: 'center', fontSize: 12, color: C.sub, fontWeight: '700' },
  calGrid: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 4 },
  calCell: { width: `${100 / 7}%` as unknown as number, height: 42, alignItems: 'center', justifyContent: 'center' },
  calCellSel: { backgroundColor: C.navy, borderRadius: 12 },
  calDay: { fontSize: 15, color: C.ink, fontWeight: '600' },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  chip: {
    paddingHorizontal: 14,
    height: 36,
    borderRadius: 18,
    backgroundColor: C.fieldBg,
    borderWidth: 1,
    borderColor: C.divider,
    alignItems: 'center',
    justifyContent: 'center',
  },
  timeChip: { width: 48, height: 42, paddingHorizontal: 0 },
  chipSel: { backgroundColor: C.navy, borderColor: C.navy },
  chipTxt: { fontSize: 14, fontWeight: '700', color: C.ink },
  untilRow: { flexDirection: 'row', gap: 8, marginTop: 8 },
  untilChip: { paddingHorizontal: 14, height: 36, borderRadius: 18, backgroundColor: C.fieldBg, borderWidth: 1, borderColor: C.divider, alignItems: 'center', justifyContent: 'center' },
  hintTxt: { fontSize: 12, color: C.sub, marginTop: 8 },
  btnRow: { flexDirection: 'row', gap: 10, marginTop: 18 },
  btnGhost: {
    flex: 1,
    height: 52,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.white,
    borderWidth: 1.5,
    borderColor: C.divider,
  },
  btnGhostTxt: { color: C.sub, fontSize: 16, fontWeight: '800' },
  btnPrimary: { flex: 1, height: 52, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: C.navy },
  btnPrimaryTxt: { color: C.white, fontSize: 16, fontWeight: '800' },
  calRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, gap: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.divider },
  calName: { fontSize: 15, fontWeight: '800', color: C.ink },
  calDot: { width: 12, height: 12, borderRadius: 6 },
  calCheck: { fontSize: 16, fontWeight: '800', color: C.navy },
  memoInput: { height: 110, paddingTop: 12 },
  search: {
    height: 44,
    borderRadius: 9,
    backgroundColor: C.fieldBg,
    borderWidth: 1.5,
    borderColor: C.navy,
    paddingHorizontal: 12,
    marginTop: 10,
    fontSize: 14,
    color: C.ink,
  },
  tzList: { maxHeight: 300, marginTop: 8 },
  tzRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.divider, gap: 8 },
  tzRowSel: { backgroundColor: C.restoredRow },
  tzLabel: { fontSize: 15, fontWeight: '800', color: C.ink, width: 84 },
  tzId: { flex: 1, fontSize: 12, color: C.sub },
  tzPreview: { fontSize: 13, fontWeight: '700', color: C.navy },
});
