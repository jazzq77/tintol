// SCR-02/03 새 일정 편집 — 시작/종료·반복·알림·시간대 선택기 동작 연결 버전
// 데이터: event{title=∅, date=파라미터, startTime=09:00, endTime=10:00, timezone=서울, repeat/알림=없음, calendar=개인}
// 전이: 저장(제목 있을 때만) → 저장 후 목록(토스트) · 취소(변경 없음) → 목록 / (변경 있음) → /cancel-confirm
import React, { useRef } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { EditHeader, HomeBar, StatusBar } from '@/components/components';
import { EventFormFields, defaultFormValues, useEventFormValues } from '@/components/event-form';
import { useStore } from '@/lib/store';
import { C } from '@/lib/tokens';
import { useRouter, useLocalSearchParams } from 'expo-router';

export default function NewEventScreen() {
  const router = useRouter();
  const { date: dateParam } = useLocalSearchParams<{ date?: string }>();
  const store = useStore();
  const date = dateParam ?? store.selectedDate;

  const [values, patch] = useEventFormValues(defaultFormValues(date));
  const touched = // 변경 여부 → 취소 시 시트 분기
    values.date !== date ||
    !!values.location ||
    !!values.memo ||
    values.title.length > 0 ||
    values.allDay ||
    values.start !== '09:00' ||
    values.end !== '10:00' ||
    values.timezone !== 'Asia/Seoul' ||
    values.repeat !== '없음' ||
    values.reminders.length > 0;

  const savedRef = useRef(false);
  const canSave = values.title.trim().length > 0;

  const save = () => {
    if (!canSave || savedRef.current) return;
    savedRef.current = true; // 저장을 빠르게 두 번 눌러도 한 건만 저장
    store.setDate(values.date); // 저장한 날짜로 이동해 바로 확인
    store.addEvent({
      title: values.title.trim(),
      date: values.date,
      endDate: values.endDate,
      start: values.start,
      end: values.end,
      allDay: values.allDay,
      timezone: values.timezone,
      repeat: values.repeat,
      weekday: values.weekday,
      repeatUntil: values.repeatUntil,
      reminder: values.reminders.length ? values.reminders.join(', ') : '없음',
      calendarId: values.calendarId,
      location: values.location,
      memo: values.memo,
    });
    router.dismissTo('/');
  };

  const cancel = () => {
    if (!touched) {
      router.dismissTo('/'); // 변경 없음 → 즉시 닫힘
      return;
    }
    const field = values.title ? '제목' : values.allDay ? '종일' : '시작';
    const from2 = values.title ? '(없음)' : values.allDay ? '꺼짐' : '09:00';
    const to = values.title || (values.allDay ? '켜짐' : values.start);
    router.push({ pathname: '/cancel-confirm', params: { from: 'new', field, from2, to } });
  };

  return (
    <KeyboardAvoidingView style={s.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <StatusBar />
      <EditHeader title="새 일정" canSave={canSave} onCancel={cancel} onSave={save} />
      <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled">
        <EventFormFields values={values} patch={patch} isNew onTitleTyping={() => {}} />
        {!canSave && <Text style={s.hint}>제목을 입력하면 저장할 수 있어요.</Text>}
      </ScrollView>
      <HomeBar />
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  scroll: { paddingBottom: 40 },
  hint: { fontSize: 12, color: C.sub, marginTop: 8, paddingHorizontal: 20 },
});
