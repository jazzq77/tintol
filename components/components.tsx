// 틴톨 공통 컴포넌트 — 스펙 §3 (C-01~C-19 중 SCR-01~19 범위)
import React, { useEffect } from 'react';
import { useRouter } from 'expo-router';
import {
  KeyboardAvoidingView,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C, F, R, S } from '@/lib/tokens';
import { Event } from '@/lib/types';
import { DayEvent, sameDayAcrossYears } from '@/lib/day-events';
import { ToastKind } from '@/lib/types';
import { dayNum, monthLabel, dayTitle, weekdayChar, weekOf } from '@/lib/date';
import { tzLabel } from '@/lib/timezones';
import { shiftISO, spanDays } from '@/lib/repeat-ops';
import { repeatSummary } from '@/lib/repeat';
import { useStore } from '@/lib/store';
import { calendarColor, calendarLabel } from '@/lib/calendars';

/* C-01 상태바 자리 — 실제 상태바(시계·배터리) 높이만큼 비움 */
export function StatusBar() {
  return <View style={{ height: useSafeAreaInsets().top }} />;
}

/* C-02 날짜 헤더 — 월 라벨 + 큰 날짜 제목 + ＋ 버튼(52×52 남색) */
export function DateHeader({ date, onAdd }: { date: string; onAdd: () => void }) {
  return (
    <View style={st.dateHead}>
      <View style={{ flex: 1 }}>
        <Text style={st.monthLabel}>{monthLabel(date)}</Text>
        <Text style={st.dateTitle}>{dayTitle(date)}</Text>
      </View>
      <Pressable style={st.addBtn} onPress={onAdd} accessibilityLabel="새 일정 추가">
        <Text style={st.addBtnTxt}>＋</Text>
      </Pressable>
    </View>
  );
}

/* C-03 주간 날짜 줄 — 데이필 44×56 r12 × 7, 선택 필 남색 배경·흰 글자 */
export function WeekStrip({ selected, onSelect }: { selected: string; onSelect: (d: string) => void }) {
  const days = weekOf(selected);
  return (
    <View style={st.week}>
      {days.map((d) => {
        const sel = d === selected;
        return (
          <Pressable key={d} style={[st.day, sel && st.daySel]} onPress={() => onSelect(d)}>
            <Text style={[st.dayWd, sel && { color: C.white }]}>{weekdayChar(d)}</Text>
            <Text style={[st.dayNum, sel && { color: C.white }]}>{dayNum(d)}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/* C-04 목록 헤더 — 선택한 날짜의 일정(22/800) + 개수(14px) */
export function ListHeader({ count }: { count: number }) {
  return (
    <View style={st.listHead}>
      <Text style={st.listTitle}>선택한 날짜의 일정</Text>
      <Text style={st.listCount}>{count}개</Text>
    </View>
  );
}

/* C-05 일정 행 + C-06 구분선 — 시간열 74px + 제목(17/800) + 부제(13px) */
export function EventRow({
  event,
  highlight,
  onPress,
}: {
  event: Event;
  highlight?: boolean;
  onPress: () => void;
}) {
  const cals = useStore().sharedCalendars;
  const calName = calendarLabel(event.calendarId, cals);
  const multiDay = !!event.endDate && event.endDate > event.date && event.repeat === '없음';
  const range = multiDay
    ? `${shortDateOf(event.date)} – ${shortDateOf(event.endDate!)}`
    : event.allDay
      ? ''
      : `${event.start}–${event.end}`;
  const sub = [range, calName, event.location].filter(Boolean).join(' · ');
  return (
    <View>
      <Pressable style={[st.ev, highlight && { backgroundColor: C.restoredRow }]} onPress={onPress}>
        <View style={[st.evDot, { backgroundColor: calendarColor(event.calendarId, cals) }]} />
        <Text style={st.evTime}>{event.allDay ? '종일' : event.start}</Text>
        <View style={{ flex: 1 }}>
          <Text style={st.evTitle} numberOfLines={1}>
            {event.title}
          </Text>
          <Text style={st.evSub} numberOfLines={1}>
            {sub}
          </Text>
        </View>
      </Pressable>
      <View style={st.evDivider} />
    </View>
  );
}

/* 일정 행 목록 — 오늘·캘린더 공용. 누르면 상세로 (반복 일정은 해당 회차 기준) */
export function DayEventList({ list, highlightId }: { list: DayEvent[]; highlightId?: string | null }) {
  const open = useOpenEvent();
  return (
    <View style={{ marginTop: 4, paddingHorizontal: 20 }}>
      {list.map((d) => (
        <EventRow key={d.key} event={d.event} highlight={!d.occ && d.event.id === highlightId} onPress={() => open(d)} />
      ))}
    </View>
  );
}

export function useOpenEvent() {
  const router = useRouter();
  return (d: DayEvent) =>
    router.push({ pathname: '/detail/[id]', params: { id: d.event.id, ...(d.occ ? { occ: d.occ } : {}) } });
}

/* C-07 지난 10년의 이 날짜 — 실제로 저장된 일정에서 해마다 같은 날짜를 모아 보여줌 */
export function HistorySection({ events, date, onViewAll }: { events: Event[]; date: string; onViewAll: () => void }) {
  const cals = useStore().sharedCalendars;
  const open = useOpenEvent();
  const d = new Date(`${date}T00:00:00`);
  const years = React.useMemo(() => sameDayAcrossYears(events, date, -1).filter((y) => y.events.length > 0), [events, date]);
  return (
    <View style={st.histWrap}>
      <View style={st.histHead}>
        <Text style={st.histTitle}>지난 10년의 이 날짜</Text>
        <Pressable onPress={onViewAll} hitSlop={12}>
          <Text style={st.histViewAll}>전체 보기 ›</Text>
        </Pressable>
      </View>
      <Text style={st.histCaption}>{`같은 ${d.getMonth() + 1}월 ${d.getDate()}일의 일정`}</Text>
      {years.length === 0 ? (
        <Text style={st.histEmpty}>이 날짜의 과거 일정이 없어요</Text>
      ) : (
        years.map((y) => (
          <View key={y.year} style={st.histCard}>
            <Text style={st.histYear}>
              {y.year}년 · {y.label}
            </Text>
            {y.events.map((e) => (
              <Pressable key={e.key} style={st.histRow} onPress={() => open(e)}>
                <Text style={st.histTime}>{e.event.allDay ? '종일' : e.event.start}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={st.histEventTitle} numberOfLines={1}>
                    {e.event.title}
                  </Text>
                  <Text style={st.histSub} numberOfLines={1}>
                    {calendarLabel(e.event.calendarId, cals)}
                  </Text>
                </View>
              </Pressable>
            ))}
          </View>
        ))
      )}
    </View>
  );
}

/* C-08 탭바 — 오늘 · 캘린더 · 10년 · 설정 */
export type TabKey = 'today' | 'calendar' | 'decade' | 'settings';
export function TabBar({ active = 'today' }: { active?: TabKey }) {
  const router = useRouter();
  const tabs = [
    { icon: '◉', label: '오늘', key: 'today', route: '/' },
    { icon: '▦', label: '캘린더', key: 'calendar', route: '/calendar' },
    { icon: '≡', label: '10년', key: 'decade', route: '/decade' },
    { icon: '⊕', label: '설정', key: 'settings', route: '/settings' },
  ] as const;
  // 오늘 화면 위에 탭 하나만 쌓아, 뒤로 가기가 항상 오늘 화면으로 돌아오게 한다
  const go = (route: (typeof tabs)[number]['route'], key: TabKey) => {
    if (key === active) return;
    if (route === '/') router.dismissTo('/');
    else if (active === 'today') router.push(route);
    else router.replace(route);
  };
  return (
    <View style={st.tabbar}>
      {tabs.map((t) => {
        const on = t.key === active;
        return (
          <Pressable key={t.key} style={st.tab} onPress={() => go(t.route, t.key)} accessibilityRole="tab" accessibilityState={{ selected: on }}>
            <Text style={[st.tabIcon, on && { color: C.navy }]}>{t.icon}</Text>
            <Text style={[st.tabLabel, on && { color: C.navy, fontWeight: '700' }]}>{t.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/* C-09 하단 여백 — 시스템 내비게이션 바 높이만큼 비움 */
export function HomeBar() {
  return <View style={{ height: useSafeAreaInsets().bottom, backgroundColor: C.bg }} />;
}

/* 선택된 항목이 보이는 위치에서 시작하는 가로 스크롤 */
export function StripScroll({ startX, children, ...rest }: { startX: number } & React.ComponentProps<typeof ScrollView>) {
  const ref = React.useRef<React.ComponentRef<typeof ScrollView>>(null);
  const placed = React.useRef(false);
  return (
    <ScrollView
      ref={ref}
      horizontal
      showsHorizontalScrollIndicator={false}
      onContentSizeChange={() => {
        if (placed.current) return;
        placed.current = true;
        ref.current?.scrollTo({ x: Math.max(0, startX), animated: false });
      }}
      {...rest}
    >
      {children}
    </ScrollView>
  );
}

/* C-16 토스트 — 남색 · 흰 글자 14/700 r11, 하단 중앙, 자동 소멸 */
export function Toast({
  toast,
  onUndo,
  onDone,
}: {
  toast: { kind: ToastKind; seq: number } | null;
  onUndo: () => void;
  onDone: () => void;
}) {
  useEffect(() => {
    if (!toast) return;
    const ms = toast.kind === 'deleted' ? 4000 : 2500; // 삭제 토스트는 실행취소 여유 제공
    const t = setTimeout(onDone, ms);
    return () => clearTimeout(t);
  }, [toast, onDone]);

  if (!toast) return null;
  const msg =
    toast.kind === 'saved' ? '일정을 저장했어요' : toast.kind === 'deleted' ? '일정이 삭제되었습니다' : '✓ 일정이 복원되었습니다';
  return (
    <View style={st.toastWrap} pointerEvents={toast.kind === 'deleted' ? 'box-none' : 'none'}>
      <View style={st.toast}>
        <Text style={st.toastTxt}>{msg}</Text>
        {toast.kind === 'deleted' && (
          <Pressable onPress={onUndo} hitSlop={8}>
            <Text style={st.toastUndo}>실행취소</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

/* C-17 빈 상태 카드 — 메시지 16/800 + ＋ 새 일정 버튼(46px r11 남색) */
export function EmptyCard({ message, onAdd }: { message: string; onAdd: () => void }) {
  return (
    <View style={st.emptyCard}>
      <Text style={st.emptyMsg}>{message}</Text>
      <Pressable style={st.emptyCta} onPress={onAdd}>
        <Text style={st.emptyCtaTxt}>＋ 새 일정</Text>
      </Pressable>
    </View>
  );
}

/* C-19 뒤로가기 헤더 — ‹ 14일 목록(16/700 남색) */
export function BackHeader({ label, onBack }: { label: string; onBack: () => void }) {
  return (
    <View style={st.backHead}>
      <Pressable onPress={onBack} hitSlop={8}>
        <Text style={st.backTxt}>‹ {label}</Text>
      </Pressable>
    </View>
  );
}

/* C-10 편집 헤더 — 취소 · 일정 편집/새 일정 · 저장 */
export function EditHeader({
  title,
  canSave,
  onCancel,
  onSave,
}: {
  title: string;
  canSave: boolean;
  onCancel: () => void;
  onSave: () => void;
}) {
  return (
    <View style={st.edHead}>
      <Pressable onPress={onCancel} hitSlop={8}>
        <Text style={st.edCancel}>취소</Text>
      </Pressable>
      <Text style={st.edTitle}>{title}</Text>
      <Pressable onPress={onSave} disabled={!canSave} hitSlop={8}>
        <Text style={[st.edSave, !canSave && { color: C.sub }]}>저장</Text>
      </Pressable>
    </View>
  );
}

/* C-11 제목 필드 — 라벨 제목 · 필수 + 입력 48px r9 남색 테두리, 지우기(×) */
export function TitleField({
  value,
  onChange,
  autoFocus,
}: {
  value: string;
  onChange: (v: string) => void;
  autoFocus?: boolean;
}) {
  return (
    <View style={{ marginTop: 16, paddingHorizontal: 20 }}>
      <Text style={st.tfLabel}>제목 · 필수</Text>
      <View style={st.tfWrap}>
        <TextInput
          style={st.tfInput}
          value={value}
          onChangeText={onChange}
          placeholder="일정 제목을 입력하세요"
          placeholderTextColor={C.sub}
          autoFocus={autoFocus}
        />
        {value.length > 0 && (
          <Pressable onPress={() => onChange('')} hitSlop={8}>
            <Text style={st.tfClear}>×</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

/* C-12 속성 행 — dt 15/700 + 값 14px + ›, min-height 52 */
export function PropRow({ label, value, onPress }: { label: string; value: string; onPress?: () => void }) {
  const body = (
    <>
      <Text style={st.prLabel}>{label}</Text>
      <Text style={st.prValue} numberOfLines={1}>
        {value}
      </Text>
      {onPress !== undefined && <Text style={st.prChevron}>›</Text>}
    </>
  );
  return (
    <View>
      {onPress ? (
        <Pressable style={st.pr} onPress={onPress}>{body}</Pressable>
      ) : (
        <View style={st.pr}>{body}</View>
      )}
      <View style={st.prDivider} />
    </View>
  );
}

/* C-13 토글 — 44×26 r13, 트랙 #e8e6e0, 흰 손잡이 */
export function Toggle({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) {
  return (
    <Pressable style={[st.tgTrack, on && { backgroundColor: C.navy }]} onPress={() => onChange(!on)}>
      <View style={[st.tgKnob, on && { alignSelf: 'flex-end' }]} />
    </Pressable>
  );
}

/* C-18 라디오 옵션 — 20px 원형, 선택 시 남색 채움+흰 내부 링, 항목 15/800 + 설명 12px */
export function RadioOption({
  label,
  desc,
  selected,
  onSelect,
}: {
  label: string;
  desc?: string;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <Pressable style={st.radioRow} onPress={onSelect}>
      <View style={[st.radio, selected && st.radioSel]}>
        {selected && <View style={st.radioInner} />}
      </View>
      <View style={{ flex: 1 }}>
        <Text style={st.radioLabel}>{label}</Text>
        {desc ? <Text style={st.radioDesc}>{desc}</Text> : null}
      </View>
    </Pressable>
  );
}

/* C-14 삭제 버튼 — 전폭 52px r12, #fbeeed/#8c302c/#e6c9c6 */
export function DeleteButton({ label, onPress }: { label?: string; onPress: () => void }) {
  return (
    <Pressable style={st.delBtn} onPress={onPress}>
      <Text style={st.delBtnTxt}>{label ?? '일정 삭제'}</Text>
    </Pressable>
  );
}

/* C-15 바텀 시트 — 내용이 길면 시트 안에서 스크롤, 버튼(footer)은 항상 보임. 어두운 배경을 누르면 닫힘 */
export function BottomSheet({ children, footer, onClose }: { children: React.ReactNode; footer?: React.ReactNode; onClose?: () => void }) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  return (
    <KeyboardAvoidingView style={st.scrim} behavior="padding">
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="닫기" />
      <View style={[st.sheet, { maxHeight: height - insets.top - 24, paddingBottom: insets.bottom + 18 }]}>
        <View style={st.sheetHandle} />
        <ScrollView style={{ flexGrow: 0, flexShrink: 1 }} keyboardShouldPersistTaps="handled" nestedScrollEnabled>
          {children}
        </ScrollView>
        {footer}
      </View>
    </KeyboardAvoidingView>
  );
}

/* 화면 위에 띄우는 바텀 시트 — 뒤로 가기 버튼으로 닫힘 */
export function SheetModal({ children, footer, onClose }: { children: React.ReactNode; footer?: React.ReactNode; onClose: () => void }) {
  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <BottomSheet onClose={onClose} footer={footer}>
        {children}
      </BottomSheet>
    </Modal>
  );
}

/* 상세 카드 — 날짜/시간/시간대 정보 박스 */
export function DetailCard({ event, occ }: { event: Event; occ?: string }) {
  const start = occ ?? event.date; // 반복 일정은 시리즈 시작일이 아닌 해당 회차 날짜
  const span = spanDays(event);
  const dateText = span > 0 ? `${fullDateOf(start)} – ${shortDateOf(shiftISO(start, span))}` : fullDateOf(start);
  return (
    <View style={st.detailCard}>
      <Text style={st.dcTitle} numberOfLines={2}>
        {event.title}
      </Text>
      <View style={st.dcBox}>
        <Text style={st.dcDate}>{dateText}</Text>
        <Text style={st.dcTime}>{event.allDay ? '종일' : `${event.start}–${event.end}`}</Text>
        <Text style={st.dcTime}>{tzLabel(event.timezone)} 시간</Text>
      </View>
    </View>
  );
}

function shortDateOf(iso: string): string {
  const d = new Date(`${iso}T00:00:00`);
  return `${d.getMonth() + 1}월 ${d.getDate()}일`;
}

function fullDateOf(iso: string): string {
  const d = new Date(`${iso}T00:00:00`);
  const wd = ['일요일', '월요일', '화요일', '수요일', '목요일', '금요일', '토요일'][d.getDay()];
  return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일 ${wd}`;
}

/* 상세 필드 dl — 캘린더/반복/알림/장소/메모 */
export function DetailFields({ event }: { event: Event }) {
  const cals = useStore().sharedCalendars;
  const rows: [string, string][] = [
    ['캘린더', calendarLabel(event.calendarId, cals)],
    ['반복', repeatSummary(event.repeat, event.weekday, event.repeatUntil)],
    ['알림', event.reminder],
    ['장소', event.location || '미입력'],
    ['메모', event.memo || '미입력'],
  ];
  return (
    <View style={st.fields}>
      {rows.map(([k, v]) => (
        <View key={k}>
          <View style={st.pr}>
            <Text style={st.prLabel}>{k}</Text>
            <Text style={st.prValue}>{v}</Text>
          </View>
          <View style={st.prDivider} />
        </View>
      ))}
    </View>
  );
}

/* SCR-18 복원 배지 */
export function RestoredBadge({ visible }: { visible: boolean }) {
  if (!visible) return null;
  return (
    <View style={st.badge}>
      <Text style={st.badgeTxt}>✓ 일정이 복원되었습니다</Text>
    </View>
  );
}

const st = StyleSheet.create({
  dateHead: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 14,
  },
  monthLabel: { fontSize: F.monthLabel, fontWeight: '700', color: C.sub },
  dateTitle: { fontSize: F.dateTitle, fontWeight: '800', color: C.ink, marginTop: 2 },
  addBtn: {
    width: S.addBtn,
    height: S.addBtn,
    borderRadius: R.addBtn,
    backgroundColor: C.navy,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addBtnTxt: { color: C.white, fontSize: 24, fontWeight: '600' },
  week: {
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: 20,
    marginTop: 14,
  },
  day: {
    flex: 1,
    height: S.dayH,
    borderRadius: R.dayField,
    backgroundColor: C.fieldBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  daySel: { backgroundColor: C.navy },
  dayWd: { fontSize: F.small, color: C.sub },
  dayNum: { fontSize: 16, fontWeight: '800', color: C.ink, marginTop: 2 },
  listHead: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    marginTop: 20,
  },
  listTitle: { fontSize: F.section, fontWeight: '800', color: C.ink },
  listCount: { fontSize: F.count, color: C.sub },
  ev: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: S.rowMinH,
    paddingVertical: 10,
    backgroundColor: 'transparent',
  },
  evDot: { width: 4, alignSelf: 'stretch', borderRadius: 2, marginRight: 10 },
  evTime: { width: 60, fontSize: F.rowTime, fontWeight: '700', color: C.ink },
  evTitle: { fontSize: F.rowTitle, fontWeight: '800', color: C.ink },
  evSub: { fontSize: F.rowSub, color: C.sub, marginTop: 2 },
  evDivider: { height: 1, backgroundColor: C.divider, marginLeft: S.timeCol + 14 },
  histWrap: { paddingHorizontal: 20, marginTop: 24, marginBottom: 20 },
  histHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  histTitle: { fontSize: F.section, fontWeight: '800', color: C.ink },
  histViewAll: { fontSize: 15, fontWeight: '700', color: C.rust },
  histCaption: { fontSize: F.small, color: C.sub, marginTop: 4 },
  histCard: {
    backgroundColor: C.pastCard,
    borderRadius: R.dayField,
    padding: 14,
    marginTop: 10,
  },
  histYear: { fontSize: F.histYear, fontWeight: '800', color: C.rust },
  histRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 10,
  },
  histTime: { width: 56, fontSize: 14, fontWeight: '700', color: C.ink },
  histEventTitle: { fontSize: 16, fontWeight: '700', color: C.ink },
  histSub: { fontSize: F.small, color: C.sub, marginTop: 1 },
  histEmpty: { fontSize: 14, color: C.sub, marginTop: 12 },
  tabbar: {
    flexDirection: 'row',
    paddingTop: S.tabPadT,
    paddingBottom: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: C.divider,
    backgroundColor: C.bg,
  },
  tab: { flex: 1, alignItems: 'center' },
  tabIcon: { fontSize: 16, color: C.sub },
  tabLabel: { fontSize: F.small, color: C.sub, marginTop: 2 },
  toastWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: S.toastBottom,
    alignItems: 'center',
  },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: C.navy,
    borderRadius: R.toast,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  toastTxt: { color: C.white, fontSize: 14, fontWeight: '700' },
  toastUndo: { color: C.white, fontSize: 14, fontWeight: '800', textDecorationLine: 'underline' },
  emptyCard: {
    backgroundColor: C.fieldBg,
    borderRadius: R.emptyCard,
    marginHorizontal: 20,
    padding: 20,
    marginTop: 12,
    alignItems: 'center',
  },
  emptyMsg: { fontSize: F.emptyMsg, fontWeight: '800', color: C.ink, textAlign: 'center' },
  emptyCta: {
    height: 46,
    borderRadius: R.emptyCta,
    backgroundColor: C.navy,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
    marginTop: 14,
    alignSelf: 'stretch',
  },
  emptyCtaTxt: { color: C.white, fontSize: 15, fontWeight: '700' },
  backHead: {
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: C.divider,
  },
  backTxt: { fontSize: F.head, fontWeight: '700', color: C.navy },
  edHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: C.divider,
  },
  edCancel: { fontSize: F.head, fontWeight: '700', color: C.sub },
  edTitle: { fontSize: F.head, fontWeight: '800', color: C.ink },
  edSave: { fontSize: F.head, fontWeight: '800', color: C.navy },
  tfLabel: { fontSize: F.label, fontWeight: '700', color: C.sub, marginBottom: 6 },
  tfWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    height: S.titleH,
    borderRadius: R.field,
    backgroundColor: C.fieldBg,
    borderWidth: 1.5,
    borderColor: C.navy,
    paddingHorizontal: 12,
  },
  tfInput: { flex: 1, fontSize: 16, fontWeight: '700', color: C.ink, padding: 0 },
  tfClear: { fontSize: 18, color: C.sub, paddingHorizontal: 6 },
  pr: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: S.rowMinH,
    paddingVertical: 8,
  },
  prLabel: { width: 96, fontSize: 15, fontWeight: '700', color: C.ink },
  prValue: { flex: 1, fontSize: F.body, color: C.ink, textAlign: 'right' },
  prChevron: { fontSize: 16, color: C.sub, marginLeft: 8 },
  prDivider: { height: 1, backgroundColor: C.divider },
  fields: { marginTop: 16, paddingHorizontal: 20 },
  tgTrack: {
    width: 44,
    height: 26,
    borderRadius: 13,
    backgroundColor: C.toggleTrack,
    padding: 2,
    flexDirection: 'row',
  },
  tgKnob: { width: 22, height: 22, borderRadius: 11, backgroundColor: C.white },
  delBtn: {
    height: 52,
    borderRadius: R.delBtn,
    backgroundColor: C.delBg,
    borderWidth: 1.5,
    borderColor: C.delBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  delBtnTxt: { color: C.delText, fontSize: 15, fontWeight: '700' },
  scrim: { flex: 1, backgroundColor: 'rgba(32,39,49,0.45)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: C.bg,
    borderTopLeftRadius: R.sheet,
    borderTopRightRadius: R.sheet,
    paddingHorizontal: S.sheetPadX,
    paddingTop: S.sheetPad,
  },
  sheetHandle: {
    width: 40,
    height: 5,
    borderRadius: 3,
    backgroundColor: C.divider,
    alignSelf: 'center',
    marginBottom: 14,
  },
  detailCard: { paddingHorizontal: 20, marginTop: 16 },
  dcTitle: { fontSize: 24, fontWeight: '800', color: C.ink, marginBottom: 12 },
  dcBox: {
    backgroundColor: C.card,
    borderRadius: R.dayField,
    padding: 16,
  },
  dcDate: { fontSize: 15, fontWeight: '700', color: C.ink },
  dcTime: { fontSize: F.body, color: C.sub, marginTop: 4 },
  badge: {
    alignSelf: 'flex-start',
    backgroundColor: C.restoredRow,
    borderRadius: R.badge,
    paddingHorizontal: 10,
    paddingVertical: 6,
    marginLeft: 20,
    marginTop: 12,
  },
  badgeTxt: { fontSize: 12, fontWeight: '700', color: C.green },
  radioRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingVertical: 10 },
  radio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: C.sub,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  radioSel: { borderColor: C.navy, backgroundColor: C.navy },
  radioInner: { width: 12, height: 12, borderRadius: 6, borderWidth: 2, borderColor: C.white },
  radioLabel: { fontSize: 15, fontWeight: '800', color: C.ink },
  radioDesc: { fontSize: 12, color: C.sub, marginTop: 2 },
});
