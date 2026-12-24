// 캘린더 탭 — 월 달력 + 선택한 날의 일정. 제목을 누르면 앞뒤 10년을 한눈에 보는 연도 보기로 전환
import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { DayEventList, HomeBar, StatusBar, StripScroll, TabBar, Toast } from '@/components/components';
import { calendarColor } from '@/lib/calendars';
import { WEEKDAYS, fullDate, pad2, todayISO } from '@/lib/date';
import { DECADE, eventsOn } from '@/lib/day-events';
import { useStore } from '@/lib/store';
import { C } from '@/lib/tokens';

const lastDay = (y: number, m: number) => new Date(y, m, 0).getDate(); // m: 1~12

export default function CalendarScreen() {
  const router = useRouter();
  const store = useStore();
  const { selectedDate, events, sharedCalendars } = store;
  const today = todayISO();
  const [y, m, d] = selectedDate.split('-').map(Number);
  const [yearMode, setYearMode] = useState(false);

  // 다른 달로 옮겨도 같은 날짜를 유지하고, 없는 날짜면 말일로
  const goTo = (year: number, month: number) => {
    const t = new Date(year, month - 1, 1);
    const ny = t.getFullYear();
    const nm = t.getMonth() + 1;
    store.setDate(`${ny}-${pad2(nm)}-${pad2(Math.min(d, lastDay(ny, nm)))}`);
  };

  const days = useMemo(
    () => (yearMode ? [] : Array.from({ length: lastDay(y, m) }, (_, i) => `${y}-${pad2(m)}-${pad2(i + 1)}`).map((iso) => ({ iso, list: eventsOn(events, iso) }))),
    [events, y, m, yearMode]
  );
  const monthCounts = useMemo(() => {
    if (!yearMode) return [];
    return Array.from({ length: 12 }, (_, i) => {
      const seen = new Set<string>();
      for (let k = 1; k <= lastDay(y, i + 1); k++) for (const e of eventsOn(events, `${y}-${pad2(i + 1)}-${pad2(k)}`)) seen.add(e.key);
      return seen.size;
    });
  }, [events, y, yearMode]);

  const lead = new Date(y, m - 1, 1).getDay();
  const selected = days[d - 1]?.list ?? [];
  const thisYear = Number(today.slice(0, 4));
  const firstYear = Math.min(thisYear - DECADE, y);
  const lastYear = Math.max(thisYear + DECADE, y);
  const years = Array.from({ length: lastYear - firstYear + 1 }, (_, i) => firstYear + i);

  return (
    <View style={s.root}>
      <StatusBar />
      <View style={s.head}>
        <Pressable onPress={() => setYearMode((v) => !v)} hitSlop={8} style={{ flex: 1 }} accessibilityLabel="연도 보기 전환">
          <Text style={s.title}>{yearMode ? `${y}년` : `${y}년 ${m}월`} <Text style={s.caret}>{yearMode ? '▴' : '▾'}</Text></Text>
        </Pressable>
        {selectedDate !== today && (
          <Pressable onPress={() => store.setDate(today)} hitSlop={8}>
            <Text style={s.today}>오늘</Text>
          </Pressable>
        )}
        <Pressable onPress={() => (yearMode ? goTo(y - 1, m) : goTo(y, m - 1))} hitSlop={10} accessibilityLabel="이전">
          <Text style={s.nav}>‹</Text>
        </Pressable>
        <Pressable onPress={() => (yearMode ? goTo(y + 1, m) : goTo(y, m + 1))} hitSlop={10} accessibilityLabel="다음">
          <Text style={s.nav}>›</Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={{ paddingBottom: 24 }}>
        {yearMode ? (
          <>
            <StripScroll startX={(y - firstYear - 1.5) * 76} contentContainerStyle={s.years}>
              {years.map((yy) => (
                <Pressable key={yy} style={[s.yearChip, yy === y && s.sel]} onPress={() => goTo(yy, m)}>
                  <Text style={[s.yearTxt, yy === thisYear && { color: C.rust }, yy === y && { color: C.white }]}>{yy}</Text>
                </Pressable>
              ))}
            </StripScroll>
            <View style={s.months}>
              {monthCounts.map((n, i) => (
                <View key={i} style={s.monthWrap}>
                  <Pressable
                    style={[s.month, i + 1 === m && { borderColor: C.navy }]}
                    onPress={() => {
                      goTo(y, i + 1);
                      setYearMode(false);
                    }}
                  >
                    <Text style={s.monthName}>{i + 1}월</Text>
                    <Text style={[s.monthCount, n > 0 && { color: C.rust, fontWeight: '700' }]}>{n > 0 ? `일정 ${n}개` : '없음'}</Text>
                  </Pressable>
                </View>
              ))}
            </View>
          </>
        ) : (
          <>
            <View style={s.week}>
              {WEEKDAYS.map((w, i) => (
                <Text key={w} style={[s.wd, i === 0 && { color: C.delText }]}>
                  {w}
                </Text>
              ))}
            </View>
            <View style={s.grid}>
              {Array.from({ length: lead }, (_, i) => (
                <View key={`e${i}`} style={s.cell} />
              ))}
              {days.map(({ iso, list }, i) => {
                const sel = iso === selectedDate;
                return (
                  <Pressable key={iso} style={s.cell} onPress={() => store.setDate(iso)} accessibilityLabel={`${i + 1}일 일정 ${list.length}개`}>
                    <View style={[s.dayBox, iso === today && s.todayBox, sel && s.sel]}>
                      <Text style={[s.day, (lead + i) % 7 === 0 && { color: C.delText }, sel && { color: C.white }]}>{i + 1}</Text>
                      <View style={s.dots}>
                        {list.slice(0, 3).map((e) => (
                          <View key={e.key} style={[s.dot, { backgroundColor: sel ? C.white : calendarColor(e.event.calendarId, sharedCalendars) }]} />
                        ))}
                      </View>
                    </View>
                  </Pressable>
                );
              })}
            </View>
            <View style={s.listHead}>
              <Text style={s.listTitle}>{fullDate(selectedDate)}</Text>
              <Pressable onPress={() => router.push({ pathname: '/new-event', params: { date: selectedDate } })} style={s.add} accessibilityLabel="새 일정 추가">
                <Text style={s.addTxt}>＋ 새 일정</Text>
              </Pressable>
            </View>
            {selected.length === 0 ? <Text style={s.empty}>등록된 일정이 없어요</Text> : <DayEventList list={selected} />}
          </>
        )}
      </ScrollView>
      <TabBar active="calendar" />
      <HomeBar />
      <Toast toast={store.toast} onUndo={store.undoDelete} onDone={store.clearToast} />
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  head: { flexDirection: 'row', alignItems: 'center', gap: 18, paddingHorizontal: 20, paddingTop: 14, paddingBottom: 10 },
  title: { fontSize: 26, fontWeight: '800', color: C.ink },
  caret: { fontSize: 16, color: C.sub },
  today: { fontSize: 15, fontWeight: '700', color: C.navy },
  nav: { fontSize: 26, fontWeight: '700', color: C.navy, paddingHorizontal: 4 },
  years: { gap: 8, paddingHorizontal: 20, paddingVertical: 8 },
  yearChip: { width: 68, height: 40, borderRadius: 20, backgroundColor: C.fieldBg, alignItems: 'center', justifyContent: 'center' },
  yearTxt: { fontSize: 15, fontWeight: '700', color: C.ink },
  sel: { backgroundColor: C.navy },
  months: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 15, marginTop: 6 },
  monthWrap: { width: '33.333%', padding: 5 },
  month: { backgroundColor: C.fieldBg, borderRadius: 12, borderWidth: 1.5, borderColor: C.fieldBg, paddingVertical: 18, alignItems: 'center' },
  monthName: { fontSize: 18, fontWeight: '800', color: C.ink },
  monthCount: { fontSize: 13, color: C.sub, marginTop: 4 },
  week: { flexDirection: 'row', paddingHorizontal: 12 },
  wd: { width: '14.2857%', textAlign: 'center', fontSize: 12, fontWeight: '700', color: C.sub },
  grid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 12, marginTop: 4 },
  cell: { width: '14.2857%', padding: 2 },
  dayBox: { height: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: 'transparent' },
  todayBox: { borderColor: C.navy },
  day: { fontSize: 16, fontWeight: '700', color: C.ink },
  dots: { flexDirection: 'row', gap: 3, height: 6, marginTop: 4 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  listHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, marginTop: 18 },
  listTitle: { fontSize: 17, fontWeight: '800', color: C.ink },
  add: { height: 38, borderRadius: 11, backgroundColor: C.navy, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  addTxt: { color: C.white, fontSize: 14, fontWeight: '700' },
  empty: { fontSize: 14, color: C.sub, paddingHorizontal: 20, marginTop: 12 },
});
