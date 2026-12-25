// 틴톨 공통 컴포넌트
import React, { useEffect, useRef } from 'react';
import { Animated, Easing, KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C } from '@/lib/tokens';
import { Text } from './text';

export const EASE = Easing.bezier(0.2, 0.8, 0.2, 1);

/* 상태바 자리 — 실제 상태바(시계·배터리) 높이만큼 비움 */
export function StatusBar() {
  return <View style={{ height: useSafeAreaInsets().top, backgroundColor: C.bg }} />;
}

/* 하단 여백 — 시스템 내비게이션 바 높이만큼 비움 */
export function HomeBar() {
  return <View style={{ height: useSafeAreaInsets().bottom, backgroundColor: C.bg }} />;
}

/* 뒤로가기 헤더 */
export function BackHeader({ label, onBack }: { label: string; onBack: () => void }) {
  return (
    <View style={st.backHead}>
      <Pressable onPress={onBack} hitSlop={12}>
        <Text style={st.backTxt}>‹ {label}</Text>
      </Pressable>
    </View>
  );
}

/* 선택된 항목이 보이는 위치에서 시작하는 가로 스크롤 */
export function StripScroll({ startX, children, ...rest }: { startX: number } & React.ComponentProps<typeof ScrollView>) {
  const ref = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const placed = useRef(false);
  return (
    <ScrollView
      ref={ref}
      horizontal
      showsHorizontalScrollIndicator={false}
      onContentSizeChange={() => {
        if (placed.current) return;
        placed.current = true;
        ref.current?.scrollTo({ x: Math.max(0, startX), animated: false });
      }}
      {...rest}
    >
      {children}
    </ScrollView>
  );
}

/* 토스트 — 하단 중앙, 자동으로 사라짐. 삭제했을 때는 실행취소 가능 */
export function Toast({ toast, onUndo, onDone }: { toast: { kind: string; text: string; seq: number } | null; onUndo: () => void; onDone: () => void }) {
  const show = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!toast) return;
    show.setValue(0);
    Animated.timing(show, { toValue: 1, duration: 250, useNativeDriver: true }).start();
    const t = setTimeout(onDone, toast.kind === 'deleted' ? 4000 : 1800); // 삭제는 실행취소할 시간을 더 준다
    return () => clearTimeout(t);
  }, [toast, onDone, show]);

  if (!toast) return null;
  return (
    <View style={st.toastWrap} pointerEvents={toast.kind === 'deleted' ? 'box-none' : 'none'}>
      <Animated.View style={[st.toast, { opacity: show, transform: [{ translateY: show.interpolate({ inputRange: [0, 1], outputRange: [20, 0] }) }] }]}>
        <Text style={st.toastTxt}>{toast.text}</Text>
        {toast.kind === 'deleted' && (
          <Pressable onPress={onUndo} hitSlop={12}>
            <Text style={st.toastUndo}>실행취소</Text>
          </Pressable>
        )}
      </Animated.View>
    </View>
  );
}

/* 켜고 끄는 스위치 */
export function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  const x = useRef(new Animated.Value(on ? 18 : 0)).current;
  useEffect(() => {
    Animated.timing(x, { toValue: on ? 18 : 0, duration: 200, easing: EASE, useNativeDriver: true }).start();
  }, [on, x]);
  return (
    <Pressable
      style={[st.sw, on && { backgroundColor: C.ink }]}
      onPress={() => onChange(!on)}
      hitSlop={10}
      accessibilityRole="switch"
      accessibilityLabel={label}
      aria-checked={on}
    >
      <Animated.View style={[st.swKnob, { transform: [{ translateX: x }] }]} />
    </Pressable>
  );
}

/* 라디오 옵션 — 항목 + 설명 */
export function RadioOption({ label, desc, selected, onSelect }: { label: string; desc?: string; selected: boolean; onSelect: () => void }) {
  return (
    <Pressable style={st.radioRow} onPress={onSelect} accessibilityRole="radio" aria-checked={selected}>
      <View style={[st.radio, selected && st.radioSel]}>{selected && <View style={st.radioInner} />}</View>
      <View style={{ flex: 1 }}>
        <Text style={st.radioLabel}>{label}</Text>
        {desc ? <Text style={st.radioDesc}>{desc}</Text> : null}
      </View>
    </Pressable>
  );
}

/* 바텀 시트 — 내용이 길면 시트 안에서 스크롤, 버튼(footer)은 항상 보임. 어두운 배경을 누르면 닫힘 */
export function BottomSheet({ children, footer, onClose }: { children: React.ReactNode; footer?: React.ReactNode; onClose?: () => void }) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  return (
    <KeyboardAvoidingView style={st.scrim} behavior="padding">
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="닫기" />
      <View style={[st.sheet, { maxHeight: height - insets.top - 24, paddingBottom: insets.bottom + 18 }]}>
        <View style={st.grab} />
        <ScrollView style={{ flexGrow: 0, flexShrink: 1 }} keyboardShouldPersistTaps="handled" nestedScrollEnabled>
          {children}
        </ScrollView>
        {footer}
      </View>
    </KeyboardAvoidingView>
  );
}

/* 화면 위에 띄우는 바텀 시트 — 뒤로 가기 버튼으로 닫힘 */
export function SheetModal({ children, footer, onClose }: { children: React.ReactNode; footer?: React.ReactNode; onClose: () => void }) {
  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <BottomSheet onClose={onClose} footer={footer}>
        {children}
      </BottomSheet>
    </Modal>
  );
}

const st = StyleSheet.create({
  backHead: { paddingHorizontal: 22, paddingVertical: 14 },
  backTxt: { fontSize: 16, fontWeight: '600', color: C.ink },
  toastWrap: { position: 'absolute', left: 0, right: 0, bottom: 110, alignItems: 'center' },
  toast: { flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: C.ink, borderRadius: 20, paddingHorizontal: 16, paddingVertical: 10 },
  toastTxt: { color: C.bg, fontSize: 13 },
  toastUndo: { color: C.bg, fontSize: 13, fontWeight: '700', textDecorationLine: 'underline' },
  sw: { width: 44, height: 26, borderRadius: 13, backgroundColor: C.switchOff, padding: 3 },
  swKnob: { width: 20, height: 20, borderRadius: 10, backgroundColor: C.white, boxShadow: '0 1px 2px rgba(0,0,0,0.18)' },
  scrim: { flex: 1, backgroundColor: C.scrim, justifyContent: 'flex-end' },
  sheet: { backgroundColor: C.bg, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: 22, paddingTop: 12 },
  grab: { width: 40, height: 5, borderRadius: 3, backgroundColor: C.line, alignSelf: 'center', marginBottom: 14 },
  radioRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingVertical: 10 },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: C.faint, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  radioSel: { borderColor: C.ink, backgroundColor: C.ink },
  radioInner: { width: 8, height: 8, borderRadius: 4, backgroundColor: C.white },
  radioLabel: { fontSize: 15, fontWeight: '600', color: C.ink },
  radioDesc: { fontSize: 12, color: C.sub, marginTop: 2 },
});
