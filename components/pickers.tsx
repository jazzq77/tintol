// 날짜·시간·알림·시간대를 고르는 바텀 시트
import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { REMINDER_OFFSET_MINUTES } from '@/lib/alarm-plan';
import { WEEKDAYS, pad2, toDate } from '@/lib/date';
import { lunarFull, lunarTag } from '@/lib/lunar';
import { TZ_OPTIONS, tzPreview } from '@/lib/timezones';
import { C } from '@/lib/tokens';
import { SheetModal, StripScroll } from './components';
import { Text, TextInput } from './text';

function Buttons({ onClose, onApply }: { onClose: () => void; onApply?: () => void }) {
  return (
    <View style={s.btnRow}>
      <Pressable style={s.btnGhost} onPress={onClose}>
        <Text style={s.btnGhostTxt}>{onApply ? '취소' : '닫기'}</Text>
      </Pressable>
      {onApply && (
        <Pressable style={s.btnPrimary} onPress={onApply}>
          <Text style={s.btnPrimaryTxt}>적용</Text>
        </Pressable>
      )}
    </View>
  );
}

/* ---------- 날짜 ---------- */
export function DateSheet({ title, value, onApply, onClose }: { title: string; value: string; onApply: (iso: string) => void; onClose: () => void }) {
  const [picked, setPicked] = useState(value);
  const [ym, setYm] = useState(() => ({ y: toDate(value).getFullYear(), m: toDate(value).getMonth() + 1 }));
  const move = (months: number) =>
    setYm(({ y, m }) => {
      const d = new Date(y, m - 1 + months, 1);
      return { y: d.getFullYear(), m: d.getMonth() + 1 };
    });
  const lead = new Date(ym.y, ym.m - 1, 1).getDay();
  const days = new Date(ym.y, ym.m, 0).getDate();
  const cells = Array.from({ length: 42 }, (_, i) => (i < lead || i >= lead + days ? null : `${ym.y}-${pad2(ym.m)}-${pad2(i - lead + 1)}`));
  return (
    <SheetModal onClose={onClose} footer={<Buttons onClose={onClose} onApply={() => onApply(picked)} />}>
      <Text style={s.title}>{title}</Text>
      <Text style={s.body}>
        {picked.replaceAll('-', '.')} ({WEEKDAYS[toDate(picked).getDay()]}) {lunarFull(picked)}
      </Text>
      <View style={s.calHead}>
        <Nav label="이전 해" text="«" onPress={() => move(-12)} />
        <Nav label="이전 달" text="‹" onPress={() => move(-1)} />
        <Text style={s.calMonth}>
          {ym.y}년 {ym.m}월
        </Text>
        <Nav label="다음 달" text="›" onPress={() => move(1)} />
        <Nav label="다음 해" text="»" onPress={() => move(12)} />
      </View>
      <View style={s.calRow}>
        {WEEKDAYS.map((w, i) => (
          <Text key={w} style={[s.calWd, i === 0 && { color: C.accent }]}>
            {w}
          </Text>
        ))}
      </View>
      {Array.from({ length: 6 }, (_, r) => (
        <View key={r} style={s.calRow}>
          {cells.slice(r * 7, r * 7 + 7).map((iso, i) =>
            iso === null ? (
              <View key={i} style={s.calCell} />
            ) : (
              <Pressable key={i} style={[s.calCell, iso === picked && s.calSel]} onPress={() => setPicked(iso)} accessibilityLabel={`${ym.m}월 ${Number(iso.slice(8))}일 선택`}>
                <Text style={[s.calDay, i === 0 && { color: C.accent }, iso === picked && { color: C.bg }]}>{Number(iso.slice(8))}</Text>
                <Text mono style={s.calLunar}>
                  {lunarTag(iso)}
                </Text>
              </Pressable>
            )
          )}
        </View>
      ))}
    </SheetModal>
  );
}

function Nav({ label, text, onPress }: { label: string; text: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} hitSlop={10} accessibilityLabel={label} style={s.calNav}>
      <Text style={s.calNavTxt}>{text}</Text>
    </Pressable>
  );
}

/* ---------- 시간 (시 + 5분 단위) ---------- */
const HOURS = Array.from({ length: 24 }, (_, i) => pad2(i));
const MINUTES = Array.from({ length: 12 }, (_, i) => pad2(i * 5));
const CHIP_STEP = 56; // 칩 너비 48 + 간격 8

// 예: 오후 07:00
export function timeLabel(t: string): string {
  const h = Number(t.slice(0, 2));
  return `${h < 12 ? '오전' : '오후'} ${pad2(h % 12 || 12)}${t.slice(2)}`;
}

function ChipStrip({ options, value, suffix, onPick }: { options: string[]; value: string; suffix: string; onPick: (v: string) => void }) {
  const index = Math.max(0, options.indexOf(value));
  return (
    <StripScroll startX={(index - 2) * CHIP_STEP} contentContainerStyle={{ gap: 8 }} style={{ marginTop: 8 }}>
      {options.map((o) => (
        <Pressable key={o} style={[s.timeChip, o === value && s.chipOn]} onPress={() => onPick(o)} accessibilityLabel={`${o}${suffix}`}>
          <Text mono style={[s.chipTxt, o === value && { color: C.bg }]}>
            {o}
          </Text>
        </Pressable>
      ))}
    </StripScroll>
  );
}

export function TimeSheet({ title, value, onApply, onClose }: { title: string; value: string; onApply: (t: string) => void; onClose: () => void }) {
  const [t, setT] = useState(value);
  const [h, m] = t.split(':');
  const minutes = MINUTES.includes(m) ? MINUTES : [...MINUTES, m].sort();
  return (
    <SheetModal onClose={onClose} footer={<Buttons onClose={onClose} onApply={() => onApply(t)} />}>
      <Text style={s.title}>{title}</Text>
      <Text style={s.body}>{timeLabel(t)}</Text>
      <Text style={s.label}>시</Text>
      <ChipStrip options={HOURS} value={h} suffix="시" onPick={(x) => setT(`${x}:${m}`)} />
      <Text style={s.label}>분</Text>
      <ChipStrip options={minutes} value={m} suffix="분" onPick={(x) => setT(`${h}:${x}`)} />
    </SheetModal>
  );
}

/* ---------- 알림 (여러 개 선택) ---------- */
export function ReminderSheet({ value, onApply, onClose }: { value: string[]; onApply: (r: string[]) => void; onClose: () => void }) {
  const [draft, setDraft] = useState(value);
  const toggle = (r: string) => setDraft((prev) => (prev.includes(r) ? prev.filter((x) => x !== r) : [...prev, r]));
  return (
    <SheetModal onClose={onClose} footer={<Buttons onClose={onClose} onApply={() => onApply(draft)} />}>
      <Text style={s.title}>알림</Text>
      <Text style={s.body}>여러 개를 함께 선택할 수 있어요.</Text>
      <View style={s.wrap}>
        <Pressable style={[s.chip, draft.length === 0 && s.chipOn]} onPress={() => setDraft([])} accessibilityLabel="알림 없음">
          <Text style={[s.chipTxt, draft.length === 0 && { color: C.bg }]}>없음</Text>
        </Pressable>
        {Object.keys(REMINDER_OFFSET_MINUTES).map((r) => (
          <Pressable key={r} style={[s.chip, draft.includes(r) && s.chipOn]} onPress={() => toggle(r)}>
            <Text style={[s.chipTxt, draft.includes(r) && { color: C.bg }]}>{r}</Text>
          </Pressable>
        ))}
      </View>
    </SheetModal>
  );
}

/* ---------- 시간대 (검색형 IANA 목록) ---------- */
export function TzSheet({ value, onApply, onClose }: { value: string; onApply: (tz: string) => void; onClose: () => void }) {
  const [q, setQ] = useState('');
  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return needle ? TZ_OPTIONS.filter((t) => t.label.toLowerCase().includes(needle) || t.id.toLowerCase().includes(needle)) : TZ_OPTIONS;
  }, [q]);
  return (
    <SheetModal onClose={onClose} footer={<Buttons onClose={onClose} />}>
      <Text style={s.title}>시간대</Text>
      <TextInput style={s.search} value={q} onChangeText={setQ} placeholder="도시 또는 영문 검색 (예: 런던, London)" placeholderTextColor={C.faint} />
      <ScrollView style={{ maxHeight: 300, marginTop: 8 }} nestedScrollEnabled keyboardShouldPersistTaps="handled">
        {list.map((t) => (
          <Pressable key={t.id} style={[s.tzRow, t.id === value && { backgroundColor: C.soft }]} onPress={() => onApply(t.id)}>
            <Text style={s.tzLabel}>{t.label}</Text>
            <Text style={s.tzId}>{t.id}</Text>
            <Text mono style={s.tzId2}>
              {tzPreview(t.id)}
            </Text>
          </Pressable>
        ))}
        {list.length === 0 && <Text style={s.body}>검색 결과가 없어요.</Text>}
      </ScrollView>
    </SheetModal>
  );
}

const s = StyleSheet.create({
  title: { fontSize: 19, fontWeight: '700', color: C.ink },
  body: { fontSize: 13, color: C.sub, marginTop: 6 },
  label: { fontSize: 12, fontWeight: '600', color: C.sub, marginTop: 14 },
  calHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 12, marginBottom: 10 },
  calNav: { width: 36, height: 32, alignItems: 'center', justifyContent: 'center' },
  calNavTxt: { fontSize: 18, color: C.ink },
  calMonth: { fontSize: 16, fontWeight: '700', color: C.ink },
  calRow: { flexDirection: 'row' },
  calWd: { flex: 1, textAlign: 'center', fontSize: 11, fontWeight: '600', color: C.faint, paddingBottom: 4 },
  calCell: { flex: 1, height: 42, borderRadius: 12, alignItems: 'center', paddingTop: 7 },
  calSel: { backgroundColor: C.ink },
  calDay: { fontSize: 15, lineHeight: 18, fontWeight: '500', color: C.ink },
  calLunar: { fontSize: 8.5, lineHeight: 10, color: C.faint },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14 },
  chip: { height: 36, paddingHorizontal: 14, borderRadius: 18, borderWidth: 1, borderColor: C.line, backgroundColor: C.white, alignItems: 'center', justifyContent: 'center' },
  timeChip: { width: 48, height: 42, borderRadius: 21, borderWidth: 1, borderColor: C.line, backgroundColor: C.white, alignItems: 'center', justifyContent: 'center' },
  chipOn: { backgroundColor: C.ink, borderColor: C.ink },
  chipTxt: { fontSize: 14, fontWeight: '600', color: C.sub },
  btnRow: { flexDirection: 'row', gap: 10, marginTop: 18 },
  btnGhost: { flex: 1, height: 52, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: C.soft },
  btnGhostTxt: { color: C.sub, fontSize: 16, fontWeight: '600' },
  btnPrimary: { flex: 1.8, height: 52, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: C.ink },
  btnPrimaryTxt: { color: C.bg, fontSize: 16, fontWeight: '600' },
  search: { height: 44, borderRadius: 12, borderWidth: 1, borderColor: C.line, backgroundColor: C.white, paddingHorizontal: 14, marginTop: 12, fontSize: 15, color: C.ink },
  tzRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 12, paddingHorizontal: 6, borderBottomWidth: 1, borderBottomColor: C.line },
  tzLabel: { width: 84, fontSize: 15, fontWeight: '600', color: C.ink },
  tzId: { flex: 1, fontSize: 12, color: C.sub },
  tzId2: { fontSize: 13, color: C.ink },
});
