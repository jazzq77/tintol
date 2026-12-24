// SCR-01 빈 상태 목록 / SCR-05 정상 목록 / SCR-13 확정 목록 — 오늘 탭 (주 화면)
// 필드: 날짜 헤더(C-02), 주간 날짜 줄(C-03), 목록 헤더(C-04), 일정 행(C-05), 과거 기록(C-07), 탭바(C-08), 홈바(C-09), 빈 상태 카드(C-17), 토스트(C-16)
// 전이: ＋ 새 일정 → /new-event · 행 탭 → /detail/[id] · 날짜 선택 → 두 목록 동시 갱신
import React, { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import {
  DateHeader,
  EmptyCard,
  DayEventList,
  HistorySection,
  HomeBar,
  ListHeader,
  StatusBar,
  TabBar,
  Toast,
  WeekStrip,
} from '@/components/components';
import { useStore } from '@/lib/store';
import { C } from '@/lib/tokens';
import { emptyMessage, shiftISO, todayISO } from '@/lib/date';
import { eventsOn } from '@/lib/day-events';
import { useRouter } from 'expo-router';

export default function TodayScreen() {
  const router = useRouter();
  const store = useStore();
  const { events, selectedDate, toast } = store;
  const today = todayISO();

  const dayEvents = useMemo(() => eventsOn(events, selectedDate), [events, selectedDate]);
  const empty = dayEvents.length === 0;

  return (
    <View style={s.root}>
      <StatusBar />
      <DateHeader
        date={selectedDate}
        onAdd={() => router.push({ pathname: '/new-event', params: { date: selectedDate } })}
      />
      <View style={s.weekNav}>
        {selectedDate !== today && (
          <Pressable onPress={() => store.setDate(today)} hitSlop={8}>
            <Text style={s.todayBtn}>오늘로</Text>
          </Pressable>
        )}
        <Pressable onPress={() => store.setDate(shiftISO(selectedDate, -7))} hitSlop={14}>
          <Text style={s.weekNavBtn}>‹</Text>
        </Pressable>
        <Pressable onPress={() => store.setDate(shiftISO(selectedDate, 7))} hitSlop={14}>
          <Text style={s.weekNavBtn}>›</Text>
        </Pressable>
      </View>
      <WeekStrip selected={selectedDate} onSelect={store.setDate} />
      <ScrollView style={{ flex: 1 }} contentContainerStyle={s.scroll}>
        <ListHeader count={dayEvents.length} />
        {empty ? (
          <EmptyCard
            message={emptyMessage(selectedDate)}
            onAdd={() => router.push({ pathname: '/new-event', params: { date: selectedDate } })}
          />
        ) : (
          <DayEventList list={dayEvents} highlightId={store.restoredId} />
        )}
        <HistorySection events={events} date={selectedDate} onViewAll={() => router.push('/decade')} />
      </ScrollView>
      <TabBar />
      <HomeBar />
      <Toast
        toast={toast}
        onUndo={store.undoDelete}
        onDone={store.clearToast}
      />
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  scroll: { paddingBottom: 24 },
  weekNav: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 18,
    paddingHorizontal: 20,
    marginTop: 8,
  },
  todayBtn: { fontSize: 14, fontWeight: '700', color: C.navy, lineHeight: 24 },
  weekNavBtn: { fontSize: 18, fontWeight: '700', color: C.sub },
});
