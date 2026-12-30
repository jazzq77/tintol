// 새 약속 · 약속 수정 창 — 치수와 문구는 디자인 원본 TinTol.html을 그대로 따른다
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Keyboard, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, TextInput as RNTextInput, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { calendarLabel, PERSONAL_CAL_ID } from '@/lib/calendars';
import { WEEKDAYS, shiftISO, toDate } from '@/lib/date';
import { DEFAULT_TZ, EventFormValues, applyPatch, formToEventFields } from '@/lib/form-values';
import { lunarOf } from '@/lib/lunar';
import { isLunar, nextOccurrence, nthOccurrence } from '@/lib/repeat-ops';
import { MAX_EVERY } from '@/lib/repeat';
import { useStore } from '@/lib/store';
import { tzLabel } from '@/lib/timezones';
import { C, COLOR_NAMES, EVENT_COLORS, themed } from '@/lib/tokens';
import { Event, RepeatRule } from '@/lib/types';
import { EASE, Toggle } from './components';
import { DateSheet, ReminderSheet, TzSheet, timeLabel } from './pickers';
import { Text, TextInput } from './text';
import { TimeWheel } from './time-wheel';

const MEMO_MAX = 200;
type Picker = 'startDate' | 'endDate' | 'until' | 'reminder' | 'tz' | null;

/* 아래에서 올라오는 창 */
function FormSheet({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const y = useRef(new Animated.Value(height)).current;
  useEffect(() => {
    Animated.timing(y, { toValue: 0, duration: 300, easing: EASE, useNativeDriver: true }).start();
  }, [y]);
  return (
    <KeyboardAvoidingView style={f.root} behavior="padding">
      <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: C.scrim }]} onPress={onClose} accessibilityLabel="닫기" />
      <Animated.View style={[f.panel, { maxHeight: Math.min(height * 0.92, height - insets.top - 8), transform: [{ translateY: y }] }]}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingTop: 12, paddingHorizontal: 22, paddingBottom: Math.max(36, insets.bottom + 16) }}>
          <View style={f.grab} />
          {children}
        </ScrollView>
      </Animated.View>
    </KeyboardAvoidingView>
  );
}

function Field({ label, right, children }: { label: string; right?: string; children: React.ReactNode }) {
  return (
    <View style={f.field}>
      <View style={f.labelRow}>
        <Text style={f.label}>{label}</Text>
        {!!right && (
          <Text mono style={f.count}>
            {right}
          </Text>
        )}
      </View>
      {children}
    </View>
  );
}

function Input(props: React.ComponentProps<typeof TextInput>) {
  const [focus, setFocus] = useState(false);
  return <TextInput placeholderTextColor={C.sub} {...props} style={[f.input, focus && { borderColor: C.ink }, props.style]} onFocus={() => setFocus(true)} onBlur={() => setFocus(false)} />;
}

const CalendarIcon = () => (
  <View style={i.cal}>
    <View style={i.calTop} />
  </View>
);
const ClockIcon = () => (
  <View style={i.clock}>
    <View style={i.hand1} />
    <View style={i.hand2} />
  </View>
);

function PickBox({ text, icon, label, disabled, on, onPress, style }: { on?: boolean; text: string; icon: React.ReactNode; label: string; disabled?: boolean; onPress: () => void; style?: object }) {
  return (
    <Pressable style={[f.input, f.pick, disabled && f.disabled, on && { borderColor: C.ink }, style]} disabled={disabled} onPress={onPress} accessibilityLabel={`${label} ${text}`}>
      <Text style={f.pickTxt} numberOfLines={1}>
        {text}
      </Text>
      {icon}
    </Pressable>
  );
}

function Chip({ text, on, small, accent, label, onPress }: { text: string; on: boolean; small?: boolean; accent?: boolean; label?: string; onPress: () => void }) {
  const bg = accent ? C.accent : C.ink;
  return (
    <Pressable
      style={[f.chip, small && f.chipSm, on && { backgroundColor: bg, borderColor: bg }]}
      onPress={onPress}
      hitSlop={{ top: 5, bottom: 5 }}
      accessibilityLabel={label ?? text}
      aria-selected={on}
    >
      <Text style={[f.chipTxt, small && { fontSize: 12 }, on && { color: accent ? C.onAccent : C.onInk }]}>{text}</Text>
    </Pressable>
  );
}

const dateBox = (iso: string) => `${iso.slice(0, 4)}. ${iso.slice(5, 7)}. ${iso.slice(8)}.`;
const dateNote = (iso: string) => {
  const d = toDate(iso);
  return `${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}. (${WEEKDAYS[d.getDay()]})`;
};

/* 반복 설명 — 다음 세 번과 끝나는 날. passed: 이 회차보다 앞서 지나간 횟수 */
function RepeatNote({ v, passed }: { v: EventFormValues; passed: number }) {
  if (v.repeat === '없음') return <Text style={f.note}>반복하지 않아요. 아래에서 주기를 골라주세요.</Text>;
  const ev: Event = { id: '', ...formToEventFields(v), repeatUntil: undefined };
  const d = toDate(v.date);
  const l = lunarOf(v.date);
  const lunar = isLunar(v) && l;
  const often = v.repeat === '매월' && (v.repeatEvery ?? 1) > 1 ? `${v.repeatEvery}개월마다` : v.repeat;
  const next: string[] = [];
  for (let cur = nextOccurrence(ev, v.date); cur && next.length < 3; cur = nextOccurrence(ev, cur)) next.push(cur);
  const last = v.repeatCount ? nthOccurrence(ev, Math.max(0, v.repeatCount - 1 - passed)) : null;
  return (
    <Text style={f.note}>
      {v.repeat === '매일' && '매일 반복.'}
      {v.repeat === '매주' && `매주 ${WEEKDAYS[d.getDay()]}요일 반복.`}
      {v.repeat === '매월' && !lunar && `${often} ${d.getDate()}일 반복.`}
      {v.repeat === '매년' && !lunar && `매년 ${d.getMonth() + 1}월 ${d.getDate()}일 반복.`}
      {lunar && (
        <>
          {often} <Text style={f.noteLunar}>음력 {v.repeat === '매년' ? `${lunar.m}월 ` : ''}{lunar.d}일</Text> 반복.{'\n'}음력 기준이라 양력 날짜는 <Text style={f.noteB}>{v.repeat === '매년' ? '해마다' : '달마다'} 달라져요</Text>.
        </>
      )}
      {next.length > 0 && (
        <>
          {'\n'}다음: <Text style={f.noteB}>{next.map(dateNote).join(' · ')}</Text>
        </>
      )}
      {last && (
        <>
          {'\n'}
          {v.repeatCount}회째인 <Text style={f.noteB}>{dateNote(last)}</Text>에 끝나요.
        </>
      )}
    </Text>
  );
}

const FREQ: RepeatRule[] = ['없음', '매일', '매주', '매월', '매년'];

export function EventForm({
  heading,
  initial,
  passed = 0,
  onSave,
  onClose,
  onDelete,
}: {
  heading: string;
  initial: EventFormValues;
  passed?: number;
  onSave: (v: EventFormValues) => void;
  onClose: (v: EventFormValues) => void;
  onDelete?: () => void;
}) {
  const cals = useStore().sharedCalendars;
  const [v, setV] = useState(initial);
  const patch = (p: Partial<EventFormValues>) => setV((prev) => applyPatch(prev, p));
  const [picker, setPicker] = useState<Picker>(null);
  const [missing, setMissing] = useState(false); // 제목 없이 저장을 눌렀을 때
  const [countTxt, setCountTxt] = useState(String(initial.repeatCount ?? 10));
  const [everyTxt, setEveryTxt] = useState(String(initial.repeatEvery ?? 2));
  const [wheel, setWheel] = useState<'start' | 'end' | null>(null); // 펼쳐 둔 시간 고르기
  const spinning = useRef<Partial<EventFormValues> | null>(null); // 아직 굴러가는 중인 시각
  const spin = (which: 'start' | 'end') => {
    Keyboard.dismiss();
    setWheel((w) => (w === which ? null : which));
  };
  const timeWheel = (which: 'start' | 'end') =>
    wheel === which &&
    !v.allDay && (
      <TimeWheel
        label={which === 'start' ? '시작' : '종료'}
        value={v[which]}
        onSpin={(t) => (spinning.current = { [which]: t })}
        onChange={(t) => {
          spinning.current = null;
          patch({ [which]: t });
        }}
      />
    );
  const current = () => (spinning.current ? applyPatch(v, spinning.current) : v);
  const setEvery = (n: number) => {
    const every = Math.min(MAX_EVERY, Math.max(1, n));
    setEveryTxt(String(every));
    patch({ repeat: '매월', repeatEvery: every });
  };
  const close = () => setPicker(null);
  const titleRef = useRef<React.ComponentRef<typeof RNTextInput>>(null);
  const isNew = !onDelete;
  useEffect(() => {
    if (!isNew) return;
    const t = setTimeout(() => titleRef.current?.focus(), 320); // 창이 다 올라온 뒤에 키보드를 연다
    return () => clearTimeout(t);
  }, [isNew]);
  const pick = (p: Partial<EventFormValues>) => {
    patch(p);
    close();
  };
  const repeating = v.repeat !== '없음';
  const endMode = v.repeatCount ? 'count' : v.repeatUntil ? 'date' : 'none';
  const memoMax = Math.max(MEMO_MAX, initial.memo.length);
  const samePattern = v.repeat === initial.repeat && (v.repeatEvery ?? 1) === (initial.repeatEvery ?? 1) && isLunar(v) === isLunar(initial);

  const save = () => {
    if (!v.title.trim()) {
      setMissing(true);
      return;
    }
    onSave(current());
  };

  return (
    <FormSheet onClose={() => onClose(current())}>
      <View style={f.head}>
        <Text style={f.heading}>{heading}</Text>
        <Pressable style={f.x} onPress={() => onClose(current())} hitSlop={8} accessibilityLabel="창 닫기">
          <Text style={f.xTxt}>×</Text>
        </Pressable>
      </View>

      <Field label="제목">
        <Input value={v.title} onChangeText={(title) => (setMissing(false), patch({ title }))} placeholder="예: 민지랑 저녁" ref={titleRef} />
        {missing && <Text style={f.error}>제목을 입력해 주세요</Text>}
      </Field>

      <View style={f.switchRow}>
        <Text style={f.switchLabel}>종일</Text>
        <Toggle on={v.allDay} onChange={(allDay) => patch({ allDay })} label="종일" />
      </View>

      <Field label="시작">
        <View style={f.dt}>
          <PickBox label="시작 날짜" text={dateBox(v.date)} icon={<CalendarIcon />} onPress={() => setPicker('startDate')} style={{ flex: 1.35 }} />
          <PickBox label="시작 시간" text={timeLabel(v.start)} icon={<ClockIcon />} disabled={v.allDay} on={wheel === 'start'} onPress={() => spin('start')} style={{ flex: 1 }} />
        </View>
        {timeWheel('start')}
      </Field>
      <Field label="종료">
        <View style={f.dt}>
          <PickBox label="종료 날짜" text={dateBox(v.endDate)} icon={<CalendarIcon />} onPress={() => setPicker('endDate')} style={{ flex: 1.35 }} />
          <PickBox label="종료 시간" text={timeLabel(v.end)} icon={<ClockIcon />} disabled={v.allDay} on={wheel === 'end'} onPress={() => spin('end')} style={{ flex: 1 }} />
        </View>
        {timeWheel('end')}
      </Field>
      {initial.timezone !== DEFAULT_TZ && (
        <Field label="시간대">
          <PickBox label="시간대" text={`${tzLabel(v.timezone)} 시간`} icon={<Text style={f.caret}>⌄</Text>} onPress={() => setPicker('tz')} />
        </Field>
      )}

      <Field label="반복">
        <View style={f.repBox}>
          <Text style={f.repLabel}>반복 주기</Text>
          <View style={f.chips}>
            {FREQ.map((r) => (
              <Chip key={r} text={r} label={`반복 ${r}`} on={v.repeat === r && !v.repeatEvery} onPress={() => patch({ repeat: r, repeatEvery: undefined, ...(r === '없음' && { repeatUntil: undefined, repeatCount: undefined }) })} />
            ))}
            <Chip text="임의선택" label="반복 임의선택" on={!!v.repeatEvery} onPress={() => setEvery(Number(everyTxt) || 2)} />
          </View>
          {!!v.repeatEvery && (
            <View style={f.countRow}>
              <Pressable style={f.stepBtn} onPress={() => setEvery(v.repeatEvery! - 1)} hitSlop={6} accessibilityLabel="한 달 줄이기">
                <Text style={f.stepTxt}>−</Text>
              </Pressable>
              <TextInput
                mono
                style={f.countInput}
                value={everyTxt}
                keyboardType="number-pad"
                maxLength={2}
                selectTextOnFocus
                onChangeText={(x) => {
                  const digits = x.replace(/\D/g, '');
                  if (Number(digits) >= 1) setEvery(Number(digits));
                  else setEveryTxt('');
                }}
                onBlur={() => setEveryTxt(String(v.repeatEvery ?? 2))}
                accessibilityLabel="반복 개월 수"
              />
              <Pressable style={f.stepBtn} onPress={() => setEvery(v.repeatEvery! + 1)} hitSlop={6} accessibilityLabel="한 달 늘리기">
                <Text style={f.stepTxt}>+</Text>
              </Pressable>
              <Text style={f.countTxt}>개월마다 (최대 {MAX_EVERY})</Text>
            </View>
          )}
          <Text style={f.repLabel}>달력 기준</Text>
          <View style={f.chips}>
            <Chip small text="양력 반복" on={v.repeatCal === 'solar'} onPress={() => patch({ repeatCal: 'solar' })} />
            <Chip small accent text="음력 반복" on={v.repeatCal === 'lunar'} onPress={() => patch({ repeatCal: 'lunar' })} />
          </View>
          {v.repeat !== '매월' && v.repeat !== '매년' && (
            <Text style={f.calHint}>{repeating ? '매일·매주는 양력과 음력 결과가 같아요' : '반복을 고르면 달력 기준이 적용돼요'}</Text>
          )}
          <RepeatNote v={v} passed={samePattern ? passed : 0} />
          {repeating && (
            <>
              <Text style={f.repLabel}>반복 종료</Text>
              <View style={f.chips}>
                <Chip small text="없음" label="반복 종료 없음" on={endMode === 'none'} onPress={() => patch({ repeatUntil: undefined, repeatCount: undefined })} />
                <Chip small text="날짜" label="반복 종료 날짜" on={endMode === 'date'} onPress={() => patch({ repeatUntil: v.repeatUntil ?? shiftISO(v.date, 365), repeatCount: undefined })} />
                <Chip small text="횟수" label="반복 종료 횟수" on={endMode === 'count'} onPress={() => patch({ repeatUntil: undefined, repeatCount: Number(countTxt) || 10 })} />
              </View>
              {endMode === 'date' && <PickBox label="반복 종료일" text={dateBox(v.repeatUntil!)} icon={<CalendarIcon />} onPress={() => setPicker('until')} style={f.mini} />}
              {endMode === 'count' && (
                <View style={f.countRow}>
                  <TextInput
                    mono
                    style={f.countInput}
                    value={countTxt}
                    keyboardType="number-pad"
                    maxLength={3}
                    onChangeText={(x) => {
                      const digits = x.replace(/\D/g, '');
                      setCountTxt(digits);
                      if (Number(digits) >= 1) patch({ repeatCount: Number(digits) });
                    }}
                    onBlur={() => setCountTxt(String(v.repeatCount ?? 10))}
                    accessibilityLabel="반복 횟수"
                  />
                  <Text style={f.countTxt}>회</Text>
                </View>
              )}
            </>
          )}
        </View>
      </Field>

      <Field label="장소">
        <Input value={v.location} onChangeText={(location) => patch({ location })} placeholder="선택" />
      </Field>
      <Field label="메모" right={`${v.memo.length}/${memoMax}`}>
        <Input value={v.memo} onChangeText={(memo) => patch({ memo })} maxLength={memoMax} multiline textAlignVertical="top" placeholder="준비물, 함께하는 사람, 기억하고 싶은 것…" style={f.memo} />
      </Field>
      <Field label="알림">
        <PickBox label="알림" text={v.reminders.join(', ') || '없음'} icon={<View style={i.chev} />} onPress={() => setPicker('reminder')} />
      </Field>
      {cals.length > 0 && (
        <Field label="캘린더">
          <View style={f.chips}>
            {[PERSONAL_CAL_ID, ...cals.map((c) => c.id)].map((id) => (
              <Chip key={id} text={calendarLabel(id, cals)} label={`캘린더 ${calendarLabel(id, cals)}`} on={v.calendarId === id} onPress={() => patch({ calendarId: id })} />
            ))}
          </View>
        </Field>
      )}
      <Field label="색상">
        <View style={f.colors}>
          {EVENT_COLORS.map((c, n) => (
            <Pressable
              key={c}
              onPress={() => patch({ color: n })}
              hitSlop={{ top: 7, bottom: 7, left: 5, right: 5 }}
              accessibilityLabel={`색상 ${COLOR_NAMES[n]}`}
              aria-selected={v.color === n}
            >
              <View style={[f.swatch, { backgroundColor: c }]} />
              {v.color === n && <View style={f.swatchOn} />}
            </Pressable>
          ))}
        </View>
      </Field>

      <View style={f.actions}>
        <Pressable style={({ pressed }) => [f.cancel, pressed && { backgroundColor: C.line }]} onPress={() => onClose(current())}>
          <Text style={f.cancelTxt}>취소</Text>
        </Pressable>
        <Pressable style={({ pressed }) => [f.save, pressed && { backgroundColor: C.inkPress }]} onPress={save}>
          <Text style={f.saveTxt}>저장</Text>
        </Pressable>
      </View>
      {onDelete && (
        <Pressable style={({ pressed }) => [f.del, pressed && { backgroundColor: C.dangerSoft }]} onPress={onDelete}>
          <Text style={f.delTxt}>이 약속 삭제</Text>
        </Pressable>
      )}

      {picker === 'startDate' && <DateSheet title="시작 날짜" value={v.date} onApply={(date) => pick({ date })} onClose={close} />}
      {picker === 'endDate' && <DateSheet title="종료 날짜" value={v.endDate} onApply={(endDate) => pick({ endDate })} onClose={close} />}
      {picker === 'until' && <DateSheet title="반복 종료일" value={v.repeatUntil ?? v.date} onApply={(d) => pick({ repeatUntil: d < v.date ? v.date : d })} onClose={close} />}
      {picker === 'reminder' && <ReminderSheet value={v.reminders} onApply={(reminders) => pick({ reminders })} onClose={close} />}
      {picker === 'tz' && <TzSheet value={v.timezone} onApply={(timezone) => pick({ timezone })} onClose={close} />}
    </FormSheet>
  );
}

const f = themed(() => StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  panel: { backgroundColor: C.bg, borderTopLeftRadius: 28, borderTopRightRadius: 28, overflow: 'hidden' },
  grab: { width: 40, height: 5, borderRadius: 3, backgroundColor: C.line, alignSelf: 'center', marginBottom: 14 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 },
  heading: { fontSize: 19, fontWeight: '700', color: C.ink },
  x: { width: 30, height: 30, borderRadius: 15, backgroundColor: C.soft, alignItems: 'center', justifyContent: 'center' },
  xTxt: { fontSize: 18, lineHeight: 22, color: C.sub },
  field: { marginBottom: 11 },
  labelRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 },
  label: { fontSize: 12, lineHeight: 14, fontWeight: '600', color: C.sub },
  count: { fontSize: 11, lineHeight: 14, color: C.faint },
  error: { fontSize: 12, color: C.danger, marginTop: 6 },
  input: { height: 44, borderRadius: 12, borderWidth: 1, borderColor: C.line, backgroundColor: C.card, paddingHorizontal: 14, paddingVertical: 0, fontSize: 15, color: C.ink },
  memo: { height: 88, paddingTop: 11, paddingBottom: 11, lineHeight: 22 },
  pick: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  pickTxt: { flexShrink: 1, fontSize: 15, color: C.ink },
  disabled: { opacity: 0.38, backgroundColor: C.box },
  mini: { height: 38, borderRadius: 10, paddingHorizontal: 12 },
  caret: { fontSize: 15, color: C.ink },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 2, marginBottom: 11 },
  switchLabel: { fontSize: 13, fontWeight: '600', color: C.sub },
  dt: { flexDirection: 'row', gap: 8 },
  repBox: { backgroundColor: C.box, borderRadius: 12, padding: 12, gap: 10 },
  repLabel: { fontSize: 11, lineHeight: 13, fontWeight: '600', color: C.faint },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { height: 32, paddingHorizontal: 13, borderRadius: 16, borderWidth: 1, borderColor: C.line, backgroundColor: C.card, alignItems: 'center', justifyContent: 'center' },
  chipSm: { height: 29, paddingHorizontal: 11 },
  chipTxt: { fontSize: 13, fontWeight: '600', color: C.sub },
  calHint: { fontSize: 10.5, lineHeight: 16, color: C.faint, marginTop: -4 },
  note: { fontSize: 11.5, lineHeight: 17, color: C.sub },
  noteB: { fontSize: 11.5, fontWeight: '600', color: C.ink },
  noteLunar: { fontSize: 11.5, fontWeight: '600', color: C.accent },
  countRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  countInput: { width: 72, height: 38, borderRadius: 10, borderWidth: 1, borderColor: C.line, backgroundColor: C.card, textAlign: 'center', fontSize: 14, color: C.ink, paddingVertical: 0 },
  stepBtn: { width: 38, height: 38, borderRadius: 19, borderWidth: 1, borderColor: C.line, backgroundColor: C.card, alignItems: 'center', justifyContent: 'center' },
  stepTxt: { fontSize: 18, lineHeight: 22, fontWeight: '600', color: C.ink },
  countTxt: { fontSize: 13, color: C.sub },
  colors: { flexDirection: 'row', gap: 10 },
  swatch: { width: 30, height: 30, borderRadius: 15 },
  swatchOn: { position: 'absolute', top: -4, left: -4, width: 38, height: 38, borderRadius: 19, borderWidth: 2, borderColor: C.ink },
  actions: { flexDirection: 'row', gap: 10, marginTop: 8 },
  cancel: { flex: 1, height: 52, borderRadius: 14, backgroundColor: C.soft, alignItems: 'center', justifyContent: 'center' },
  cancelTxt: { fontSize: 16, fontWeight: '600', color: C.sub },
  save: { flex: 1.8, height: 52, borderRadius: 14, backgroundColor: C.ink, alignItems: 'center', justifyContent: 'center' },
  saveTxt: { fontSize: 16, fontWeight: '600', color: C.onInk },
  del: { height: 46, borderRadius: 14, marginTop: 8, alignItems: 'center', justifyContent: 'center' },
  delTxt: { fontSize: 14, fontWeight: '600', color: C.danger },
}));

const i = themed(() => StyleSheet.create({
  cal: { width: 13, height: 13, borderWidth: 1.5, borderColor: C.ink, borderRadius: 1.5 },
  calTop: { height: 2.5, backgroundColor: C.ink },
  clock: { width: 14, height: 14, borderRadius: 7, borderWidth: 1.4, borderColor: C.ink },
  hand1: { position: 'absolute', left: 4.9, top: 2.2, width: 1.3, height: 4, backgroundColor: C.ink },
  hand2: { position: 'absolute', left: 4.9, top: 5, width: 3.4, height: 1.3, backgroundColor: C.ink },
  chev: { width: 7, height: 7, borderRightWidth: 1.8, borderBottomWidth: 1.8, borderColor: C.ink, transform: [{ rotate: '45deg' }], marginTop: -4 },
}));
