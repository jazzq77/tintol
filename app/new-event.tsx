// 새 약속 — 저장하면 그 날짜로 이동, 입력한 내용이 있을 때 닫으면 한 번 확인
import React, { useRef } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { EventForm } from '@/components/event-form';
import { EventFormValues, defaultFormValues, formToEventFields } from '@/lib/form-values';
import { useStore } from '@/lib/store';

export default function NewEventScreen() {
  const router = useRouter();
  const { date } = useLocalSearchParams<{ date?: string }>();
  const store = useStore();
  const initial = useRef(defaultFormValues(date ?? store.selectedDate)).current;
  const savedRef = useRef(false); // 저장을 두 번 눌러도 한 건만 저장

  const save = (v: EventFormValues) => {
    if (savedRef.current) return;
    savedRef.current = true;
    store.setDate(v.date);
    store.addEvent(formToEventFields(v));
    router.dismissTo('/');
  };
  const close = (v: EventFormValues) => {
    if (JSON.stringify(v) === JSON.stringify(initial)) router.dismissTo('/');
    else router.push({ pathname: '/cancel-confirm', params: { what: v.title.trim() || '새 약속' } });
  };
  return <EventForm heading="새 약속" initial={initial} onSave={save} onClose={close} />;
}
