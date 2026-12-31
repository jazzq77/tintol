// 글꼴 적용 Text·TextInput — fontWeight를 해당 굵기의 글꼴 파일로 바꿔 준다 (안드로이드·아이폰·웹 같은 모양)
import React from 'react';
import { StyleSheet, Text as RNText, TextInput as RNTextInput, TextProps, TextStyle } from 'react-native';

export const FONTS = {
  'Pretendard-Regular': require('../assets/fonts/Pretendard-Regular.otf'),
  'Pretendard-Medium': require('../assets/fonts/Pretendard-Medium.otf'),
  'Pretendard-SemiBold': require('../assets/fonts/Pretendard-SemiBold.otf'),
  'Pretendard-Bold': require('../assets/fonts/Pretendard-Bold.otf'),
  'Pretendard-ExtraBold': require('../assets/fonts/Pretendard-ExtraBold.otf'),
  'JetBrainsMono-Regular': require('../assets/fonts/JetBrainsMono-Regular.ttf'),
  'JetBrainsMono-Medium': require('../assets/fonts/JetBrainsMono-Medium.ttf'),
  'JetBrainsMono-SemiBold': require('../assets/fonts/JetBrainsMono-SemiBold.ttf'),
};

const SUFFIX: Record<string, string> = { '500': 'Medium', '600': 'SemiBold', '700': 'Bold', '800': 'ExtraBold', bold: 'Bold' };
const MAX_SCALE = 1.15; // 폰 글자 크기를 키워도 달력 칸이 깨지지 않는 한도

function withFont(style: TextProps['style'], mono?: boolean): TextStyle {
  const flat = StyleSheet.flatten(style) ?? {};
  const weight = SUFFIX[String(flat.fontWeight)] ?? 'Regular';
  const family = mono ? `JetBrainsMono-${weight === 'Bold' || weight === 'ExtraBold' ? 'SemiBold' : weight}` : `Pretendard-${weight}`;
  return { includeFontPadding: false, ...flat, fontWeight: 'normal', fontFamily: family };
}

// 한글 단어 중간에서 줄이 바뀌지 않게 글자 사이를 붙인다 (한 줄보다 긴 단어는 그대로 나뉜다)
export const keepWords = (t: string) => t.replace(/([가-힣])(?=[가-힣])/g, '$1\u2060');

export function Text({ mono, style, ...rest }: TextProps & { mono?: boolean }) {
  return <RNText maxFontSizeMultiplier={MAX_SCALE} {...rest} style={withFont(style, mono)} />;
}

export function TextInput({ mono, style, ...rest }: React.ComponentProps<typeof RNTextInput> & { mono?: boolean }) {
  return <RNTextInput maxFontSizeMultiplier={MAX_SCALE} {...rest} style={withFont(style, mono)} />;
}
