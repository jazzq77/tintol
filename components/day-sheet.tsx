// 달력 아래 흰 시트 — 오늘을 고르면 10년간의 같은 날, 다른 날이면 그날의 약속
import React, { useEffect, useMemo, useRef } from 'react';
import { Animated, Easing, Pressable, StyleSheet, View } from 'react-native';
import { eventColor } from '@/lib/calendars';
import { dayLabel } from '@/lib/date';
import { DayEvent, YearDay, decadeOf, eventsOn } from '@/lib/day-events';
import { lunarFull } from '@/lib/lunar';
import { repeatLabel } from '@/lib/repeat';
import { useStore } from '@/lib/store';
import { C, EVENT_COLORS } from '@/lib/tokens';
import { Event } from '@/lib/types';
import { EASE } from './components';
import { Text, keepWords } from './text';

function EventRow({ d, last, compact, onPress }: { d: DayEvent; last: boolean; compact?: boolean; onPress: () => void }) {
  const cals = useStore().sharedCalendars;
  const e = d.event;
  const rep = repeatLabel(e);
  return (
    <Pressable
      style={({ pressed }) => [s.ev, compact && s.evCompact, last && { borderBottomWidth: 0 }, pressed && { backgroundColor: C.soft }]}
      onPress={onPress}
      accessibilityLabel={`${e.title} 수정`}
    >
      <View style={[s.bar, { backgroundColor: EVENT_COLORS[eventColor(e, cals)] }]} />
      <Text mono style={[s.time, compact && { width: 40 }]}>
        {e.allDay ? '종일' : e.start}
      </Text>
      <View style={s.body}>
        <Text style={s.title}>
          {e.title}
          {!!rep && <Text style={s.rep}>{`  ↻ ${rep}`}</Text>}
        </Text>
        {!!e.location && <Text style={s.meta}>{e.location}</Text>}
        {!!e.memo && (
          <View style={s.memo}>
            <Text style={s.memoTxt}>
              <Text style={s.memoLabel}>{'메모  '}</Text>
              {keepWords(e.memo)}
            </Text>
          </View>
        )}
      </View>
    </Pressable>
  );
}

export function DaySheet({ events, date, onOpen }: { events: Event[]; date: string; onOpen: (d: DayEvent) => void }) {
  const list = useMemo(() => eventsOn(events, date), [events, date]);
  return (
    <>
      <View style={s.head}>
        <View style={{ flex: 1 }}>
          <Text style={s.sheetTitle}>{dayLabel(date)}</Text>
          <Text style={s.sheetSub}>{[lunarFull(date), list.length ? `약속 ${list.length}개` : '일정이 비어 있어요'].filter(Boolean).join(' · ')}</Text>
        </View>
      </View>
      {list.map((d, i) => (
        <EventRow key={d.key} d={d} last={i === list.length - 1} onPress={() => onOpen(d)} />
      ))}
      {list.length === 0 && <Text style={s.empty}>+ 버튼으로 약속을 추가해 보세요</Text>}
    </>
  );
}

// animate: 오늘을 새로 눌렀을 때만 막대와 목록이 차오르는 효과를 보여준다
export function DecadeSheet({ events, today, animate, onOpen, onJump }: { events: Event[]; today: string; animate: boolean; onOpen: (d: DayEvent) => void; onJump: (y: number) => void }) {
  const years = useMemo(() => decadeOf(events, today), [events, today]);
  const tops = useRef<Record<number, number>>({});
  const total = years.reduce((n, y) => n + y.events.length, 0);
  const filled = years.filter((y) => y.events.length > 0).length;
  const max = Math.max(1, ...years.map((y) => y.events.length));
  const [, m, d] = today.split('-').map(Number);
  return (
    <>
      <View style={s.head}>
        <View style={{ flex: 1 }}>
          <Text style={s.sheetTitle}>
            10년간의 {m}월 {d}일
          </Text>
          <Text style={s.sheetSub}>
            {years[years.length - 1].year}–{years[0].year} · {filled}개 해에 약속 {total}개
          </Text>
        </View>
        <View style={s.badge}>
          <Text style={s.badgeTxt}>TODAY</Text>
        </View>
      </View>
      <View style={s.summary}>
        {[...years].reverse().map((y) => (
          <Pressable key={y.year} style={s.yb} onPress={() => onJump(tops.current[y.year] ?? 0)} accessibilityLabel={`${y.year}년 약속 ${y.events.length}개`}>
            <Fill ratio={y.events.length / max} animate={animate} />
            <Text mono style={[s.ybLbl, y.events.length > 0 && { color: C.white }]}>
              {String(y.year).slice(2)}
            </Text>
          </Pressable>
        ))}
      </View>
      {years.map((y, i) => (
        <YearRow key={y.year} y={y} index={i} animate={animate} onOpen={onOpen} onTop={(top) => (tops.current[y.year] = top)} />
      ))}
    </>
  );
}

function Fill({ ratio, animate }: { ratio: number; animate: boolean }) {
  const h = useRef(new Animated.Value(animate ? 0 : ratio)).current;
  useEffect(() => {
    Animated.timing(h, { toValue: ratio, duration: 500, easing: EASE, useNativeDriver: false }).start();
  }, [ratio, h]);
  return <Animated.View style={[s.fill, { height: h.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }) }]} />;
}

function YearRow({ y, index, animate, onOpen, onTop }: { y: YearDay; index: number; animate: boolean; onOpen: (d: DayEvent) => void; onTop: (top: number) => void }) {
  const show = useRef(new Animated.Value(animate ? 0 : 1)).current;
  useEffect(() => {
    if (animate) Animated.timing(show, { toValue: 1, duration: 450, delay: index * 45, easing: Easing.ease, useNativeDriver: true }).start();
  }, [animate, index, show]);
  const has = y.events.length > 0;
  return (
    <Animated.View
      style={[s.year, { opacity: show, transform: [{ translateY: show.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }] }]}
      onLayout={(e) => onTop(e.nativeEvent.layout.y)}
    >
      <View style={s.yl}>
        <Text mono style={s.yy}>
          {y.year}
        </Text>
        <Text style={s.ago}>{y.label}</Text>
        <View style={s.rail} />
        <View style={[s.node, has && { backgroundColor: C.accent, borderColor: C.accent }, index === 0 && { backgroundColor: C.ink, borderColor: C.ink }]} />
      </View>
      <View style={s.evs}>
        {y.events.map((d, i) => (
          <EventRow key={d.key} d={d} compact last={i === y.events.length - 1} onPress={() => onOpen(d)} />
        ))}
        {!has && <Text style={s.none}>{y.iso ? '약속 없음' : '이 해에는 해당 날짜가 없어요'}</Text>}
      </View>
    </Animated.View>
  );
}

const s = StyleSheet.create({
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 16 },
  sheetTitle: { fontSize: 20, lineHeight: 24, fontWeight: '700', letterSpacing: -0.4, color: C.ink },
  sheetSub: { fontSize: 13, lineHeight: 16, color: C.sub, marginTop: 4 },
  badge: { paddingVertical: 4, paddingHorizontal: 9, borderRadius: 20, backgroundColor: C.ink },
  badgeTxt: { fontSize: 11, lineHeight: 13, fontWeight: '600', letterSpacing: 0.22, color: C.bg },
  empty: { paddingVertical: 28, textAlign: 'center', color: C.faint, fontSize: 14 },
  ev: { flexDirection: 'row', gap: 12, paddingVertical: 12, paddingHorizontal: 8, marginHorizontal: -8, borderRadius: 10, borderBottomWidth: 1, borderBottomColor: C.line },
  evCompact: { paddingVertical: 10, paddingHorizontal: 0 },
  bar: { width: 4, borderRadius: 2 },
  time: { width: 44, fontSize: 12, lineHeight: 16, color: C.sub, paddingTop: 2 },
  body: { flex: 1, paddingRight: 50 },
  title: { fontSize: 15, lineHeight: 18, fontWeight: '600', color: C.ink },
  rep: { fontSize: 10.5, fontWeight: '600', color: C.faint },
  meta: { fontSize: 12.5, lineHeight: 15, color: C.sub, marginTop: 2 },
  memo: { marginTop: 6, paddingVertical: 7, paddingHorizontal: 10, backgroundColor: C.memo, borderRadius: 8 },
  memoTxt: { fontSize: 12.5, lineHeight: 18, color: C.sub },
  memoLabel: { fontSize: 11, fontWeight: '600', color: C.faint },
  summary: { flexDirection: 'row', gap: 6, marginBottom: 20 },
  yb: { flex: 1, height: 42, borderRadius: 6, backgroundColor: C.bar, overflow: 'hidden', alignItems: 'center', justifyContent: 'flex-end' },
  fill: { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: C.accent, opacity: 0.85, borderTopLeftRadius: 6, borderTopRightRadius: 6 },
  ybLbl: { fontSize: 9.5, lineHeight: 11, color: C.sub, paddingBottom: 5 },
  year: { flexDirection: 'row', gap: 10 },
  yl: { width: 62, paddingTop: 12 },
  yy: { fontSize: 15, lineHeight: 20, fontWeight: '600', color: C.ink },
  ago: { fontSize: 11, lineHeight: 13, color: C.faint, marginTop: 2 },
  rail: { position: 'absolute', right: -6, top: 0, bottom: 0, width: 1, backgroundColor: C.line },
  node: { position: 'absolute', right: -10, top: 17, width: 9, height: 9, borderRadius: 4.5, backgroundColor: C.white, borderWidth: 1.5, borderColor: C.faint },
  evs: { flex: 1, paddingTop: 4, paddingBottom: 14, paddingLeft: 8 },
  none: { fontSize: 13, color: C.faint, paddingTop: 13, paddingBottom: 6 },
});
