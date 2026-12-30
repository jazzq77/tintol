// 위아래로 굴려 고르는 시간 — 오전/오후 · 시 · 분(5분 단위). 가운데 줄이 고른 값이다
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { NativeScrollEvent, NativeSyntheticEvent, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { pad2 } from '@/lib/date';
import { C, themed } from '@/lib/tokens';
import { Text } from './text';

const ROW = 46;
const COPIES = 9; // 시·분은 끝없이 돌아가는 것처럼 여러 벌을 이어 붙이고, 멈출 때마다 가운데 벌로 옮긴다
const PERIODS = ['오전', '오후'];
const HOURS = ['12', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11'];
const MINUTES = Array.from({ length: 12 }, (_, i) => pad2(i * 5));

interface WheelProps {
  label: string;
  items: string[];
  loop?: boolean;
  target: { index: number; seq: number }; // seq가 바뀌면 그 칸으로 굴러간다
  onMove: (index: number, turns: number) => void; // 지나가는 칸마다. turns: 끝을 넘어 한 바퀴 돈 횟수
  onRest: () => void;
  onBusy: () => void;
}

function Wheel({ label, items, loop, target, onMove, onRest, onBusy }: WheelProps) {
  const n = items.length;
  const mid = loop ? Math.floor(COPIES / 2) * n : 0;
  const rows = useMemo(() => (loop ? Array.from({ length: COPIES }, () => items).flat() : items), [items, loop]);
  const ref = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const row = useRef(mid + target.index);
  const [shown, setShown] = useState(row.current);
  const held = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const placed = useRef(false);

  const go = (to: number, animated: boolean) => ref.current?.scrollTo({ y: to * ROW, animated });
  const jump = (to: number) => {
    row.current = to;
    setShown(to);
    go(to, false);
  };

  const seq = useRef(target.seq);
  useEffect(() => {
    if (seq.current === target.seq) return;
    seq.current = target.seq;
    const now = row.current;
    let to = loop ? now - (now % n) + target.index : target.index;
    if (loop && to - now > n / 2) to -= n;
    if (loop && now - to > n / 2) to += n;
    if (to !== now) go(to, true);
  });
  useEffect(() => () => clearTimeout(timer.current), []);

  const settle = (y: number) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      if (held.current) return settle(y);
      if (Math.abs(y - row.current * ROW) > 1) return go(row.current, true); // 칸 사이에 멈췄으면 가까운 칸으로
      const home = mid + (row.current % n);
      if (loop && home !== row.current) jump(home);
      onRest();
    }, 110);
  };
  const scrolled = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (!placed.current) return;
    const y = e.nativeEvent.contentOffset.y;
    const to = Math.min(rows.length - 1, Math.max(0, Math.round(y / ROW)));
    if (to !== row.current) {
      onBusy();
      const turns = Math.floor(to / n) - Math.floor(row.current / n);
      row.current = to;
      setShown(to);
      onMove(to % n, turns);
    }
    settle(y);
  };

  const nudge = (by: number) => {
    const to = row.current + by;
    if (to >= 0 && to < rows.length) go(to, true);
  };
  return (
    <View
      style={s.wheel}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ text: rows[shown] }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => nudge(e.nativeEvent.actionName === 'increment' ? 1 : -1)}
    >
      <ScrollView
        ref={ref}
        style={{ height: ROW * 3 }}
        contentContainerStyle={{ paddingVertical: ROW }}
        contentOffset={{ x: 0, y: row.current * ROW }}
        onContentSizeChange={() => {
          if (!placed.current) go(row.current, false);
          placed.current = true;
        }}
        showsVerticalScrollIndicator={false}
        nestedScrollEnabled
        overScrollMode="never"
        snapToInterval={ROW}
        decelerationRate="fast"
        scrollEventThrottle={16}
        onScroll={scrolled}
        onScrollBeginDrag={() => (held.current = true)}
        onScrollEndDrag={(e) => {
          held.current = false;
          settle(e.nativeEvent.contentOffset.y);
        }}
      >
        {rows.map((x, i) => (
          <Pressable key={i} style={s.row} onPress={() => go(i, true)}>
            <Text style={[s.txt, PERIODS.includes(x) && s.word, i === shown && s.on]}>{x}</Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

interface Props {
  label: string;
  value: string; // HH:mm
  onSpin: (t: string) => void; // 굴러가는 동안의 값
  onChange: (t: string) => void; // 세 칸이 모두 멈췄을 때
}

export function TimeWheel({ label, value, onSpin, onChange }: Props) {
  // 5분 단위가 아닌 약속도 원래 시각을 고를 수 있게 끼워 넣는다
  const [first] = useState(value.slice(3));
  const minutes = useMemo(() => (MINUTES.includes(first) ? MINUTES : [...MINUTES, first].sort()), [first]);
  const read = (t: string) => {
    const h = Number(t.slice(0, 2));
    return { p: h < 12 ? 0 : 1, h: h % 12, m: Math.max(0, minutes.indexOf(t.slice(3))) };
  };
  const at = useRef(read(value));
  const busy = useRef(new Set<string>());
  const sent = useRef(value);
  const [to, setTo] = useState(() => ({ ...at.current, seq: 0, pSeq: 0 }));
  const text = () => `${pad2(at.current.p * 12 + at.current.h)}:${minutes[at.current.m]}`;

  // 바깥에서 값이 바뀌면 (시작을 옮겨 종료가 따라온 경우 등) 그 시각으로 굴린다
  useEffect(() => {
    if (value === sent.current) return;
    sent.current = value;
    const next = read(value);
    at.current = next;
    setTo((t) => ({ ...next, seq: t.seq + 1, pSeq: t.pSeq + 1 }));
  });

  const wheel = (k: 'p' | 'h' | 'm') => ({
    onBusy: () => void busy.current.add(k),
    onMove: (i: number, turns: number) => {
      at.current = { ...at.current, [k]: i };
      if (k === 'h' && turns % 2) {
        // 11시에서 12시로 넘어가면 오전과 오후가 바뀐다
        const p = 1 - at.current.p;
        at.current = { ...at.current, p };
        setTo((t) => ({ ...t, p, pSeq: t.pSeq + 1 }));
      }
      onSpin(text());
    },
    onRest: () => {
      busy.current.delete(k);
      if (busy.current.size || text() === sent.current) return;
      sent.current = text();
      onChange(sent.current);
    },
  });
  return (
    <View style={s.box}>
      <View style={s.band} pointerEvents="none" />
      <Wheel label={`${label} 오전 오후`} items={PERIODS} target={{ index: to.p, seq: to.pSeq }} {...wheel('p')} />
      <Wheel label={`${label} 시`} items={HOURS} loop target={{ index: to.h, seq: to.seq }} {...wheel('h')} />
      <Text style={s.colon}>:</Text>
      <Wheel label={`${label} 분`} items={minutes} loop target={{ index: to.m, seq: to.seq }} {...wheel('m')} />
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  box: { flexDirection: 'row', alignItems: 'center', height: ROW * 3, marginTop: 8, borderRadius: 14, backgroundColor: C.box, overflow: 'hidden' },
  band: { position: 'absolute', left: 8, right: 8, top: ROW, height: ROW, borderRadius: 10, backgroundColor: C.card },
  wheel: { flex: 1 },
  row: { height: ROW, alignItems: 'center', justifyContent: 'center' },
  txt: { fontSize: 22, fontWeight: '600', color: C.faint, opacity: 0.55 },
  word: { fontSize: 17 },
  on: { color: C.ink, fontWeight: '700', opacity: 1 },
  colon: { fontSize: 22, fontWeight: '700', color: C.ink, marginBottom: 3 },
}));
