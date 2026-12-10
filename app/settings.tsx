// 설정 탭 — 계정 가입/로그인, 서버 백업/복원, 계정 삭제 (스토어 계정삭제 요건)
// 백엔드: 개발용 동기화 서버 server/index.mjs (EXPO_PUBLIC_API_URL로 주소 지정)
// 데이터 모델은 offline-first 유지 — 백업/복원은 수동 트리거
import React, { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { HomeBar, StatusBar, TabBar } from '@/components/components';
import { useStore } from '@/lib/store';
import { C } from '@/lib/tokens';
import { clearAuth, deleteAccount, getAuth, login, pullAll, pushAll, saveAuth, signup } from '@/lib/api';
import { useRouter } from 'expo-router';

export default function SettingsScreen() {
  const router = useRouter();
  const store = useStore();
  const [auth, setAuth] = useState<{ token: string; email: string } | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getAuth().then(setAuth);
  }, []);

  const doAuth = async (fn: typeof login) => {
    setBusy(true);
    try {
      const a = await fn(email.trim(), password);
      await saveAuth(a);
      setAuth(a);
      setPassword('');
      Alert.alert('완료', `${a.email} 로그인되었습니다.`);
    } catch (e) {
      Alert.alert('실패', e instanceof Error ? e.message : '오류가 발생했습니다.');
    } finally {
      setBusy(false);
    }
  };

  const doBackup = async () => {
    if (!auth) return;
    setBusy(true);
    try {
      await pushAll({ events: store.events, calendars: store.sharedCalendars, histories: store.histories });
      Alert.alert('백업 완료', '서버에 저장했습니다.');
    } catch (e) {
      Alert.alert('실패', e instanceof Error ? e.message : '오류가 발생했습니다.');
    } finally {
      setBusy(false);
    }
  };

  const doRestore = async () => {
    if (!auth) return;
    setBusy(true);
    try {
      const snap = await pullAll();
      store.restoreSnapshot(snap);
      Alert.alert('복원 완료', '서버 데이터를 불러왔습니다.');
    } catch (e) {
      Alert.alert('실패', e instanceof Error ? e.message : '오류가 발생했습니다.');
    } finally {
      setBusy(false);
    }
  };

  // 계정 삭제 — 서버의 계정+모든 데이터 즉시 삭제 + 로컬 토픽 제거 (스토어 계정삭제 요건)
  const doDeleteAccount = () => {
    Alert.alert('계정 삭제', '계정과 서버에 저장된 모든 데이터가 즉시 삭제됩니다.\n이 작업은 되돌릴 수 없습니다.', [
      { text: '취소', style: 'cancel' },
      {
        text: '삭제',
        style: 'destructive',
        onPress: async () => {
          setBusy(true);
          try {
            await deleteAccount();
            setAuth(null);
            setEmail('');
            Alert.alert('삭제 완료', '계정과 데이터가 삭제되었습니다.');
          } catch (e) {
            Alert.alert('실패', e instanceof Error ? e.message : '오류가 발생했습니다.');
          } finally {
            setBusy(false);
          }
        },
      },
    ]);
  };

  return (
    <View style={s.root}>
      <StatusBar />
      <ScrollView contentContainerStyle={s.scroll}>
        <Text style={s.title}>설정</Text>

        {auth ? (
          <>
            <View style={s.card}>
              <Text style={s.cardName}>{auth.email}</Text>
              <Text style={s.cardMeta}>로그인 중 · 데이터는 이 기기에 저장되고 백업/복원으로 동기화돼요</Text>
            </View>
            <View style={s.btnCol}>
              <Pressable style={s.primaryBtn} disabled={busy} onPress={doBackup}>
                <Text style={s.primaryTxt}>서버에 백업</Text>
              </Pressable>
              <Pressable style={s.primaryBtn} disabled={busy} onPress={doRestore}>
                <Text style={s.primaryTxt}>서버에서 복원</Text>
              </Pressable>
              <Pressable style={s.dangerBtn} disabled={busy} onPress={doDeleteAccount}>
                <Text style={s.dangerTxt}>계정 삭제</Text>
              </Pressable>
              <Text style={s.note}>계정을 삭제하면 서버의 데이터도 함께 삭제되고 되돌릴 수 없어요.</Text>
              <Pressable
                onPress={async () => {
                  await clearAuth();
                  setAuth(null);
                }}
              >
                <Text style={s.link}>로그아웃</Text>
              </Pressable>
            </View>
          </>
        ) : (
          <>
            <Text style={s.section}>계정</Text>
            <Text style={s.note}>가입하면 일정을 서버에 백업하고 다른 기기에서 복원할 수 있어요.</Text>
            <TextInput
              style={s.input}
              value={email}
              onChangeText={setEmail}
              placeholder="이메일"
              placeholderTextColor={C.sub}
              autoCapitalize="none"
              keyboardType="email-address"
            />
            <TextInput
              style={s.input}
              value={password}
              onChangeText={setPassword}
              placeholder="비밀번호 (6자 이상)"
              placeholderTextColor={C.sub}
              secureTextEntry
            />
            <View style={s.btnCol}>
              <Pressable style={s.primaryBtn} disabled={busy || !email.trim() || password.length < 6} onPress={() => doAuth(login)}>
                <Text style={s.primaryTxt}>로그인</Text>
              </Pressable>
              <Pressable style={s.ghostBtn} disabled={busy || !email.trim() || password.length < 6} onPress={() => doAuth(signup)}>
                <Text style={s.ghostTxt}>가입하기</Text>
              </Pressable>
            </View>
          </>
        )}
      </ScrollView>
      <TabBar active="settings" />
      <HomeBar />
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  scroll: { paddingBottom: 24 },
  title: { fontSize: 32, fontWeight: '800', color: C.ink, paddingHorizontal: 20, paddingTop: 14 },
  section: { fontSize: 22, fontWeight: '800', color: C.ink, paddingHorizontal: 20, marginTop: 24, marginBottom: 8 },
  card: {
    backgroundColor: C.fieldBg,
    borderRadius: 12,
    padding: 14,
    marginHorizontal: 20,
    marginTop: 16,
  },
  cardName: { fontSize: 16, fontWeight: '800', color: C.ink },
  cardMeta: { fontSize: 13, color: C.sub, marginTop: 4 },
  input: {
    height: 46,
    borderRadius: 9,
    backgroundColor: C.fieldBg,
    borderWidth: 1.5,
    borderColor: C.navy,
    paddingHorizontal: 12,
    marginHorizontal: 20,
    marginTop: 10,
    fontSize: 15,
    color: C.ink,
  },
  btnCol: { gap: 10, paddingHorizontal: 20, marginTop: 16 },
  primaryBtn: {
    height: 52,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.navy,
  },
  primaryTxt: { color: C.white, fontSize: 16, fontWeight: '800' },
  ghostBtn: {
    height: 52,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.white,
    borderWidth: 1.5,
    borderColor: C.divider,
  },
  ghostTxt: { color: C.sub, fontSize: 16, fontWeight: '800' },
  dangerBtn: {
    height: 52,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.delBg,
    borderWidth: 1.5,
    borderColor: C.delBorder,
  },
  dangerTxt: { color: C.delText, fontSize: 16, fontWeight: '800' },
  note: { fontSize: 12, color: C.sub, marginTop: 4 },
  link: { fontSize: 14, fontWeight: '700', color: C.navy, textAlign: 'center', marginTop: 8 },
});
