// SCR-06/10/14 일정 상세 / SCR-18 복원 상세(배지) / SCR-19 배지 소멸 후 — 정보 열람, 수정·삭제 진입점
// 필드: 뒤로가기 헤더(C-19), 주간 줄(C-03), 상세 카드, 상세 필드 dl, 삭제/수정 버튼, 복원 배지
// 전이: 수정 → /edit/[id] · 삭제 → /delete-confirm · ‹ 14일 목록 → /
import React, { useEffect } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import {
  BackHeader,
  DetailCard,
  DetailFields,
  HomeBar,
  RestoredBadge,
  StatusBar,
  WeekStrip,
} from '@/components/components';
import { useStore } from '@/lib/store';
import { C } from '@/lib/tokens';
import { tzLabel } from '@/lib/timezones';
import { useLocalSearchParams, useRouter } from 'expo-router';

export default function DetailScreen() {
  const router = useRouter();
  const { id, occ } = useLocalSearchParams<{ id: string; occ?: string }>();
  const store = useStore();
  const event = store.events.find((e) => e.id === id);

  // SCR-18: 복원 배지는 표시 후 자동 소멸 (SCR-19)
  useEffect(() => {
    if (!store.showBadge) return;
    const t = setTimeout(store.clearBadge, 2500);
    return () => clearTimeout(t);
  }, [store.showBadge, store.clearBadge]);

  if (!event) {
    return (
      <View style={s.root}>
        <StatusBar />
        <BackHeader label="14일 목록" onBack={() => router.dismissTo('/')} />
        <Text style={s.missing}>일정을 찾을 수 없어요</Text>
      </View>
    );
  }

  // 회차 화면이면 표시 날짜 = 해당 회차 (시리즈 시작일 아님)
  const displayDate = occ ?? event.date;
  const day = `${displayDate.slice(8, 10)}일 목록`;

  return (
    <View style={s.root}>
      <StatusBar />
      <BackHeader label={day} onBack={() => router.dismissTo('/')} />
      <WeekStrip selected={displayDate} onSelect={store.setDate} />
      <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>
        <RestoredBadge visible={store.showBadge && store.restoredId === event.id} />
        {occ ? <OccurrenceDetailCard event={event} occ={occ} /> : <DetailCard event={event} />}
        <DetailFields event={event} />
        <View style={s.actions}>
          <Pressable style={[s.btn, s.btnDel]} onPress={() => router.push({ pathname: '/delete-confirm', params: { id: event.id, ...(occ ? { occ } : {}) } })}>
            <Text style={s.btnDelTxt}>삭제</Text>
          </Pressable>
          <Pressable style={[s.btn, s.btnEdit]} onPress={() => router.push({ pathname: '/edit/[id]', params: { id: event.id, ...(occ ? { occ } : {}) } })}>
            <Text style={s.btnEditTxt}>수정</Text>
          </Pressable>
        </View>
      </ScrollView>
      <HomeBar />
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  missing: { marginTop: 40, textAlign: 'center', color: C.sub, fontSize: 14 },
  actions: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 20,
    marginTop: 28,
  },
  btn: { flex: 1, height: 52, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  btnDel: { backgroundColor: C.white, borderWidth: 1.5, borderColor: C.delBorder },
  btnDelTxt: { color: C.delText, fontSize: 16, fontWeight: '800' },
  btnEdit: { backgroundColor: C.navy },
  btnEditTxt: { color: C.white, fontSize: 16, fontWeight: '800' },
  detailCard: { paddingHorizontal: 20, marginTop: 16 },
  dcTitle: { fontSize: 24, fontWeight: '800', color: C.ink, marginBottom: 12 },
  dcBox: { backgroundColor: C.card, borderRadius: 12, padding: 16 },
  dcDate: { fontSize: 15, fontWeight: '700', color: C.ink },
  dcTime: { fontSize: 14, color: C.sub, marginTop: 4 },
});

// 회차 상세 카드 — 시리즈가 아닌 해당 회차 날짜 기준으로 표시
function OccurrenceDetailCard({ event, occ }: { event: NonNullable<ReturnType<typeof useStore>['events'][number]>; occ: string }) {
  const d = new Date(`${occ}T00:00:00`);
  const wd = ['일요일', '월요일', '화요일', '수요일', '목요일', '금요일', '토요일'][d.getDay()];
  return (
    <View style={s.detailCard}>
      <Text style={s.dcTitle} numberOfLines={2}>
        {event.title}
      </Text>
      <View style={s.dcBox}>
        <Text style={s.dcDate}>
          {d.getFullYear()}년 {d.getMonth() + 1}월 {d.getDate()}일 {wd}
        </Text>
        <Text style={s.dcTime}>
          {event.allDay ? '종일' : `${event.start}–${event.end}`} · {event.repeat} 반복
        </Text>
        <Text style={s.dcTime}>{tzLabel(event.timezone)} 시간</Text>
      </View>
    </View>
  );
}
