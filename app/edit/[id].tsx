// 약속 수정 — 반복 약속이면 저장할 때 적용 범위(이번만·이번 이후·전체)를 먼저 고른다
import React, { useEffect, useRef } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { EventForm } from '@/components/event-form';
import { EventFormValues, eventToFormValues, formDiffs, formToEventFields } from '@/lib/form-values';
import { occurrenceIndex } from '@/lib/repeat-ops';
import { useStore } from '@/lib/store';

export default function EditScreen() {
  const router = useRouter();
  const { id, occ } = useLocalSearchParams<{ id: string; occ?: string }>();
  const store = useStore();
  const cals = store.sharedCalendars;
  const event = store.events.find((e) => e.id === id);
  const savedRef = useRef(false);

  useEffect(() => {
    if (!event && !savedRef.current) router.dismissTo('/'); // 이미 지워진 약속의 알림을 누른 경우
  }, [event, router]);
  if (!event) return null;

  const save = (v: EventFormValues) => {
    if (savedRef.current) return;
    if (formDiffs(v, event, cals, occ).length === 0) {
      router.back();
      return;
    }
    const fields = formToEventFields(v);
    if (event.repeat !== '없음') {
      router.push({ pathname: '/repeat-scope', params: { intent: 'save', id: event.id, fields: JSON.stringify(fields), ...(occ ? { occ } : {}) } });
      return;
    }
    savedRef.current = true;
    store.setDate(v.date);
    store.updateEvent(event.id, fields);
    router.dismissTo('/');
  };
  const close = (v: EventFormValues) => {
    const [d] = formDiffs(v, event, cals, occ);
    if (!d) router.back();
    else router.push({ pathname: '/cancel-confirm', params: { what: `${d.field}: ${d.from} → ${d.to}` } });
  };
  return (
    <EventForm
      heading="약속 수정"
      initial={eventToFormValues(event, cals, occ)}
      passed={occ && event.repeatCount ? occurrenceIndex(event, occ) : 0}
      onSave={save}
      onClose={close}
      onDelete={() => router.push({ pathname: '/delete-confirm', params: { id: event.id, ...(occ ? { occ } : {}) } })}
    />
  );
}
