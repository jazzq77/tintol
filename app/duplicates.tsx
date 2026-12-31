// 중복 일정 합치기 — 겹쳐 등록된 약속을 미리 보여주고, 고른 것만 하나로 합친다
import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { BackHeader, HomeBar, StatusBar } from '@/components/components';
import { Text } from '@/components/text';
import { eventColor } from '@/lib/calendars';
import { dayLabel } from '@/lib/date';
import { findDuplicates } from '@/lib/duplicates';
import { repeatLabel } from '@/lib/repeat';
import { useStore } from '@/lib/store';
import { C, EVENT_COLORS, themed } from '@/lib/tokens';

export default function DuplicatesScreen() {
  const router = useRouter();
  const { events, sharedCalendars, mergeDuplicates } = useStore();
  const groups = useMemo(() => findDuplicates(events), [events]);
  const [skipped, setSkipped] = useState<string[]>([]);
  const [done, setDone] = useState<{ count: number; undo: () => void } | null>(null);
  const chosen = groups.filter((g) => !skipped.includes(g.merged.id));
  const extra = chosen.reduce((n, g) => n + g.list.length - 1, 0);
  const toggle = (id: string) => setSkipped((x) => (x.includes(id) ? x.filter((y) => y !== id) : [...x, id]));

  return (
    <View style={s.root}>
      <StatusBar />
      <BackHeader label="설정" onBack={() => router.back()} />
      <ScrollView contentContainerStyle={s.scroll}>
        <Text style={s.title}>중복 일정 합치기</Text>
        <Text style={s.note}>제목, 날짜, 시간, 반복이 모두 같은 일정을 하나로 합쳐요. 장소와 메모, 알림은 모아서 남기고, 장소가 서로 다른 일정은 합치지 않아요.</Text>
        {done && (
          <View style={s.done}>
            <Text style={s.doneTxt}>겹친 일정 {done.count}개를 합쳤어요</Text>
            <Pressable
              hitSlop={10}
              onPress={() => {
                done.undo();
                setDone(null);
              }}
            >
              <Text style={s.undo}>되돌리기</Text>
            </Pressable>
          </View>
        )}
        {!groups.length && !done && <Text style={s.empty}>겹친 일정이 없어요</Text>}
        {groups.map(({ list, merged: e }) => {
          const on = !skipped.includes(e.id);
          return (
            <Pressable key={e.id} style={[s.card, !on && { opacity: 0.55 }]} onPress={() => toggle(e.id)} accessibilityRole="checkbox" aria-checked={on} accessibilityLabel={`${e.title} ${list.length}개 합치기`}>
              <View style={[s.check, on && { backgroundColor: C.accent, borderColor: C.accent }]}>{on && <Text style={s.tick}>✓</Text>}</View>
              <View style={{ flex: 1 }}>
                <View style={s.row}>
                  <View style={[s.dot, { backgroundColor: EVENT_COLORS[eventColor(e, sharedCalendars)] }]} />
                  <Text style={s.name}>{e.title}</Text>
                </View>
                <Text style={s.meta}>{[`${e.date.slice(0, 4)}년 ${dayLabel(e.date)}`, e.allDay ? '종일' : `${e.start}~${e.end}`, repeatLabel(e)].filter(Boolean).join(' · ')}</Text>
                {!!e.location && <Text style={s.meta}>{e.location}</Text>}
                {!!e.memo && (
                  <Text style={s.meta} numberOfLines={3}>
                    {e.memo}
                  </Text>
                )}
              </View>
              <Text style={s.count}>{list.length}개 → 1개</Text>
            </Pressable>
          );
        })}
      </ScrollView>
      {groups.length > 0 && (
        <View style={s.foot}>
          <Pressable style={[s.btn, !extra && { opacity: 0.4 }]} disabled={!extra} onPress={() => setDone({ count: extra, undo: mergeDuplicates(chosen) })}>
            <Text style={s.btnTxt}>{extra ? `겹친 일정 ${extra}개 합치기` : '합칠 일정을 골라 주세요'}</Text>
          </Pressable>
        </View>
      )}
      <HomeBar />
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  scroll: { paddingHorizontal: 20, paddingBottom: 24 },
  title: { fontSize: 30, lineHeight: 38, fontWeight: '700', letterSpacing: -0.9, color: C.ink, paddingTop: 4 },
  note: { fontSize: 13, lineHeight: 20, color: C.sub, marginTop: 8, marginBottom: 14 },
  empty: { fontSize: 15, color: C.sub, textAlign: 'center', paddingVertical: 48 },
  done: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: C.ink, borderRadius: 14, paddingVertical: 14, paddingHorizontal: 16, marginBottom: 12 },
  doneTxt: { fontSize: 14, fontWeight: '600', color: C.onInk },
  undo: { fontSize: 14, fontWeight: '700', color: C.onInk, textDecorationLine: 'underline' },
  card: { flexDirection: 'row', gap: 12, backgroundColor: C.card, borderWidth: 1, borderColor: C.line, borderRadius: 14, padding: 14, marginBottom: 10 },
  check: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: C.faint, alignItems: 'center', justifyContent: 'center' },
  tick: { fontSize: 13, lineHeight: 16, fontWeight: '800', color: C.onAccent },
  row: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  name: { flex: 1, fontSize: 16, lineHeight: 21, fontWeight: '700', color: C.ink },
  meta: { fontSize: 13, lineHeight: 18, color: C.sub, marginTop: 3 },
  count: { fontSize: 12.5, lineHeight: 21, fontWeight: '600', color: C.accent },
  foot: { paddingHorizontal: 20, paddingTop: 10, paddingBottom: 6 },
  btn: { height: 52, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: C.ink },
  btnTxt: { fontSize: 16, fontWeight: '700', color: C.onInk },
}));
