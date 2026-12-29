// 달력을 종이책처럼 넘기기 — 손가락을 따라 오른쪽 끝이 말려 접히고, 그 아래로 옆 장이 드러난다
// 접힌 선 f = 폭 - d/2, 접혀 넘어온 종이 끝 = 폭 - d. d가 0이면 펼친 상태, 폭의 두 배면 다 넘어간 상태.
import React, { useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { Animated, PanResponder, Platform, StyleSheet, View, ViewStyle, useWindowDimensions } from 'react-native';
import { C } from '@/lib/tokens';
import { useReduceMotion } from '@/lib/use-reduce-motion';
import { EASE } from './components';

type Dir = 1 | -1;
export interface PageTurnHandle {
  flip: (dir: Dir) => void;
}
interface Props {
  keyOf: (offset: number) => string; // 0 = 지금 장, 1 = 다음, -1 = 이전
  render: (offset: number) => React.ReactNode;
  onTurn: (dir: Dir) => void;
  onStart?: () => void; // 손가락으로 밀기 시작할 때
  ref?: React.Ref<PageTurnHandle>;
}

const gradient = (value: string) => ({ experimental_backgroundImage: value, backgroundImage: value }) as ViewStyle;

export function PageTurn({ keyOf, render, onTurn, onStart, ref }: Props) {
  const [turn, setTurn] = useState<Dir | null>(null);
  const [height, setHeight] = useState(0);
  const { width } = useWindowDimensions();
  const still = useReduceMotion();
  const d = useRef(new Animated.Value(0)).current;
  const live = useRef({ turn: null as Dir | null, run: 0, turned: false, pull: 1 as Dir, width, still, onTurn, onStart });
  Object.assign(live.current, { width, still, onTurn, onStart });

  const api = useMemo(() => {
    const L = live.current;
    const begin = (dir: Dir) => {
      L.turn = dir;
      d.setValue(dir === 1 ? 0 : L.width * 2);
      setTurn(dir);
    };
    const end = (commit: boolean) => {
      const dir = L.turn;
      if (!dir) return;
      L.run++; // 진행 중이던 애니메이션의 완료 처리를 막는다
      L.turn = null;
      d.stopAnimation();
      if (commit) {
        L.turned = true;
        L.onTurn(dir);
      }
      setTurn(null);
    };
    const settle = (commit: boolean, duration: number) => {
      const run = ++L.run;
      const open = (L.turn === 1) !== commit; // 넘어간 뒤 위 장이 펼쳐져 있는지
      Animated.timing(d, { toValue: open ? 0 : L.width * 2, duration, easing: EASE, useNativeDriver: true }).start(({ finished }) => {
        if (finished && run === L.run) end(commit);
      });
    };
    const flip = (dir: Dir) => {
      end(true); // 연달아 누르면 앞의 장은 바로 넘긴다
      if (L.still) return L.onTurn(dir);
      begin(dir);
      requestAnimationFrame(() => L.turn === dir && settle(true, 480));
    };
    const moved = (dx: number) => Math.min(L.width, Math.max(0, -dx * (L.turn ?? 1)));
    const pan = PanResponder.create({
      // 가로로 분명히 움직였을 때만 — 위아래 스크롤과 약속 누르기는 그대로 둔다
      onMoveShouldSetPanResponderCapture: (_, g) => {
        L.pull = g.dx < 0 ? 1 : -1; // 잡는 순간 dx가 0으로 돌아가므로 방향을 여기서 기억한다
        return g.numberActiveTouches === 1 && Math.abs(g.dx) > 10 && Math.abs(g.dx) > Math.abs(g.dy) * 1.6;
      },
      onPanResponderGrant: () => {
        end(true);
        L.onStart?.();
        begin(L.pull);
      },
      onPanResponderMove: (_, g) => {
        if (!L.turn) return;
        const m = moved(g.dx) * 2;
        d.setValue(L.turn === 1 ? m : L.width * 2 - m);
      },
      onPanResponderRelease: (_, g) => {
        if (!L.turn) return;
        const m = moved(g.dx) / L.width;
        const speed = -g.vx * L.turn;
        const commit = speed > 0.3 || (m > 0.25 && speed > -0.3);
        if (L.still) return end(commit);
        settle(commit, 180 + 260 * (commit ? 1 - m : m));
      },
      onPanResponderTerminate: () => L.turn && settle(false, 200),
      onPanResponderTerminationRequest: () => false,
    });
    return { flip, end, pan };
  }, [d]);

  useImperativeHandle(ref, () => ({ flip: api.flip }), [api]);

  // 넘기는 도중 다른 날짜로 이동하면 넘기기를 그만둔다 (책장이 넘어가 바뀐 날짜는 제외)
  const current = keyOf(0);
  useEffect(() => {
    if (!live.current.turned) api.end(false);
    live.current.turned = false;
  }, [current, api]);
  useEffect(() => () => api.end(false), [api]);

  const offsets = turn === 1 ? [1, 0] : turn === -1 ? [0, -1] : [0];
  const topOffset = turn === 1 ? 0 : turn === -1 ? -1 : null;
  const half = Animated.divide(d, 2);
  const fold = Animated.subtract(width, half);
  const lift = d.interpolate({ inputRange: [0, 60, width * 2 - 60, width * 2], outputRange: [0, 1, 1, 0] });
  return (
    <View style={s.book} onLayout={(e) => setHeight(e.nativeEvent.layout.height)} {...api.pan.panHandlers}>
      {offsets.map((offset) => {
        const top = offset === topOffset;
        return (
          <View key={keyOf(offset)} style={top ? [s.top, { minHeight: height }] : undefined} aria-hidden={!!turn && offset !== 0}>
            {top && <Animated.View style={[s.cast, { opacity: lift, transform: [{ translateX: fold }] }]} />}
            <Animated.View style={top ? [s.clip, { minHeight: height, transform: [{ translateX: Animated.multiply(half, -1) }] }] : undefined} renderToHardwareTextureAndroid={top}>
              <Animated.View style={{ transform: [{ translateX: top ? half : 0 }] }}>{render(offset)}</Animated.View>
              {top && (
                <>
                  <Animated.View style={[s.edge, { opacity: lift, transform: [{ translateX: Animated.subtract(fold, 26) }] }]} />
                  <Animated.View style={[s.back, { transform: [{ translateX: fold }] }]} />
                  <Animated.View style={[s.curl, { opacity: lift }]} />
                </>
              )}
            </Animated.View>
          </View>
        );
      })}
    </View>
  );
}

const s = StyleSheet.create({
  // 웹에서는 글자 선택이나 브라우저의 뒤로 가기 동작이 끼어들어 넘기기가 끊긴다
  book: Platform.OS === 'web' ? ({ userSelect: 'none', touchAction: 'pan-y' } as ViewStyle) : {},
  top: { position: 'absolute', left: 0, right: 0, top: 0 },
  clip: { overflow: 'hidden', backgroundColor: C.bg },
  // 접힌 종이의 뒷면
  back: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: '#f3efe6' },
  // 접히는 선을 따라 둥글게 말린 명암
  curl: { position: 'absolute', right: 0, top: 0, bottom: 0, width: 64, ...gradient('linear-gradient(to right, rgba(120,104,78,0), rgba(255,255,255,0.75) 55%, rgba(120,104,78,0.22))') },
  // 넘어온 종이가 지금 장에 드리우는 그림자
  edge: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 26, ...gradient('linear-gradient(to right, rgba(60,48,30,0), rgba(60,48,30,0.16))') },
  // 들린 종이가 아래 장에 드리우는 그림자
  cast: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 40, ...gradient('linear-gradient(to right, rgba(60,48,30,0.2), rgba(60,48,30,0))') },
});
