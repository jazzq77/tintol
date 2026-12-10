// SCR-01 빈 상태 목록 / SCR-05 정상 목록 / SCR-13 확정 목록 — 오늘 탭 (주 화면)
// 필드: 날짜 헤더(C-02), 주간 날짜 줄(C-03), 목록 헤더(C-04), 일정 행(C-05), 과거 기록(C-07), 탭바(C-08), 홈바(C-09), 빈 상태 카드(C-17), 토스트(C-16)
// 전이: ＋ 새 일정 → /new-event · 행 탭 → /detail/[id] · 날짜 선택 → 두 목록 동시 갱신
import React, { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import {
  DateHeader,
  EmptyCard,
  EventRow,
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
import { emptyMessage, shiftISO } from '@/lib/date';
import { isOccurrenceOn } from '@/lib/repeat-ops';
import { useRouter } from 'expo-router';

export default function TodayScreen() {
  const router = useRouter();
  const store = useStore();
  const { events, histories, selectedDate, toast } = store;

  // 회차 전개: 반복 일정은 규칙에 맞는 날짜에 가상 회차로 표시 (exDates·종료 조건 반영)
  const dayEvents = useMemo(() => {
    const out: { row: typeof events[number]; baseId: string; occ?: string }[] = [];
    for (const e of events) {
      if (e.repeat === '없음') {
        if (e.date === selectedDate) out.push({ row: e, baseId: e.id });
      } else if (isOccurrenceOn(e, selectedDate)) {
        out.push({ row: { ...e, date: selectedDate }, baseId: e.id, occ: selectedDate });
      }
    }
    out.sort((a, b) => {
      if (a.row.allDay !== b.row.allDay) return a.row.allDay ? -1 : 1; // 종일 먼저
      if (a.row.start !== b.row.start) return a.row.start < b.row.start ? -1 : 1;
      return a.baseId < b.baseId ? -1 : 1;
    });
    return out;
  }, [events, selectedDate]);
  const history = histories[selectedDate] ?? [];
  const empty = dayEvents.length === 0;

  const openDetail = (id: string) => router.push({ pathname: '/detail/[id]', params: { id } });

  return (
    <View style={s.root}>
      <StatusBar />
      <DateHeader
        date={selectedDate}
        onAdd={() => router.push({ pathname: '/new-event', params: { date: selectedDate } })}
      />
      <View style={s.weekNav}>
        <Pressable onPress={() => store.setDate(shiftISO(selectedDate, -7))} hitSlop={8}>
          <Text style={s.weekNavBtn}>‹</Text>
        </Pressable>
        <Pressable onPress={() => store.setDate(shiftISO(selectedDate, 7))} hitSlop={8}>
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
          <View style={{ marginTop: 4 }}>
            {dayEvents.map(({ row, baseId, occ }) => (
              <EventRow
                key={occ ? `${baseId}@${occ}` : row.id}
                event={row}
                highlight={!occ && row.id === store.restoredId}
                onPress={() =>
                  occ
                    ? router.push({ pathname: '/detail/[id]', params: { id: baseId, occ } }) // 회차 상세 — 삭제·범위는 해당 회차 기준
                    : openDetail(baseId)
                }
              />
            ))}
          </View>
        )}
        <HistorySection entries={history} date={selectedDate} onViewAll={() => {}} />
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
  weekNavBtn: { fontSize: 18, fontWeight: '700', color: C.sub },
});
