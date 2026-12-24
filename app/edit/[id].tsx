// SCR-07 편집 화면(기존 값 채움) / SCR-08 제목 입력 중 — 시작/종료·반복·알림·시간대 선택기 동작 연결 버전
// 전이: 저장 → 목록(토스트) · 반복 일정 변경 저장 → /repeat-scope (SCR-22 범위 선택 선행)
// 취소(변경 있음) → /cancel-confirm(pendingChanges) /(없음) → 복귀 · 일정 삭제 → /delete-confirm
import React, { useRef } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { DeleteButton, EditHeader, HomeBar, StatusBar } from '@/components/components';
import {
  EventFormFields,
  defaultFormValues,
  eventToFormValues,
  formDiffs,
  formToEventFields,
  useEventFormValues,
} from '@/components/event-form';
import { useStore } from '@/lib/store';
import { C } from '@/lib/tokens';
import { useLocalSearchParams, useRouter } from 'expo-router';

export default function EditScreen() {
  const router = useRouter();
  const { id, occ } = useLocalSearchParams<{ id: string; occ?: string }>();
  const store = useStore();
  const event = store.events.find((e) => e.id === id);

  const initial = event ? eventToFormValues(event, occ) : defaultFormValues(store.selectedDate);
  const [values, patch] = useEventFormValues(initial);

  const savedRef = useRef(false); // 저장을 두 번 눌러도 한 번만 처리

  if (!event) {
    return (
      <View style={s.root}>
        <StatusBar />
        <EditHeader title="일정 편집" canSave={false} onCancel={() => router.dismissTo('/')} onSave={() => {}} />
      </View>
    );
  }

  const diffs = formDiffs(values, event, store.sharedCalendars, occ);
  const changed = diffs.length > 0;
  const canSave = values.title.trim().length > 0;

  const save = () => {
    if (!canSave || savedRef.current) return;
    // 반복 일정의 변경 저장은 SCR-22 적용 범위 선택 선행 (스펙 시트·확인 규칙)
    if (event.repeat !== '없음' && changed) {
      const fields = formToEventFields(values);
      router.push({
        pathname: '/repeat-scope',
        params: {
          intent: 'save',
          id: event.id,
          ...(occ ? { occ } : {}),
          title: fields.title ?? '',
          allDay: fields.allDay ? '1' : '0',
          date: fields.date ?? event.date,
          endDate: fields.endDate ?? event.date,
          start: fields.start ?? event.start,
          end: fields.end ?? event.end,
          timezone: fields.timezone ?? event.timezone,
          repeat: fields.repeat ?? event.repeat,
          weekday: fields.weekday !== undefined ? String(fields.weekday) : '',
          repeatUntil: fields.repeatUntil ?? '',
          reminder: fields.reminder ?? '없음',
          calendarId: fields.calendarId ?? event.calendarId,
          location: fields.location ?? '',
          memo: fields.memo ?? '',
        },
      });
      return;
    }
    if (!changed) {
      router.back();
      return;
    }
    savedRef.current = true;
    store.setDate(values.date);
    store.updateEvent(event.id, formToEventFields(values));
    router.dismissTo('/');
  };

  const cancel = () => {
    if (!changed) {
      router.back(); // 변경 없음 → 상세 복귀
      return;
    }
    const d = diffs[0]; // SCR-20 pendingChanges — 첫 변경 필드 표시
    router.push({
      pathname: '/cancel-confirm',
      params: { from: 'edit', id: event.id, field: d.field, from2: d.from, to: d.to },
    });
  };

  return (
    <KeyboardAvoidingView style={s.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <StatusBar />
      <EditHeader title="일정 편집" canSave={canSave} onCancel={cancel} onSave={save} />
      <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled">
        <EventFormFields
          values={values}
          patch={patch}
          isNew={false}
        />
        <View style={s.delWrap}>
          <DeleteButton onPress={() => router.push({ pathname: '/delete-confirm', params: { id: event.id, ...(occ ? { occ } : {}) } })} />
        </View>
      </ScrollView>
      <HomeBar />
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  scroll: { paddingBottom: 40 },
  delWrap: { paddingHorizontal: 20, marginTop: 28 },
});
