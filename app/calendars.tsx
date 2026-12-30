// 내 캘린더 관리 — 일정을 나눠 담는 캘린더(가족·회사 등)를 만들고, 이름을 바꾸고, 삭제 (설정에서 진입)
import React, { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text, TextInput } from '@/components/text';
import { useRouter } from 'expo-router';
import { BackHeader, HomeBar, SheetModal, StatusBar } from '@/components/components';
import { PERSONAL_CAL_ID, calendarColor } from '@/lib/calendars';
import { useStore } from '@/lib/store';
import { C, themed } from '@/lib/tokens';
import { SharedCalendar } from '@/lib/types';

export default function CalendarsScreen() {
  const router = useRouter();
  const store = useStore();
  const [sheet, setSheet] = useState<{ target: SharedCalendar | null } | null>(null); // target 없음 = 새로 만들기
  const [name, setName] = useState('');
  const count = (id: string) => store.events.filter((e) => e.calendarId === id).length;

  const open = (target: SharedCalendar | null) => {
    setName(target?.name ?? '');
    setSheet({ target });
  };
  const close = () => setSheet(null);

  const save = () => {
    if (!name.trim() || !sheet) return;
    if (sheet.target) store.renameCalendar(sheet.target.id, name);
    else store.addCalendar(name);
    close();
  };

  const remove = () => {
    const target = sheet?.target;
    if (!target) return;
    const n = count(target.id);
    close();
    Alert.alert(
      `${target.name} 삭제`,
      n > 0 ? `이 캘린더에 담긴 일정 ${n}개도 함께 삭제되고 되돌릴 수 없어요.` : '이 캘린더를 삭제할까요?',
      [
        { text: '취소', style: 'cancel' },
        { text: '삭제', style: 'destructive', onPress: () => store.deleteCalendar(target.id) },
      ]
    );
  };

  return (
    <View style={s.root}>
      <StatusBar />
      <BackHeader label="설정" onBack={() => router.back()} />
      <ScrollView contentContainerStyle={s.scroll}>
        <Text style={s.title}>내 캘린더</Text>
        <Text style={s.note}>일정을 가족, 회사처럼 나눠 담고 색으로 구분할 수 있어요.</Text>
        <Row name="개인" color={calendarColor(PERSONAL_CAL_ID, store.sharedCalendars)} meta={`일정 ${count(PERSONAL_CAL_ID)}개 · 기본 캘린더`} />
        {store.sharedCalendars.map((c) => (
          <Row
            key={c.id}
            name={c.name}
            color={calendarColor(c.id, store.sharedCalendars)}
            meta={`일정 ${count(c.id)}개`}
            onPress={() => open(c)}
          />
        ))}
        <Pressable style={s.addBtn} onPress={() => open(null)}>
          <Text style={s.addTxt}>＋ 새 캘린더</Text>
        </Pressable>
      </ScrollView>
      <HomeBar />

      {sheet && (
        <SheetModal
          onClose={close}
          footer={
            <View style={s.btnRow}>
              {sheet.target ? (
                <Pressable style={[s.btn, s.btnDel]} onPress={remove}>
                  <Text style={[s.btnTxt, { color: C.danger }]}>삭제</Text>
                </Pressable>
              ) : (
                <Pressable style={[s.btn, s.btnGhost]} onPress={close}>
                  <Text style={[s.btnTxt, { color: C.sub }]}>취소</Text>
                </Pressable>
              )}
              <Pressable style={[s.btn, s.btnPrimary, !name.trim() && { opacity: 0.4 }]} disabled={!name.trim()} onPress={save}>
                <Text style={[s.btnTxt, { color: C.onInk }]}>{sheet.target ? '이름 저장' : '만들기'}</Text>
              </Pressable>
            </View>
          }
        >
          <Text style={s.sheetTitle}>{sheet.target ? '캘린더 편집' : '새 캘린더'}</Text>
          <TextInput
            style={s.input}
            value={name}
            onChangeText={setName}
            placeholder="예: 가족"
            placeholderTextColor={C.sub}
            autoFocus={!sheet.target}
            onSubmitEditing={save}
          />
        </SheetModal>
      )}
    </View>
  );
}

function Row({ name, color, meta, onPress }: { name: string; color: string; meta: string; onPress?: () => void }) {
  return (
    <Pressable style={s.card} onPress={onPress} disabled={!onPress}>
      <View style={[s.dot, { backgroundColor: color }]} />
      <View style={{ flex: 1 }}>
        <Text style={s.cardName}>{name}</Text>
        <Text style={s.cardMeta}>{meta}</Text>
      </View>
      {onPress && <Text style={s.edit}>편집</Text>}
    </Pressable>
  );
}

const s = themed(() => StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  scroll: { paddingHorizontal: 20, paddingBottom: 24 },
  title: { fontSize: 32, fontWeight: '700', color: C.ink, marginTop: 14 },
  note: { fontSize: 13, color: C.sub, marginTop: 6, marginBottom: 6 },
  card: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: C.memo, borderRadius: 12, padding: 14, marginTop: 10 },
  dot: { width: 14, height: 14, borderRadius: 7 },
  cardName: { fontSize: 16, fontWeight: '700', color: C.ink },
  cardMeta: { fontSize: 13, color: C.sub, marginTop: 3 },
  edit: { fontSize: 14, fontWeight: '700', color: C.ink },
  addBtn: { height: 52, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: C.ink, marginTop: 18 },
  addTxt: { color: C.onInk, fontSize: 16, fontWeight: '700' },
  sheetTitle: { fontSize: 20, fontWeight: '700', color: C.ink, marginTop: 4 },
  input: {
    height: 48,
    borderRadius: 9,
    backgroundColor: C.memo,
    borderWidth: 1.5,
    borderColor: C.ink,
    paddingHorizontal: 12,
    marginTop: 12,
    fontSize: 16,
    color: C.ink,
  },
  btnRow: { flexDirection: 'row', gap: 10, marginTop: 18 },
  btn: { flex: 1, height: 52, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  btnGhost: { backgroundColor: C.card, borderWidth: 1.5, borderColor: C.line },
  btnDel: { backgroundColor: C.dangerSoft, borderWidth: 1.5, borderColor: C.line },
  btnPrimary: { backgroundColor: C.ink },
  btnTxt: { fontSize: 16, fontWeight: '700' },
}));
