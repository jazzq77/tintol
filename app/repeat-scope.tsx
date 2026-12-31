// SCR-22 반복 일정 적용 범위 시트 — 반복 일정의 저장·삭제 전 회차 선택 (라디오 기본값 이번만)
// 진입: 반복 일정의 저장(edit) 또는 삭제(detail·delete-confirm 리다이렉트)
// 전이: 이번만/이번 이후/전체 선택 → 선택 → 범위 적용 후 저장·삭제 진행 · 취소 → 시트 닫힘
// 데이터: event{repeat=매주 월요일} · scope∈{THIS_ONLY, THIS_AND_AFTER, ALL}
import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/components/text';
import { BottomSheet, RadioOption } from '@/components/components';
import { useStore } from '@/lib/store';
import { C, themed } from '@/lib/tokens';
import { repeatLabel } from '@/lib/repeat';
import { Event, RepeatScope } from '@/lib/types';
import { fieldDate, toDate } from '@/lib/date';
import { useLocalSearchParams, useRouter } from 'expo-router';

const SCOPE_OPTIONS: { key: RepeatScope; label: string }[] = [
  { key: 'THIS_ONLY', label: '이번만' },
  { key: 'THIS_AND_AFTER', label: '이번 이후' },
  { key: 'ALL', label: '전체' },
];

export default function RepeatScopeScreen() {
  const router = useRouter();
  const store = useStore();
  // fields: 편집 창에서 넘어온 변경값(JSON)
  const { intent, id, occ, fields } = useLocalSearchParams<{ intent?: string; id?: string; occ?: string; fields?: string }>();
  const event = store.events.find((e) => e.id === id);

  const [scope, setScope] = useState<RepeatScope>('THIS_ONLY');

  const apply = () => {
    if (intent === 'save' && event && fields) {
      const patch = JSON.parse(fields) as Omit<Event, 'id'>;
      // JSON에서 빠진 항목(비운 장소·메모, 없앤 종료 조건)도 지워지도록 명시한다
      const cleared = { location: undefined, memo: undefined, weekday: undefined, repeatCal: undefined, repeatEvery: undefined, repeatUntil: undefined, repeatCount: undefined };
      store.setDate(patch.date);
      store.updateEvent(event.id, { ...cleared, ...patch }, scope, occ);
      router.dismissTo('/');
      return;
    }
    // intent === 'confirm-delete' → 범위 적용 후 삭제 확인 시트로 진행 (해당 회차 전달)
    if (event) {
      router.replace({ pathname: '/delete-confirm', params: { id: event.id, scope, ...(occ ? { occ } : {}) } });
    } else {
      router.dismissTo('/');
    }
  };

  if (!event) {
    return (
      <View style={s.fill}>
          <BottomSheet onClose={() => router.back()}>
          <Text style={s.sheetTitle}>반복 약속을 찾을 수 없어요</Text>
          <View style={s.btnRow}>
            <Pressable style={s.btnCancel} onPress={() => router.dismissTo('/')}>
              <Text style={s.btnCancelTxt}>취소</Text>
            </Pressable>
          </View>
        </BottomSheet>
      </View>
    );
  }

  const d = toDate(occ ?? event.date);
  const thisDay = `${d.getMonth() + 1}월 ${d.getDate()}일`;
  const desc: Record<RepeatScope, string> = {
    THIS_ONLY: `이번 회차(${thisDay})에만 적용`,
    THIS_AND_AFTER: '이번 회차를 포함한 이후 모든 회차에 적용',
    ALL: '이 약속의 모든 회차에 적용',
  };

  return (
    <View style={s.fill}>
      <BottomSheet onClose={() => router.back()}>
        <Text style={s.sheetTitle}>적용 범위를 선택해 주세요</Text>
        <Text style={s.sheetBody}>반복되는 약속이에요. 어디까지 {intent === 'save' ? '바꿀지' : '삭제할지'} 선택해 주세요.</Text>
        <View style={s.eventBox}>
          <Text style={s.eventTitle}>{event.title}</Text>
          <Text style={s.eventMeta}>
            {fieldDate(occ ?? event.date)} {event.allDay ? '종일' : `${event.start}–${event.end}`} · {repeatLabel(event)} 반복
          </Text>
        </View>
        <View style={s.radios}>
          {SCOPE_OPTIONS.map((o) => (
            <RadioOption
              key={o.key}
              label={o.label}
              desc={desc[o.key]}
              selected={scope === o.key}
              onSelect={() => setScope(o.key)}
            />
          ))}
        </View>
        <View style={s.btnRow}>
          <Pressable style={s.btnCancel} onPress={() => router.back()}>
            <Text style={s.btnCancelTxt}>취소</Text>
          </Pressable>
          <Pressable style={s.btnApply} onPress={apply}>
            <Text style={s.btnApplyTxt}>선택</Text>
          </Pressable>
        </View>
      </BottomSheet>
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  fill: { flex: 1, backgroundColor: 'transparent' },
  sheetTitle: { fontSize: 20, fontWeight: '700', color: C.ink, marginTop: 4 },
  sheetBody: { fontSize: 14, color: C.sub, marginTop: 8, lineHeight: 20 },
  eventBox: { backgroundColor: C.memo, borderRadius: 10, padding: 14, marginTop: 14 },
  eventTitle: { fontSize: 15, fontWeight: '700', color: C.ink },
  eventMeta: { fontSize: 13, color: C.sub, marginTop: 4 },
  radios: { marginTop: 8 },
  btnRow: { flexDirection: 'row', gap: 10, marginTop: 20 },
  btnCancel: {
    flex: 1,
    height: 52,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.soft,
  },
  btnCancelTxt: { color: C.sub, fontSize: 16, fontWeight: '700' },
  btnApply: {
    flex: 1,
    height: 52,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.ink,
  },
  btnApplyTxt: { color: C.onInk, fontSize: 16, fontWeight: '700' },
}));
