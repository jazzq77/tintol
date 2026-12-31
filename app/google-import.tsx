// 구글 일정 가져오기 — 폰의 캘린더 권한 한 번으로 읽고, 가져올 캘린더와 개수를 보여준 뒤 추가한다 (설정에서 진입)
import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Text } from '@/components/text';
import { BackHeader, HomeBar, StatusBar, Toggle } from '@/components/components';
import { todayISO } from '@/lib/date';
import { convertEvents, planImport } from '@/lib/google-import';
import { CAN_READ_PHONE, SourceCalendar, pickGoogleFile, readPhoneCalendars, requestAccess } from '@/lib/google-source';
import { useStore } from '@/lib/store';
import { C, themed } from '@/lib/tokens';

type Notice = { title: string; text: string; action?: { label: string; run: () => void } };

export default function GoogleImportScreen() {
  const router = useRouter();
  const store = useStore();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [cals, setCals] = useState<SourceCalendar[] | null>(null);
  const [on, setOn] = useState<Record<string, boolean>>({});
  const [done, setDone] = useState<{ added: number; same: number; differs: number } | null>(null);

  const drafts = useMemo(() => new Map(cals?.map((c) => [c.id, convertEvents(c.events, todayISO())])), [cals]);
  const plan = useMemo(
    () => planImport(store.events, (cals ?? []).filter((c) => on[c.id]).flatMap((c) => drafts.get(c.id) ?? [])),
    [store.events, cals, on, drafts]
  );

  const show = (list: SourceCalendar[]) => {
    setCals(list);
    setOn(Object.fromEntries(list.map((c) => [c.id, c.owned])));
  };

  const run = async (job: () => Promise<void>) => {
    setBusy(true);
    setNotice(null);
    setDone(null);
    try {
      await job();
    } catch (e) {
      setNotice({ title: '일정을 읽지 못했어요', text: e instanceof Error && /[가-힣]/.test(e.message) ? e.message : '잠시 뒤 다시 시도해 주세요.' });
    } finally {
      setBusy(false);
    }
  };

  const fromPhone = () =>
    run(async () => {
      const access = await requestAccess();
      if (access !== 'granted') {
        setNotice({
          title: '캘린더 권한이 필요해요',
          text:
            access === 'blocked'
              ? '아래 버튼을 누르고 권한 → 캘린더 → 허용을 선택한 뒤 다시 시도해 주세요.'
              : '다시 눌러 ‘허용’을 선택하면 가져올 수 있어요. 틴톨은 구글 일정을 읽기만 하고 바꾸지 않아요.',
          action: access === 'blocked' ? { label: '권한 설정 열기', run: () => Linking.openSettings() } : undefined,
        });
        return;
      }
      const list = await readPhoneCalendars();
      if (list.length) show(list);
      else
        setNotice({
          title: '이 폰에 구글 캘린더가 없어요',
          text: '폰에 구글 계정을 추가하고 캘린더 동기화를 켠 뒤 다시 시도해 주세요. 방금 추가했다면 일정이 내려올 때까지 몇 분 걸릴 수 있어요.',
          action: { label: '계정 설정 열기', run: () => Linking.sendIntent('android.settings.SYNC_SETTINGS').catch(() => Linking.openSettings()) },
        });
    });

  const fromFile = () =>
    run(async () => {
      const list = await pickGoogleFile();
      if (list) show(list);
    });

  const save = () => {
    store.importEvents(plan.add);
    setDone({ added: plan.add.length, same: plan.same, differs: plan.differs });
    setCals(null);
  };

  return (
    <View style={s.root}>
      <StatusBar />
      <BackHeader label="설정" onBack={() => router.back()} />
      <ScrollView contentContainerStyle={s.scroll}>
        <Text style={s.title}>구글 일정 가져오기</Text>

        {done && (
          <View style={s.card}>
            <Text style={s.cardName}>{done.added ? `일정 ${done.added}개를 가져왔어요` : '새로 가져올 일정이 없어요'}</Text>
            <Text style={s.cardMeta}>
              {[
                done.same > 0 && `이미 있는 일정 ${done.same}개는 건너뛰었어요.`,
                done.differs > 0 && `전에 가져온 뒤 내용이 달라진 ${done.differs}개는 틴톨 내용을 그대로 두었어요.`,
                '원래 있던 일정은 모두 그대로예요.',
              ]
                .filter(Boolean)
                .join(' ')}
            </Text>
          </View>
        )}
        {notice && (
          <View style={s.card}>
            <Text style={s.cardName}>{notice.title}</Text>
            <Text style={s.cardMeta}>{notice.text}</Text>
            {notice.action && (
              <Pressable onPress={notice.action.run} accessibilityRole="button">
                <Text style={s.link}>{notice.action.label}</Text>
              </Pressable>
            )}
          </View>
        )}

        {cals ? (
          <>
            <Text style={s.lead}>가져올 캘린더를 골라 주세요.</Text>
            {cals.map((c) => (
              <View key={c.id} style={[s.card, s.row]}>
                <View style={{ flex: 1 }}>
                  <Text style={s.cardName}>{c.name || c.account}</Text>
                  <Text style={s.cardMeta}>{[`일정 ${drafts.get(c.id)?.length ?? 0}개`, c.account !== c.name && c.account].filter(Boolean).join(' · ')}</Text>
                </View>
                <Toggle on={!!on[c.id]} onChange={(v) => setOn((o) => ({ ...o, [c.id]: v }))} label={c.name || c.account} />
              </View>
            ))}
            <Text style={s.note}>
              {[
                `새 일정 ${plan.add.length}개`,
                plan.same > 0 && `이미 있어서 건너뛸 일정 ${plan.same}개`,
                plan.differs > 0 && `내용이 달라 틴톨 것을 그대로 둘 일정 ${plan.differs}개`,
              ]
                .filter(Boolean)
                .join(' · ')}
            </Text>
            <View style={s.btns}>
              <Pressable style={[s.primary, !plan.add.length && s.off]} disabled={!plan.add.length} onPress={save} accessibilityRole="button">
                <Text style={s.primaryTxt}>{plan.add.length ? `${plan.add.length}개 가져오기` : '새로 가져올 일정이 없어요'}</Text>
              </Pressable>
              <Pressable style={s.ghost} onPress={() => setCals(null)} accessibilityRole="button">
                <Text style={s.ghostTxt}>취소</Text>
              </Pressable>
            </View>
          </>
        ) : (
          <>
            {CAN_READ_PHONE && (
              <>
                <Text style={s.lead}>
                  버튼을 누르고 ‘허용’을 선택하면 끝이에요. 구글 아이디나 비밀번호는 입력하지 않아요. 틴톨은 일정을 읽기만 하고, 이미 있는 일정은 지우거나 바꾸지 않아요.
                </Text>
                <View style={s.btns}>
                  <Pressable style={s.primary} disabled={busy} onPress={fromPhone} accessibilityRole="button">
                    {busy ? <ActivityIndicator color={C.onInk} /> : <Text style={s.primaryTxt}>이 폰의 구글 일정 가져오기</Text>}
                  </Pressable>
                </View>
              </>
            )}
            <Text style={s.section}>{CAN_READ_PHONE ? '오래된 일정까지 가져오기' : '파일로 가져오기'}</Text>
            <Text style={s.lead}>
              {CAN_READ_PHONE ? '폰에는 최근 일정만 내려와 있을 수 있어요. 몇 년 전 일정이 빠졌다면 구글에서 내보낸 파일로 가져오세요. 겹치는 일정은 건너뛰어요.\n\n' : ''}
              1. 컴퓨터에서 calendar.google.com을 열어요.{'\n'}
              2. 톱니바퀴 → 설정 → 가져오기/내보내기 → 내보내기를 눌러요.{'\n'}
              3. 받은 파일을 폰으로 보낸 뒤 아래에서 골라 주세요.
            </Text>
            <View style={s.btns}>
              <Pressable style={CAN_READ_PHONE ? s.ghost : s.primary} disabled={busy} onPress={fromFile} accessibilityRole="button">
                <Text style={CAN_READ_PHONE ? s.ghostTxt : s.primaryTxt}>내보낸 파일 고르기</Text>
              </Pressable>
            </View>
          </>
        )}
      </ScrollView>
      <HomeBar />
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  scroll: { paddingBottom: 24 },
  title: { fontSize: 30, fontWeight: '700', letterSpacing: -0.9, color: C.ink, paddingHorizontal: 22, paddingTop: 4 },
  section: { fontSize: 18, fontWeight: '700', color: C.ink, paddingHorizontal: 22, marginTop: 36 },
  lead: { fontSize: 14, color: C.sub, lineHeight: 21, paddingHorizontal: 22, marginTop: 10 },
  card: { backgroundColor: C.memo, borderRadius: 12, padding: 14, marginHorizontal: 20, marginTop: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  cardName: { fontSize: 16, fontWeight: '700', color: C.ink },
  cardMeta: { fontSize: 13, color: C.sub, marginTop: 4, lineHeight: 19 },
  link: { fontSize: 14, fontWeight: '700', color: C.ink, textDecorationLine: 'underline', marginTop: 10 },
  note: { fontSize: 13, color: C.sub, lineHeight: 19, paddingHorizontal: 22, marginTop: 14 },
  btns: { gap: 10, paddingHorizontal: 20, marginTop: 16 },
  primary: { height: 52, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: C.ink },
  primaryTxt: { color: C.onInk, fontSize: 16, fontWeight: '700' },
  off: { opacity: 0.4 },
  ghost: { height: 52, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: C.soft },
  ghostTxt: { color: C.sub, fontSize: 16, fontWeight: '700' },
}));
