// 곤충의 말풍선 — 곧 시작하는 약속을 먼저, 이어서 오늘 약속. 바깥을 누르거나 뒤로 가면 닫힌다
import React, { useEffect, useRef } from 'react';
import { Animated, BackHandler, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { eventColor } from '@/lib/calendars';
import { BriefItem, Briefing } from '@/lib/briefing';
import { DayEvent } from '@/lib/day-events';
import { dayLabel } from '@/lib/date';
import { useStore } from '@/lib/store';
import { C, EVENT_COLORS, themed } from '@/lib/tokens';
import { EASE } from './components';
import { Text, keepWords } from './text';

interface Props {
  brief: Briefing;
  today: string;
  top: number; // 말풍선 꼬리가 닿을 위치
  tailX: number;
  onOpen: (d: DayEvent) => void;
  onClose: () => void;
}

export function CritterBrief({ brief, today, top, tailX, onOpen, onClose }: Props) {
  const { height } = useWindowDimensions();
  const show = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(show, { toValue: 1, duration: 220, easing: EASE, useNativeDriver: true }).start();
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [show, onClose]);

  const { urgent, rest, next } = brief;
  const done = rest.filter((i) => i.state === 'done').length;
  const left = rest.length - done + urgent.filter((i) => (i.d.occ ?? i.d.event.date) <= today).length; // 내일 새벽 약속은 오늘에 세지 않는다
  const title = left ? `오늘 약속이 ${left}개 ${done ? '남았어요' : '있어요'}` : done ? '오늘 약속은 모두 끝났어요' : '오늘은 약속이 없어요';
  return (
    <View style={StyleSheet.absoluteFill}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="닫기" />
      <Animated.View style={[s.bubble, { top: top + 8, opacity: show, transform: [{ translateY: show.interpolate({ inputRange: [0, 1], outputRange: [-8, 0] }) }] }]}>
        <View style={[s.tail, { left: tailX - 16 - 7 }]} />
        <ScrollView style={{ maxHeight: height * 0.55 }} contentContainerStyle={s.inner}>
          <Text style={s.title}>{title}</Text>
          <Text style={s.date}>{dayLabel(today)}</Text>
          {urgent.length > 0 && (
            <View style={s.urgent}>
              {urgent.map((i) => (
                <Row key={i.d.key} item={i} onPress={() => onOpen(i.d)} />
              ))}
            </View>
          )}
          {rest.map((i) => (
            <Row key={i.d.key} item={i} onPress={() => onOpen(i.d)} />
          ))}
          {next && <Text style={s.nextLabel}>다음 약속</Text>}
          {next && <Row item={{ d: next.d, state: 'later', when: next.when }} onPress={() => onOpen(next.d)} />}
        </ScrollView>
      </Animated.View>
    </View>
  );
}

function Row({ item, onPress }: { item: BriefItem; onPress: () => void }) {
  const cals = useStore().sharedCalendars;
  const e = item.d.event;
  const hot = item.state === 'now' || item.state === 'soon';
  const meta = [hot && `${e.start}–${e.end}`, e.location].filter(Boolean).join(' · ');
  return (
    <Pressable style={({ pressed }) => [s.row, item.state === 'done' && { opacity: 0.45 }, pressed && { opacity: 0.6 }]} onPress={onPress} accessibilityLabel={`${item.when} ${e.title}`}>
      <View style={[s.bar, { backgroundColor: EVENT_COLORS[eventColor(e, cals)] }]} />
      <View style={{ flex: 1 }}>
        <Text style={s.name} numberOfLines={2}>
          {keepWords(e.title)}
        </Text>
        {!!meta && (
          <Text style={s.meta} numberOfLines={1}>
            {meta}
          </Text>
        )}
      </View>
      <Text style={[s.when, hot && { color: C.accent }]}>{item.when}</Text>
    </Pressable>
  );
}

const s = themed(() => StyleSheet.create({
  bubble: { position: 'absolute', left: 16, right: 16, backgroundColor: C.card, borderRadius: 20, boxShadow: '0 12px 32px rgba(0,0,0,0.18)' },
  tail: { position: 'absolute', top: -6, width: 14, height: 14, borderRadius: 3, backgroundColor: C.card, transform: [{ rotate: '45deg' }] },
  inner: { paddingVertical: 18, paddingHorizontal: 18 },
  title: { fontSize: 17, fontWeight: '700', color: C.ink },
  date: { fontSize: 12, color: C.sub, marginTop: 3, marginBottom: 6 },
  urgent: { backgroundColor: C.accentSoft, borderRadius: 12, marginHorizontal: -8, paddingHorizontal: 8, marginTop: 6, marginBottom: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 },
  bar: { width: 3, alignSelf: 'stretch', minHeight: 20, borderRadius: 2 },
  name: { fontSize: 14.5, fontWeight: '600', color: C.ink },
  meta: { fontSize: 12, color: C.sub, marginTop: 2 },
  when: { fontSize: 13, fontWeight: '600', color: C.sub },
  nextLabel: { fontSize: 12, fontWeight: '600', color: C.faint, marginTop: 8 },
}));
