// 10년 탭 — 같은 월·일을 10년치 나란히 보기 (지난 10년 / 앞으로 10년). 해마다 바로 일정 추가 가능
import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { HomeBar, StatusBar, TabBar, Toast, useOpenEvent } from '@/components/components';
import { calendarLabel } from '@/lib/calendars';
import { shiftISO, todayISO, weekdayChar } from '@/lib/date';
import { YearDay, eventsOn, sameDayAcrossYears } from '@/lib/day-events';
import { useStore } from '@/lib/store';
import { C } from '@/lib/tokens';

export default function DecadeScreen() {
  const router = useRouter();
  const store = useStore();
  const open = useOpenEvent();
  const { events, selectedDate, sharedCalendars } = store;
  const [dir, setDir] = useState<-1 | 1>(-1);
  const today = todayISO();
  const [y, m, d] = selectedDate.split('-').map(Number);

  const rows = useMemo<YearDay[]>(
    () => [{ year: y, iso: selectedDate, label: '선택한 해', events: eventsOn(events, selectedDate) }, ...sameDayAcrossYears(events, selectedDate, dir)],
    [events, selectedDate, dir, y]
  );
  const total = rows.slice(1).reduce((n, r) => n + r.events.length, 0);

  return (
    <View style={s.root}>
      <StatusBar />
      <View style={s.head}>
        <View style={{ flex: 1 }}>
          <Text style={s.sub}>{y}년 기준 10년</Text>
          <Text style={s.title}>
            {m}월 {d}일
          </Text>
        </View>
        {selectedDate !== today && (
          <Pressable onPress={() => store.setDate(today)} hitSlop={8}>
            <Text style={s.today}>오늘</Text>
          </Pressable>
        )}
        <Pressable onPress={() => store.setDate(shiftISO(selectedDate, -1))} hitSlop={10} accessibilityLabel="전날">
          <Text style={s.nav}>‹</Text>
        </Pressable>
        <Pressable onPress={() => store.setDate(shiftISO(selectedDate, 1))} hitSlop={10} accessibilityLabel="다음 날">
          <Text style={s.nav}>›</Text>
        </Pressable>
      </View>
      <View style={s.seg}>
        {([-1, 1] as const).map((k) => (
          <Pressable key={k} style={[s.segBtn, dir === k && s.segOn]} onPress={() => setDir(k)}>
            <Text style={[s.segTxt, dir === k && { color: C.white }]}>{k < 0 ? '지난 10년' : '앞으로 10년'}</Text>
          </Pressable>
        ))}
      </View>
      <ScrollView contentContainerStyle={s.scroll}>
        <Text style={s.count}>{total > 0 ? `${dir < 0 ? '지난' : '앞으로'} 10년 동안 일정 ${total}개` : '아직 기록된 일정이 없어요. ＋를 눌러 그 해의 일정을 남겨 보세요.'}</Text>
        {rows.map((r, i) => (
          <View key={r.year} style={[s.card, i === 0 && { backgroundColor: C.card }, r.events.length === 0 && i > 0 && { backgroundColor: C.fieldBg }]}>
            <View style={s.cardHead}>
              <Text style={[s.year, i === 0 && { color: C.navy }]}>
                {r.year}년 <Text style={s.label}>{r.label}{r.iso ? ` · ${weekdayChar(r.iso)}요일` : ''}</Text>
              </Text>
              {r.iso && (
                <Pressable onPress={() => router.push({ pathname: '/new-event', params: { date: r.iso! } })} hitSlop={12} accessibilityLabel={`${r.year}년에 일정 추가`}>
                  <Text style={s.plus}>＋</Text>
                </Pressable>
              )}
            </View>
            {!r.iso && <Text style={s.none}>이 해에는 없는 날짜예요</Text>}
            {r.events.map((e) => (
              <Pressable key={e.key} style={s.ev} onPress={() => open(e)}>
                <Text style={s.time}>{e.event.allDay ? '종일' : e.event.start}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={s.evTitle}>{e.event.title}</Text>
                  <Text style={s.evSub} numberOfLines={2}>
                    {[calendarLabel(e.event.calendarId, sharedCalendars), e.event.location, e.event.memo].filter(Boolean).join(' · ')}
                  </Text>
                </View>
              </Pressable>
            ))}
          </View>
        ))}
      </ScrollView>
      <TabBar active="decade" />
      <HomeBar />
      <Toast toast={store.toast} onUndo={store.undoDelete} onDone={store.clearToast} />
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  head: { flexDirection: 'row', alignItems: 'center', gap: 18, paddingHorizontal: 20, paddingTop: 14 },
  sub: { fontSize: 13, fontWeight: '700', color: C.sub },
  title: { fontSize: 32, fontWeight: '800', color: C.ink, marginTop: 2 },
  today: { fontSize: 15, fontWeight: '700', color: C.navy },
  nav: { fontSize: 26, fontWeight: '700', color: C.navy, paddingHorizontal: 4 },
  seg: { flexDirection: 'row', gap: 8, paddingHorizontal: 20, marginTop: 14 },
  segBtn: { flex: 1, height: 40, borderRadius: 20, backgroundColor: C.fieldBg, alignItems: 'center', justifyContent: 'center' },
  segOn: { backgroundColor: C.navy },
  segTxt: { fontSize: 15, fontWeight: '700', color: C.ink },
  scroll: { paddingHorizontal: 20, paddingBottom: 24 },
  count: { fontSize: 13, color: C.sub, marginTop: 14 },
  card: { backgroundColor: C.pastCard, borderRadius: 12, padding: 14, marginTop: 10 },
  cardHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  year: { fontSize: 17, fontWeight: '800', color: C.rust },
  label: { fontSize: 13, fontWeight: '600', color: C.sub },
  plus: { fontSize: 22, fontWeight: '700', color: C.navy },
  none: { fontSize: 13, color: C.sub, marginTop: 6 },
  ev: { flexDirection: 'row', marginTop: 10 },
  time: { width: 56, fontSize: 14, fontWeight: '700', color: C.ink, lineHeight: 22 },
  evTitle: { fontSize: 16, fontWeight: '700', color: C.ink, lineHeight: 22 },
  evSub: { fontSize: 13, color: C.sub, marginTop: 1 },
});
