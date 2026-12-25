// 주 화면 — 월·주·일 달력과 그 아래 시트(오늘이면 10년간의 같은 날, 아니면 그날의 약속)
import React, { useEffect, useRef, useState } from 'react';
import { Animated, AppState, LayoutChangeEvent, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DayView, MonthView, WeekView } from '@/components/calendar-views';
import { EASE, StatusBar, Toast } from '@/components/components';
import { DaySheet, DecadeSheet } from '@/components/day-sheet';
import { DateSheet } from '@/components/pickers';
import { Text } from '@/components/text';
import { WEEKDAYS, shiftISO, toDate, toISO, weekOf } from '@/lib/date';
import { DayEvent } from '@/lib/day-events';
import { useStore } from '@/lib/store';
import { C } from '@/lib/tokens';
import { ViewMode, loadViewMode, saveViewMode } from '@/lib/view-mode';

const MODES: { key: ViewMode; label: string }[] = [
  { key: 'month', label: '월' },
  { key: 'week', label: '주' },
  { key: 'day', label: '일' },
];

// 지금 시각 — 30초마다, 그리고 앱으로 돌아올 때 갱신
function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const tick = () => setNow(new Date());
    const timer = setInterval(tick, 30000);
    const sub = AppState.addEventListener('change', (state) => state === 'active' && tick());
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, []);
  return now;
}

export default function CalendarScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const store = useStore();
  const { events, selectedDate: selected } = store;
  const now = useNow();
  const today = toISO(now);
  const [mode, setMode] = useState<ViewMode>('month');
  useEffect(() => {
    loadViewMode().then(setMode);
  }, []);
  const [month, setMonth] = useState(selected.slice(0, 7)); // 월 보기에 펼친 달 — ‹ ›로 고른 날짜와 따로 움직인다
  const [jumping, setJumping] = useState(false);
  const [replay, setReplay] = useState({ key: 0, on: true });
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const sheetTop = useRef(0);

  // 저장·알림처럼 다른 화면에서 날짜가 바뀐 경우에도 그 달을 펼친다
  useEffect(() => setMonth(selected.slice(0, 7)), [selected]);

  const [y, m] = month.split('-').map(Number);

  const select = (iso: string) => {
    store.setDate(iso);
    setMonth(iso.slice(0, 7));
    if (iso !== today) return;
    setReplay((r) => ({ key: r.key + 1, on: true }));
    requestAnimationFrame(() => scroll.current?.scrollTo({ y: Math.max(0, sheetTop.current - 60), animated: true }));
  };
  const step = (dir: 1 | -1) => {
    if (mode === 'month') {
      setMonth(toISO(new Date(y, m - 1 + dir, 1)).slice(0, 7));
      return;
    }
    setReplay((r) => ({ ...r, on: false }));
    store.setDate(shiftISO(selected, dir * (mode === 'week' ? 7 : 1)));
  };
  const change = (next: ViewMode) => {
    setMode(next);
    saveViewMode(next);
    setMonth(selected.slice(0, 7));
    setReplay((r) => ({ ...r, on: false }));
    if (next === 'day') scroll.current?.scrollTo({ y: 0, animated: false });
  };
  const open = (d: DayEvent) => router.push({ pathname: '/edit/[id]', params: { id: d.event.id, ...(d.occ ? { occ: d.occ } : {}) } });

  const sel = toDate(selected);
  const sunday = toDate(weekOf(selected)[0]);
  const weekNo = Math.ceil((sunday.getDate() + new Date(sunday.getFullYear(), sunday.getMonth(), 1).getDay()) / 7);
  const [title, sub] =
    mode === 'month'
      ? [`${m}월`, `${y}`]
      : mode === 'week'
        ? [`${sunday.getMonth() + 1}월 ${weekNo}주`, `${sunday.getFullYear()}`]
        : [`${sel.getMonth() + 1}월 ${sel.getDate()}일`, `${WEEKDAYS[sel.getDay()]} · ${sel.getFullYear()}`];

  const isToday = selected === today;
  const view = { events, today, nowMin: now.getHours() * 60 + now.getMinutes(), selected, onSelect: select, onOpen: open };

  return (
    <View style={s.root}>
      <StatusBar />
      <ScrollView ref={scroll} showsVerticalScrollIndicator={false} contentContainerStyle={{ flexGrow: 1 }}>
        <View style={s.header}>
          <Text style={s.brand}>
            Tin<Text style={[s.brand, { color: C.accent }]}>Tol</Text>
          </Text>
          <View style={s.nav}>
            <IconButton label="이전" onPress={() => step(-1)}>
              <Text style={s.icon}>‹</Text>
            </IconButton>
            <IconButton label="다음" onPress={() => step(1)}>
              <Text style={s.icon}>›</Text>
            </IconButton>
            <IconButton label="설정" onPress={() => router.push('/settings')}>
              <Text style={s.gear}>⚙️</Text>
            </IconButton>
          </View>
        </View>

        <View style={s.monthRow}>
          <Pressable style={s.titleBtn} onPress={() => setJumping(true)} accessibilityLabel={`${title} ${sub}, 날짜로 이동`}>
            <Text style={s.title}>{title}</Text>
            <Text mono style={s.titleSub}>
              {sub}
            </Text>
          </Pressable>
          <Pressable style={s.todayBtn} onPress={() => select(today)} hitSlop={8}>
            <Text style={s.todayTxt}>오늘</Text>
          </Pressable>
        </View>

        <Segment mode={mode} onChange={change} />

        {mode === 'month' ? <MonthView {...view} year={y} month={m} /> : mode === 'week' ? <WeekView {...view} /> : <DayView {...view} />}

        {!isToday && (
          <View style={s.hint}>
            <Pulse />
            <Text style={s.hintTxt}>
              <Text style={s.hintStrong}>오늘</Text>을 누르면 지난 10년간 오늘의 약속을 볼 수 있어요
            </Text>
          </View>
        )}

        {isToday || mode !== 'day' ? (
          <View style={s.sheet} onLayout={(e: LayoutChangeEvent) => (sheetTop.current = e.nativeEvent.layout.y)}>
            {isToday ? (
              <DecadeSheet
                key={replay.key}
                events={events}
                today={today}
                animate={replay.on}
                onOpen={open}
                onJump={(top) => scroll.current?.scrollTo({ y: Math.max(0, sheetTop.current + top - 80), animated: true })}
              />
            ) : (
              <DaySheet events={events} date={selected} onOpen={open} />
            )}
          </View>
        ) : (
          <View style={{ height: 110 }} />
        )}
      </ScrollView>

      <Pressable
        style={({ pressed }) => [s.fab, { bottom: Math.max(34, insets.bottom + 16) }, pressed && { transform: [{ scale: 1.06 }] }]}
        onPress={() => router.push({ pathname: '/new-event', params: { date: selected } })}
        accessibilityLabel="약속 추가"
      >
        <View style={[s.plus, { width: 14, height: 2 }]} />
        <View style={[s.plus, { width: 2, height: 14 }]} />
      </Pressable>
      <Toast toast={store.toast} onUndo={store.undoDelete} onDone={store.clearToast} />
      {jumping && (
        <DateSheet
          title="날짜로 이동"
          value={mode === 'month' && month !== selected.slice(0, 7) ? `${month}-01` : selected}
          onApply={(iso) => {
            setJumping(false);
            select(iso);
          }}
          onClose={() => setJumping(false)}
        />
      )}
    </View>
  );
}

function IconButton({ label, onPress, children }: { label: string; onPress: () => void; children: React.ReactNode }) {
  return (
    <Pressable style={({ pressed }) => [s.iconBtn, pressed && { backgroundColor: C.line }]} onPress={onPress} hitSlop={{ top: 6, bottom: 6, left: 2, right: 2 }} accessibilityLabel={label}>
      {children}
    </Pressable>
  );
}

function Segment({ mode, onChange }: { mode: ViewMode; onChange: (m: ViewMode) => void }) {
  const index = MODES.findIndex((x) => x.key === mode);
  const [width, setWidth] = useState(0);
  const x = useRef(new Animated.Value(index)).current;
  useEffect(() => {
    Animated.timing(x, { toValue: index, duration: 250, easing: EASE, useNativeDriver: true }).start();
  }, [index, x]);
  return (
    <View style={s.seg} onLayout={(e) => setWidth((e.nativeEvent.layout.width - 6) / 3)}>
      <Animated.View style={[s.thumb, { width, transform: [{ translateX: x.interpolate({ inputRange: [0, 1], outputRange: [0, width] }) }] }]} />
      {MODES.map((o) => (
        <Pressable key={o.key} style={s.segBtn} onPress={() => onChange(o.key)} accessibilityRole="tab" aria-selected={o.key === mode} accessibilityLabel={`${o.label} 보기`}>
          <Text style={[s.segTxt, o.key === mode && { color: C.ink }]}>{o.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

function Pulse() {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.timing(v, { toValue: 1, duration: 1800, useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [v]);
  return (
    <View style={s.pulse}>
      <Animated.View
        style={[s.pulse, { opacity: v.interpolate({ inputRange: [0, 1], outputRange: [0.5, 0] }), transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [1, 3.5] }) }] }]}
      />
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 10, paddingHorizontal: 22, paddingBottom: 6 },
  brand: { fontSize: 20, fontWeight: '800', letterSpacing: -0.4, color: C.ink },
  nav: { flexDirection: 'row', gap: 4 },
  iconBtn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  icon: { fontSize: 18, color: C.ink },
  gear: { fontSize: 18, color: C.ink },
  monthRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', paddingTop: 6, paddingHorizontal: 22, paddingBottom: 12 },
  titleBtn: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  title: { fontSize: 30, lineHeight: 36, fontWeight: '700', letterSpacing: -0.9, color: C.ink },
  titleSub: { fontSize: 14, color: C.faint },
  todayBtn: { backgroundColor: C.accentSoft, borderRadius: 20, paddingVertical: 6, paddingHorizontal: 12 },
  todayTxt: { fontSize: 13, lineHeight: 15, fontWeight: '600', color: C.accent },
  seg: { flexDirection: 'row', marginHorizontal: 22, marginBottom: 14, backgroundColor: C.track, borderRadius: 12, padding: 3 },
  segBtn: { flex: 1, height: 34, alignItems: 'center', justifyContent: 'center' },
  segTxt: { fontSize: 14, fontWeight: '600', color: C.sub },
  thumb: { position: 'absolute', top: 3, bottom: 3, left: 3, backgroundColor: C.white, borderRadius: 9, boxShadow: '0 1px 3px rgba(0,0,0,0.08)' },
  hint: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 14, marginHorizontal: 22 },
  hintTxt: { flex: 1, fontSize: 12.5, color: C.sub },
  hintStrong: { fontSize: 12.5, fontWeight: '600', color: C.ink },
  pulse: { width: 8, height: 8, borderRadius: 4, backgroundColor: C.accent },
  sheet: {
    flexGrow: 1,
    minHeight: 300,
    marginTop: 18,
    paddingTop: 22,
    paddingHorizontal: 22,
    paddingBottom: 120,
    backgroundColor: C.white,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    boxShadow: '0 -1px 0 #e4e1da',
  },
  fab: {
    position: 'absolute',
    right: 22,
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: C.ink,
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: '0 10px 24px rgba(0,0,0,0.25)',
  },
  plus: { position: 'absolute', backgroundColor: C.bg, borderRadius: 1 },
});
