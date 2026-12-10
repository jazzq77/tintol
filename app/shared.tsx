// SCR-23 공유 캘린더 — 공유 캘린더 목록과 내 권한 관리 (탭바의 공유)
// 실제 상태: store.sharedCalendars (AsyncStorage 영구 저장, hydrated 가드)
// 액션: ＋ 초대 → 구성원 +1 · ＋ 새 캘린더 → 생성(소유자) · 카드 길게 누름 → 이름 바꾸기/삭제
// 삭제 시 해당 캘린더의 일정도 목록에서 제거 (스펙: 권한을 잃은 캘린더의 일정은 사라짐)
import React, { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { BottomSheet, HomeBar, PermissionBadge, StatusBar, TabBar } from '@/components/components';
import { useStore } from '@/lib/store';
import { C } from '@/lib/tokens';
import { SharedCalendar } from '@/lib/types';
import { seedLegacyFixture, clearOneadayStorage } from '@/lib/dev-seed';
import { useRouter } from 'expo-router';

export default function SharedScreen() {
  const router = useRouter();
  const store = useStore();
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [editing, setEditing] = useState<SharedCalendar | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  const owned = store.sharedCalendars.filter((c) => c.role === '소유자');
  const joined = store.sharedCalendars.filter((c) => c.role !== '소유자');

  const create = () => {
    if (!newName.trim()) return;
    store.addCalendar(newName);
    setNewName('');
    setCreating(false);
  };

  const confirmDelete = () => {
    if (!editing) return;
    const target = editing;
    Alert.alert('캘린더 삭제', `${target.name}을(를) 삭제할까요?\n이 캘린더의 일정도 목록에서 사라져요.`, [
      { text: '취소', style: 'cancel' },
      { text: '삭제', style: 'destructive', onPress: () => store.deleteCalendar(target.id) },
    ]);
    setEditing(null);
  };

  // 개발 전용: 구형 데이터 시드/초기화 (__DEV__에서만 표시)
  const seedLegacy = () => {
    seedLegacyFixture().then(() =>
      Alert.alert('시드 완료', '구형 데이터(이름 기반 캘린더·이벤트)를 저장했습니다.\n웹은 새로고침, 기기는 앱을 완전히 종료 후 다시 실행하면 마이그레이션이 실행됩니다.')
    );
  };
  const resetStorage = () => {
    clearOneadayStorage().then(() =>
      Alert.alert('초기화 완료', '저장소를 비웠습니다. 앱을 다시 시작하면 시드 데이터로 시작합니다.')
    );
  };

  return (
    <View style={s.root}>
      <StatusBar />
      <ScrollView contentContainerStyle={s.scroll}>
        <View style={s.titleRow}>
          <Text style={s.title}>공유</Text>
          <Pressable style={s.newBtn} onPress={() => setCreating(true)}>
            <Text style={s.newTxt}>＋ 새 캘린더</Text>
          </Pressable>
        </View>

        <Text style={s.section}>소유한 캘린더</Text>
        {owned.length === 0 && <Text style={s.emptyNote}>소유한 공유 캘린더가 없어요.</Text>}
        {owned.map((c) => (
          <OwnerCard key={c.id} cal={c} onLongPress={() => { setRenameDraft(c.name); setEditing(c); }} onInvite={() => store.inviteMember(c.id)} />
        ))}
        <Text style={s.note}>소유자는 구성원을 초대하고 권한을 바꿀 수 있어요.</Text>

        <Text style={s.section}>참여 중인 캘린더</Text>
        {joined.length === 0 && <Text style={s.emptyNote}>참여 중인 공유 캘린더가 없어요.</Text>}
        {joined.map((c) => (
          <Pressable key={c.id} style={s.card} onLongPress={() => { setRenameDraft(c.name); setEditing(c); }}>
            <View style={{ flex: 1 }}>
              <Text style={s.cardName}>{c.name}</Text>
              <Text style={s.cardMeta}>
                구성원 {c.members}명 · {c.role === '편집자' ? '일정 추가·수정 가능' : '일정 열람만 가능'}
              </Text>
            </View>
            <PermissionBadge role={c.role} />
          </Pressable>
        ))}

        <Text style={s.footnote}>권한을 잃은 캘린더의 일정은 목록·과거 기록에서도 사라져요.</Text>

        {__DEV__ && (
          <View style={s.devRow}>
            <Pressable style={s.devBtn} onPress={seedLegacy}>
              <Text style={s.devTxt}>개발 · 구형 데이터 시드</Text>
            </Pressable>
            <Pressable style={[s.devBtn, { borderColor: C.delBorder }]} onPress={resetStorage}>
              <Text style={[s.devTxt, { color: C.delText }]}>개발 · 저장소 초기화</Text>
            </Pressable>
          </View>
        )}
      </ScrollView>
      <TabBar active="shared" />
      <HomeBar />

      {creating && (
        <BottomSheet>
          <Text style={sh.sheetTitle}>새 공유 캘린더</Text>
          <Text style={sh.sheetBody}>캘린더 이름을 입력해 주세요. 내가 소유자로 시작합니다.</Text>
          <TextInput
            style={sh.input}
            value={newName}
            onChangeText={setNewName}
            placeholder="예: 여행 캘린더"
            placeholderTextColor={C.sub}
            autoFocus
          />
          <View style={sh.btnRow}>
            <Pressable
              style={sh.btnGhost}
              onPress={() => {
                setNewName('');
                setCreating(false);
              }}
            >
              <Text style={sh.btnGhostTxt}>취소</Text>
            </Pressable>
            <Pressable style={[sh.btnPrimary, !newName.trim() && { opacity: 0.4 }]} onPress={create}>
              <Text style={sh.btnPrimaryTxt}>만들기</Text>
            </Pressable>
          </View>
        </BottomSheet>
      )}

      {editing && (
        <BottomSheet>
          <Text style={sh.sheetTitle}>{editing.name}</Text>
          <Text style={sh.sheetBody}>구성원 {editing.members}명 · {editing.role}</Text>
          <TextInput
            style={sh.input}
            value={renameDraft}
            onChangeText={setRenameDraft}
            placeholder="새 이름 입력"
            placeholderTextColor={C.sub}
          />
          <View style={sh.btnRow}>
            <Pressable
              style={sh.btnGhost}
              disabled={!renameDraft.trim() || renameDraft.trim() === editing.name}
              onPress={() => {
                store.renameCalendar(editing.id, renameDraft);
                setEditing(null);
              }}
            >
              <Text style={[sh.btnGhostTxt, (!renameDraft.trim() || renameDraft.trim() === editing.name) && { color: C.divider }]}>
                이름 바꾸기
              </Text>
            </Pressable>
            <Pressable style={[sh.btnPrimary, { backgroundColor: C.delText }]} onPress={confirmDelete}>
              <Text style={sh.btnPrimaryTxt}>삭제</Text>
            </Pressable>
          </View>
          <View style={sh.btnRow}>
            <Pressable style={sh.btnGhost} onPress={() => setEditing(null)}>
              <Text style={sh.btnGhostTxt}>닫기</Text>
            </Pressable>
          </View>
        </BottomSheet>
      )}
    </View>
  );
}

function OwnerCard({
  cal,
  onInvite,
  onLongPress,
}: {
  cal: SharedCalendar;
  onInvite: () => void;
  onLongPress: () => void;
}) {
  return (
    <Pressable style={s.card} onLongPress={onLongPress}>
      <View style={{ flex: 1 }}>
        <Text style={s.cardName}>{cal.name}</Text>
        <Text style={s.cardMeta}>구성원 {cal.members}명 · 일정 공유 중</Text>
      </View>
      <PermissionBadge role={cal.role} />
      <Pressable style={s.inviteBtn} onPress={onInvite}>
        <Text style={s.inviteTxt}>＋ 초대</Text>
      </Pressable>
    </Pressable>
  );
}

const sh = StyleSheet.create({
  sheetTitle: { fontSize: 20, fontWeight: '800', color: C.ink, marginTop: 4 },
  sheetBody: { fontSize: 14, color: C.sub, marginTop: 6 },
  input: {
    height: 46,
    borderRadius: 9,
    backgroundColor: C.fieldBg,
    borderWidth: 1.5,
    borderColor: C.navy,
    paddingHorizontal: 12,
    marginTop: 12,
    fontSize: 15,
    color: C.ink,
  },
  btnRow: { flexDirection: 'row', gap: 10, marginTop: 18 },
  btnGhost: {
    flex: 1,
    height: 52,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.white,
    borderWidth: 1.5,
    borderColor: C.divider,
  },
  btnGhostTxt: { color: C.sub, fontSize: 16, fontWeight: '800' },
  btnPrimary: { flex: 1, height: 52, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: C.navy },
  btnPrimaryTxt: { color: C.white, fontSize: 16, fontWeight: '800' },
});

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  scroll: { paddingBottom: 24 },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 14,
  },
  title: { fontSize: 32, fontWeight: '800', color: C.ink },
  newBtn: {
    height: 38,
    borderRadius: 11,
    backgroundColor: C.navy,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  newTxt: { color: C.white, fontSize: 13, fontWeight: '700' },
  section: { fontSize: 22, fontWeight: '800', color: C.ink, paddingHorizontal: 20, marginTop: 24, marginBottom: 4 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: C.fieldBg,
    borderRadius: 12,
    padding: 14,
    marginHorizontal: 20,
    marginTop: 10,
  },
  cardName: { fontSize: 16, fontWeight: '800', color: C.ink },
  cardMeta: { fontSize: 13, color: C.sub, marginTop: 3 },
  note: { fontSize: 12, color: C.sub, paddingHorizontal: 20, marginTop: 10 },
  emptyNote: { fontSize: 13, color: C.sub, paddingHorizontal: 20, marginTop: 8 },
  inviteBtn: {
    height: 38,
    borderRadius: 11,
    backgroundColor: C.navy,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  inviteTxt: { color: C.white, fontSize: 13, fontWeight: '700' },
  footnote: { fontSize: 12, color: C.sub, paddingHorizontal: 20, marginTop: 20 },
  devRow: { flexDirection: 'row', gap: 10, paddingHorizontal: 20, marginTop: 16 },
  devBtn: {
    flex: 1,
    height: 40,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: C.divider,
    backgroundColor: C.white,
  },
  devTxt: { fontSize: 12, fontWeight: '700', color: C.sub },
});
