// SCR-15 삭제 확인 시트 — 파괴적 동작 가드 (백드롭 + 하단 시트)
// 표시: "…을/를 삭제할까요?" + 복구 불가 안내 + 대상(날짜·시간·캘린더)
// 전이: 취소 → 이전 화면 복귀 · 삭제 확정 → store.deleteEvent → 목록(삭제 토스트 + 실행취소)
// 반복 일정은 SCR-22 범위 선택 선행 (본 범위 SCR-01~19는 반복=없음 이므로 즉시 확정; 기본값 기록)
import React, { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { BottomSheet } from '@/components/components';
import { useStore } from '@/lib/store';
import { C } from '@/lib/tokens';
import { fullDate } from '@/lib/date';
import { eulReul } from '@/lib/kr';
import { calendarLabel } from '@/lib/calendars';
import { shiftISO, spanDays } from '@/lib/repeat-ops';
import { RepeatScope } from '@/lib/types';
import { useLocalSearchParams, useRouter } from 'expo-router';

const SCOPE_TEXT: Record<RepeatScope, string> = {
  THIS_ONLY: '이 날짜의 일정만',
  THIS_AND_AFTER: '이 날짜부터 이후 일정이 모두',
  ALL: '지난 일정을 포함해 모두',
};

export default function DeleteConfirmScreen() {
  const router = useRouter();
  const { id, occ, scope } = useLocalSearchParams<{ id: string; occ?: string; scope?: RepeatScope }>();
  const store = useStore();
  const event = store.events.find((e) => e.id === id);

  // 반복 일정은 SCR-22 적용 범위 선택이 선행됨 (스펙 시트·확인 규칙)
  // 범위 미선택 상태면 반복 범위 시트로 교체 이동, 선택 후 복귀하면 시트 표시
  useEffect(() => {
    if (event && event.repeat !== '없음' && !scope) {
      router.replace({
        pathname: '/repeat-scope',
        params: { intent: 'confirm-delete', id: event.id, ...(occ ? { occ } : {}) },
      });
    }
  }, [event, scope, occ, router]);

  if (event && event.repeat !== '없음' && !scope) {
    return <View style={s.fill} />; // 반복 범위 시트로 교체 중
  }

  if (!event) {
    return (
      <View style={s.fill}>
          <BottomSheet onClose={() => router.back()}>
          <Text style={s.sheetTitle}>삭제할 일정을 찾을 수 없어요</Text>
          <View style={s.btnRow}>
            <Pressable style={s.btnCancel} onPress={() => router.dismissTo('/')}>
              <Text style={s.btnCancelTxt}>취소</Text>
            </Pressable>
          </View>
        </BottomSheet>
      </View>
    );
  }

  const start = occ ?? event.date;
  const span = spanDays(event);
  const confirm = () => {
    store.deleteEvent(event.id, scope, occ); // SCR-22 선택 범위·해당 회차 전달
    router.dismissTo('/');
  };

  return (
    <View style={s.fill}>
      <BottomSheet onClose={() => router.back()}>
        <Text style={s.sheetTitle}>
          {event.title}
          {eulReul(event.title)} 삭제할까요?
        </Text>
        <Text style={s.sheetBody}>
          {event.repeat !== '없음'
            ? `반복 일정이에요. ${SCOPE_TEXT[scope ?? 'ALL']} 삭제돼요. 삭제 직후 잠깐 동안만 실행취소할 수 있어요.`
            : '삭제 직후 잠깐 동안만 실행취소할 수 있어요.'}
        </Text>
        <View style={s.eventBox}>
          <Text style={s.eventDate}>
            {`${fullDate(start)}${span > 0 ? ` – ${fullDate(shiftISO(start, span))}` : ''} · ${event.allDay ? '종일' : `${event.start}–${event.end}`}`}
          </Text>
          <Text style={s.eventCal}>{calendarLabel(event.calendarId, store.sharedCalendars)} 캘린더</Text>
        </View>
        <View style={s.btnRow}>
          <Pressable style={s.btnCancel} onPress={() => router.back()}>
            <Text style={s.btnCancelTxt}>취소</Text>
          </Pressable>
          <Pressable style={s.btnDelete} onPress={confirm}>
            <Text style={s.btnDeleteTxt}>삭제</Text>
          </Pressable>
        </View>
      </BottomSheet>
    </View>
  );
}

const s = StyleSheet.create({
  fill: { flex: 1, backgroundColor: 'transparent' },
  sheetTitle: { fontSize: 20, fontWeight: '800', color: C.ink, marginTop: 4 },
  sheetBody: { fontSize: 14, color: C.sub, marginTop: 8, lineHeight: 20 },
  eventBox: {
    backgroundColor: C.fieldBg,
    borderRadius: 10,
    padding: 14,
    marginTop: 14,
  },
  eventDate: { fontSize: 14, fontWeight: '700', color: C.ink },
  eventCal: { fontSize: 13, color: C.sub, marginTop: 4 },
  btnRow: { flexDirection: 'row', gap: 10, marginTop: 20 },
  btnCancel: {
    flex: 1,
    height: 52,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.white,
    borderWidth: 1.5,
    borderColor: C.divider,
  },
  btnCancelTxt: { color: C.sub, fontSize: 16, fontWeight: '800' },
  btnDelete: {
    flex: 1,
    height: 52,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.delText,
  },
  btnDeleteTxt: { color: C.white, fontSize: 16, fontWeight: '800' },
});
