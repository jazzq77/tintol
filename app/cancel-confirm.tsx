// SCR-20 편집 중 취소 확인 시트 — 저장하지 않은 변경 유실 가드
// 전이: 계속 편집 → 편집 복귀(입력 유지) · 변경사항 버리기 → 목록(저장 안 함)
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/components/text';
import { BottomSheet } from '@/components/components';
import { C, themed } from '@/lib/tokens';
import { useLocalSearchParams, useRouter } from 'expo-router';

export default function CancelConfirmScreen() {
  const router = useRouter();
  const { what } = useLocalSearchParams<{ what?: string }>();

  const keepEditing = () => router.back(); // 시트만 닫고 편집 복귀(입력 유지)
  const discard = () => router.dismissTo('/'); // 저장 없이 목록으로

  return (
    <View style={s.fill}>
      <BottomSheet onClose={keepEditing}>
        <Text style={s.sheetTitle}>작성 중인 약속을 버릴까요?</Text>
        <Text style={s.sheetBody}>저장하지 않은 내용은 사라집니다.</Text>
        <View style={s.eventBox}>
          <Text style={s.pendingLabel}>
            {what} (저장 전)
          </Text>
        </View>
        <View style={s.btnRow}>
          <Pressable style={s.btnCancel} onPress={discard}>
            <Text style={s.btnCancelTxt}>변경사항 버리기</Text>
          </Pressable>
          <Pressable style={s.btnKeep} onPress={keepEditing}>
            <Text style={s.btnKeepTxt}>계속 편집</Text>
          </Pressable>
        </View>
      </BottomSheet>
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  fill: { flex: 1, backgroundColor: 'transparent' },
  sheetTitle: { fontSize: 20, fontWeight: '700', color: C.ink, marginTop: 4 },
  sheetBody: { fontSize: 14, color: C.sub, marginTop: 8 },
  eventBox: {
    backgroundColor: C.memo,
    borderRadius: 10,
    padding: 14,
    marginTop: 14,
  },
  pendingLabel: { fontSize: 14, fontWeight: '700', color: C.ink },
  btnRow: { flexDirection: 'row', gap: 10, marginTop: 20 },
  btnCancel: {
    flex: 1,
    height: 52,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.soft,
  },
  btnCancelTxt: { color: C.sub, fontSize: 16, fontWeight: '700' },
  btnKeep: {
    flex: 1,
    height: 52,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.ink,
  },
  btnKeepTxt: { color: C.onInk, fontSize: 16, fontWeight: '700' },
}));
