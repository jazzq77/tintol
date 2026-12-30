// 설정 — 백업 파일 내보내기/가져오기, 내 캘린더. 서버를 연결한 빌드에서는 계정·서버 백업도 표시
// 백엔드: 개발용 동기화 서버 server/index.mjs (EXPO_PUBLIC_API_URL로 주소 지정)
// 데이터 모델은 offline-first 유지 — 백업/복원은 수동 트리거
import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Linking, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text, TextInput } from '@/components/text';
import { BackHeader, HomeBar, StatusBar, Toggle } from '@/components/components';
import { loadCritterOn, saveCritterOn } from '@/lib/critters';
import { findDuplicates } from '@/lib/duplicates';
import { useStore } from '@/lib/store';
import { C, EVENT_COLORS, SKINS, SkinId, themed } from '@/lib/tokens';
import { HAS_SERVER, clearAuth, deleteAccount, getAuth, login, pullAll, pushAll, saveAuth, signup } from '@/lib/api';
import { pickBackup, saveBackupToFolder, shareBackup } from '@/lib/backup';
import Constants from 'expo-constants';
import { useRouter } from 'expo-router';

export default function SettingsScreen() {
  const router = useRouter();
  const store = useStore();
  const [auth, setAuth] = useState<{ token: string; email: string } | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);

  const doubled = useMemo(() => findDuplicates(store.events).reduce((n, g) => n + g.list.length - 1, 0), [store.events]);
  const [critterOn, setCritterOn] = useState(true);

  useEffect(() => {
    loadCritterOn().then(setCritterOn);
    getAuth().then(setAuth);
  }, []);

  // 백업 파일 작업 공통 처리 — 결과 문장을 돌려주면 알리고, null이면 취소로 보고 조용히 끝냄
  const runFile = async (title: string, job: () => Promise<string | null>) => {
    setBusy(true);
    try {
      const msg = await job();
      if (msg) Alert.alert(title, msg);
    } catch (e) {
      Alert.alert('실패', e instanceof Error ? e.message : '오류가 발생했습니다.');
    } finally {
      setBusy(false);
    }
  };
  const data = { events: store.events, calendars: store.sharedCalendars };
  const doSaveFile = () =>
    runFile('백업 완료', async () => {
      const name = await saveBackupToFolder(data);
      return name && `일정 ${data.events.length}개를 ${name} 파일로 저장했어요.`;
    });
  const doShareFile = () =>
    runFile('백업', async () => {
      await shareBackup(data);
      return null;
    });
  const doImportFile = () =>
    runFile('가져오기 완료', async () => {
      const backup = await pickBackup();
      if (!backup) return null;
      const r = store.importBackup(backup);
      return `새 일정 ${r.added}개를 추가하고 ${r.updated}개를 최신 내용으로 바꿨어요. 원래 있던 일정은 그대로예요.`;
    });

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
      <BackHeader label="달력" onBack={() => router.back()} />
      <ScrollView contentContainerStyle={s.scroll}>
        <Text style={s.title}>설정</Text>

        <Text style={s.section}>배경 스킨</Text>
        <View style={s.skins}>
          {(Object.keys(SKINS) as SkinId[]).map((id) => {
            const { name, colors } = SKINS[id];
            const on = store.skin === id;
            return (
              <Pressable key={id} style={s.skin} onPress={() => store.setSkin(id)} accessibilityRole="radio" aria-checked={on} accessibilityLabel={`${name} 스킨`}>
                <View style={[s.preview, { backgroundColor: colors.bg }, on && { borderColor: C.accent, borderWidth: 3, padding: 7 }]}>
                  <View style={[s.previewBar, { backgroundColor: colors.ink }]} />
                  <View style={[s.previewSheet, { backgroundColor: colors.card }]}>
                    {EVENT_COLORS.map((c) => (
                      <View key={c} style={[s.previewDot, { backgroundColor: c }]} />
                    ))}
                  </View>
                </View>
                <Text style={[s.skinName, on && { color: C.ink, fontWeight: '700' }]}>{on ? `✓ ${name}` : name}</Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={s.section}>데이터 보관</Text>
        <View style={s.card}>
          <Text style={s.cardName}>일정 {store.events.length}개가 이 폰에 저장되어 있어요</Text>
          <Text style={s.cardMeta}>
            앱을 닫거나 폰을 껐다 켜도 그대로 남아요. 앱을 삭제하거나 폰을 바꾸기 전에는 백업 파일을 만들어 두세요. 아이폰 버전에서도 같은 파일을 가져올 수 있어요.
          </Text>
        </View>
        <View style={s.btnCol}>
          {Platform.OS === 'android' && (
            <Pressable style={s.primaryBtn} disabled={busy} onPress={doSaveFile}>
              <Text style={s.primaryTxt}>백업 파일을 폰에 저장</Text>
            </Pressable>
          )}
          <Pressable style={Platform.OS === 'android' ? s.ghostBtn : s.primaryBtn} disabled={busy} onPress={doShareFile}>
            <Text style={Platform.OS === 'android' ? s.ghostTxt : s.primaryTxt}>백업 파일 보내기 (드라이브·메일 등)</Text>
          </Pressable>
          <Pressable style={s.ghostBtn} disabled={busy} onPress={doImportFile}>
            <Text style={s.ghostTxt}>백업 파일 가져오기</Text>
          </Pressable>
        </View>

        <Text style={s.section}>구글 일정</Text>
        <Pressable style={[s.card, { marginTop: 4 }]} onPress={() => router.push('/google-import')} accessibilityRole="button">
          <Text style={s.cardName}>구글 일정 가져오기 ›</Text>
          <Text style={s.cardMeta}>틴톨에 있는 일정은 그대로 두고, 없는 일정만 추가해요.</Text>
        </Pressable>

        <Text style={s.section}>일정 정리</Text>
        <Pressable style={[s.card, { marginTop: 4 }]} onPress={() => router.push('/duplicates')} accessibilityRole="button">
          <Text style={s.cardName}>중복 일정 합치기 ›</Text>
          <Text style={s.cardMeta}>{doubled ? `겹쳐 등록된 일정이 ${doubled}개 있어요.` : '겹쳐 등록된 일정이 없어요.'}</Text>
        </Pressable>

        <Text style={s.section}>곤충 친구</Text>
        <View style={[s.card, s.toggleCard]}>
          <View style={{ flex: 1 }}>
            <Text style={s.cardName}>곤충 보이기</Text>
            <Text style={s.cardMeta}>시간대마다 다른 곤충이 달력 위에서 놀아요. 누르면 오늘 약속을 알려줘요.</Text>
          </View>
          <Toggle
            label="곤충 보이기"
            on={critterOn}
            onChange={(on) => {
              setCritterOn(on);
              saveCritterOn(on);
            }}
          />
        </View>

        <Text style={s.section}>캘린더</Text>
        <Pressable style={[s.card, { marginTop: 4 }]} onPress={() => router.push('/calendars')}>
          <Text style={s.cardName}>내 캘린더 관리 ›</Text>
          <Text style={s.cardMeta}>{['개인', ...store.sharedCalendars.map((c) => c.name)].join(', ')}</Text>
        </Pressable>

        {HAS_SERVER && (
          <>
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
          </>
        )}
        <Text style={s.version}>
          TinTol(
          <Text style={[s.version, s.site]} onPress={() => Linking.openURL('https://www.ErnoAI.com')}>
            www.ErnoAI.com
          </Text>
          ) {Constants.expoConfig?.version}
        </Text>
      </ScrollView>
      <HomeBar />
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  scroll: { paddingBottom: 24 },
  title: { fontSize: 30, fontWeight: '700', letterSpacing: -0.9, color: C.ink, paddingHorizontal: 22, paddingTop: 4 },
  section: { fontSize: 22, fontWeight: '700', color: C.ink, paddingHorizontal: 20, marginTop: 24, marginBottom: 8 },
  card: {
    backgroundColor: C.memo,
    borderRadius: 12,
    padding: 14,
    marginHorizontal: 20,
    marginTop: 16,
  },
  skins: { flexDirection: 'row', gap: 10, paddingHorizontal: 20, marginTop: 4 },
  skin: { flex: 1, alignItems: 'center', gap: 7 },
  preview: { alignSelf: 'stretch', height: 84, borderRadius: 14, borderWidth: 1, borderColor: C.line, padding: 9, justifyContent: 'space-between' },
  previewBar: { width: 22, height: 6, borderRadius: 3 },
  previewSheet: { height: 32, borderRadius: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-evenly' },
  previewDot: { width: 8, height: 8, borderRadius: 4 },
  skinName: { fontSize: 13, lineHeight: 17, color: C.sub },
  toggleCard: { marginTop: 4, flexDirection: 'row', alignItems: 'center', gap: 14 },
  cardName: { fontSize: 16, fontWeight: '700', color: C.ink },
  cardMeta: { fontSize: 13, color: C.sub, marginTop: 4, lineHeight: 19 },
  input: {
    height: 46,
    borderRadius: 9,
    backgroundColor: C.memo,
    borderWidth: 1.5,
    borderColor: C.ink,
    paddingHorizontal: 12,
    marginHorizontal: 20,
    marginTop: 10,
    fontSize: 15,
    color: C.ink,
  },
  btnCol: { gap: 10, paddingHorizontal: 20, marginTop: 16 },
  primaryBtn: {
    height: 52,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.ink,
  },
  primaryTxt: { color: C.onInk, fontSize: 16, fontWeight: '700' },
  ghostBtn: {
    height: 52,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.soft,
  },
  ghostTxt: { color: C.sub, fontSize: 16, fontWeight: '700' },
  dangerBtn: {
    height: 52,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.dangerSoft,
    borderWidth: 1.5,
    borderColor: C.line,
  },
  dangerTxt: { color: C.danger, fontSize: 16, fontWeight: '700' },
  version: { fontSize: 12, color: C.sub, textAlign: 'center', marginTop: 28 },
  site: { textDecorationLine: 'underline' },
  note: { fontSize: 12, color: C.sub, marginTop: 4 },
  link: { fontSize: 14, fontWeight: '700', color: C.ink, textAlign: 'center', marginTop: 8 },
}));
