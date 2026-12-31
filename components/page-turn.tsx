// 달력을 종이책처럼 넘기기 — 손가락을 따라 종이가 가로세로로 휘어 접히고, 그 아래로 옆 장이 드러난다
// 접힌 선은 (f, q)를 지나고 rot만큼 기운 직선이다. 선 왼쪽은 아직 펼친 종이, 오른쪽은 접혀 넘어온 뒷면.
// f가 폭이면 펼친 상태, 0이면 다 넘어간 상태.
import React, { useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { Animated, Easing, PanResponder, Platform, StyleSheet, View, ViewStyle, useWindowDimensions } from 'react-native';
import { C, themed } from '@/lib/tokens';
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

const DEG = 180 / Math.PI;
const MAX_TILT = 28;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const gradient = (value: string) => ({ experimental_backgroundImage: value, backgroundImage: value }) as ViewStyle;
const shade = (a: number) => (C.dark ? `rgba(0,0,0,${Math.min(0.8, a * 2.6)})` : `rgba(60,48,30,${a})`);

export function PageTurn({ keyOf, render, onTurn, onStart, ref }: Props) {
  const [turn, setTurn] = useState<Dir | null>(null);
  const [fresh, setFresh] = useState(0);
  const [height, setHeight] = useState(0);
  const [leaf, setLeaf] = useState(0); // 넘어가는 장의 높이
  const { width } = useWindowDimensions();
  const still = useReduceMotion();
  const book = useRef<React.ComponentRef<typeof View>>(null);
  const f = useRef(new Animated.Value(width)).current;
  const q = useRef(new Animated.Value(0)).current;
  const rot = useRef(new Animated.Value(0)).current; // 손가락이 만든 기울기(도)
  const bend = useRef(new Animated.Value(0)).current; // 버튼으로 넘길 때 가운데에서 가장 크게 기우는 정도
  const H = Math.max(height, leaf, 1);
  const live = useRef({ turn: null as Dir | null, run: 0, turned: false, pull: 1 as Dir, top: 0, width, H, still, onTurn, onStart });
  Object.assign(live.current, { width, H, still, onTurn, onStart });

  const api = useMemo(() => {
    const L = live.current;
    const begin = (dir: Dir) => {
      L.turn = dir;
      f.setValue(dir === 1 ? L.width : 0);
      rot.setValue(0);
      bend.setValue(0);
      setTurn(dir);
    };
    const end = (commit: boolean) => {
      const dir = L.turn;
      if (!dir) return;
      L.run++; // 진행 중이던 애니메이션의 완료 처리를 막는다
      L.turn = null;
      f.stopAnimation();
      rot.stopAnimation();
      if (commit) {
        L.turned = true;
        L.onTurn(dir);
      }
      // 기울여 접었던 장을 그대로 펼쳐 두면 안드로이드에서 그 안의 버튼이 눌리지 않는다 — 새로 그린다
      if (commit === (dir === -1)) setFresh((n) => n + 1);
      setTurn(null);
    };
    const settle = (commit: boolean, duration: number, easing = EASE) => {
      const run = ++L.run;
      const open = (L.turn === 1) !== commit; // 넘어간 뒤 위 장이 펼쳐져 있는지
      const to = (v: Animated.Value, toValue: number) => Animated.timing(v, { toValue, duration, easing, useNativeDriver: true });
      Animated.parallel([to(f, open ? L.width : 0), to(rot, 0)]).start(({ finished }) => {
        if (finished && run === L.run) end(commit);
      });
    };
    const flip = (dir: Dir) => {
      end(true); // 연달아 누르면 앞의 장은 바로 넘긴다
      if (L.still) return L.onTurn(dir);
      begin(dir);
      q.setValue(Math.min(L.H, 420) * 0.8);
      bend.setValue(Math.min(13, (L.width / 2 / L.H) * DEG * 0.8));
      requestAnimationFrame(() => L.turn === dir && settle(true, 640, Easing.inOut(Easing.cubic)));
    };
    const moved = (dx: number) => clamp(-dx * (L.turn ?? 1), 0, L.width);
    // 손가락 자리에 맞춰 종이를 접는다. 아래쪽을 잡아 올리면 아래 모서리부터, 위쪽을 잡아 내리면 위 모서리부터 들린다
    const pose = (dx: number, dy: number, y0: number) => {
      const m = moved(dx);
      const at = L.turn === 1 ? L.width - m : m;
      const grab = clamp(y0 - L.top, 0, L.H);
      const y = clamp(grab + dy / 2, 0, L.H);
      const hold = ((grab - L.H / 2) / (L.H / 2)) * 9;
      const lean = (hold + Math.atan2(-dy, m + 90) * DEG * 0.7) * clamp(Math.min(m, L.width - m) / 80, 0, 1);
      const limit = Math.min(MAX_TILT, Math.atan(at / Math.max(y, L.H - y, 1)) * DEG); // 책등 쪽은 떨어지지 않는다
      f.setValue(at);
      q.setValue(y);
      rot.setValue(clamp(lean, -limit, limit));
    };
    const pan = PanResponder.create({
      // 가로로 분명히 움직였을 때만 — 위아래 스크롤과 약속 누르기는 그대로 둔다
      onMoveShouldSetPanResponderCapture: (_, g) => {
        L.pull = g.dx < 0 ? 1 : -1; // 잡는 순간 dx가 0으로 돌아가므로 방향을 여기서 기억한다
        return g.numberActiveTouches === 1 && Math.abs(g.dx) > 10 && Math.abs(g.dx) > Math.abs(g.dy) * 1.6;
      },
      onPanResponderGrant: () => {
        end(true);
        L.onStart?.();
        book.current?.measure((_x, _y, _w, _h, _px, py) => (L.top = py ?? L.top));
        begin(L.pull);
      },
      onPanResponderMove: (_, g) => L.turn && pose(g.dx, g.dy, g.y0),
      onPanResponderRelease: (_, g) => {
        if (!L.turn) return;
        const m = moved(g.dx) / L.width;
        const speed = -g.vx * L.turn;
        const commit = speed > 0.3 || (m > 0.25 && speed > -0.3);
        if (L.still) return end(commit);
        settle(commit, 200 + 300 * (commit ? 1 - m : m));
      },
      onPanResponderTerminate: () => L.turn && settle(false, 200),
      onPanResponderTerminationRequest: () => false,
    });
    return { flip, end, pan };
  }, [f, q, rot, bend]);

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

  // 접힌 선을 오른쪽 변으로 삼는 큰 정사각형으로 종이를 자르고, 안쪽은 거꾸로 돌려 제자리에 둔다
  const half = Math.ceil(Math.hypot(width, H)) + 20;
  const square = { position: 'absolute', width: half * 2, height: half * 2 } as const;
  const fold = useMemo(() => {
    const bow = Animated.multiply(bend, f.interpolate({ inputRange: [0, width / 2, width], outputRange: [0, 1, 0], extrapolate: 'clamp' }));
    const tilt = Animated.add(rot, bow);
    const turnBy = (sign: 1 | -1) => ({ rotate: tilt.interpolate({ inputRange: [-90, 90], outputRange: [`${-90 * sign}deg`, `${90 * sign}deg`] }) });
    const there = [{ translateX: f }, { translateY: q }, turnBy(1)];
    const back = [turnBy(-1), { translateX: Animated.multiply(f, -1) }, { translateY: Animated.multiply(q, -1) }];
    return {
      there,
      clip: [...there, { translateX: -half }],
      page: [{ translateX: half }, ...back],
      flap: [{ translateX: half }, { scaleX: -1 }, ...back],
      lift: f.interpolate({ inputRange: [0, 50, width - 50, width], outputRange: [0, 1, 1, 0], extrapolate: 'clamp' }),
    };
  }, [f, q, rot, bend, width, half]);
  const inside = { position: 'absolute', left: half, top: half, width } as const;

  return (
    <View ref={book} collapsable={false} style={[s.book, !!turn && s.lifted]} onLayout={(e) => setHeight(e.nativeEvent.layout.height)} {...api.pan.panHandlers}>
      {offsets.map((offset) => {
        const top = offset === topOffset;
        return (
          <View key={`${keyOf(offset)}:${fresh}`} style={top ? s.top : undefined} aria-hidden={!!turn && offset !== 0}>
            {top && (
              <View style={[s.under, { width, height: H }]}>
                <Animated.View style={[square, { left: -half, top: -half, opacity: fold.lift, transform: fold.there }]}>
                  <View style={[s.cast, { left: half - 4 }]} />
                </Animated.View>
              </View>
            )}
            <Animated.View style={top ? [square, s.clip, { left: -half, top: -half, transform: fold.clip }] : s.flat}>
              <Animated.View style={top ? [square, { transform: fold.page }] : s.flat}>
                <View
                  style={top ? [inside, { minHeight: H, backgroundColor: C.bg }] : undefined}
                  onLayout={(e) => setLeaf(e.nativeEvent.layout.height)}
                  renderToHardwareTextureAndroid={top}
                >
                  {render(offset)}
                </View>
              </Animated.View>
              {top && (
                <Animated.View style={[square, { transform: fold.flap }]}>
                  <Animated.View style={[inside, { height: H, opacity: fold.lift }]}>
                    <View style={[s.edge, { left: width }]} />
                    <View style={s.rimTop} />
                    <View style={s.rimBottom} />
                  </Animated.View>
                  <View style={[inside, s.back, { height: H }]}>
                    <Animated.View style={[square, { left: -half, top: -half, transform: fold.there }]}>
                      <View style={[s.curl, { left: half - 3 }]} />
                    </Animated.View>
                  </View>
                </Animated.View>
              )}
            </Animated.View>
          </View>
        );
      })}
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  // 웹에서는 글자 선택이나 브라우저의 뒤로 가기 동작이 끼어들어 넘기기가 끊긴다
  book: Platform.OS === 'web' ? ({ userSelect: 'none', touchAction: 'pan-y' } as ViewStyle) : {},
  lifted: { zIndex: 3 }, // 들린 모서리가 아래 시트 위로 지나가게
  top: { position: 'absolute', left: 0, right: 0, top: 0 },
  flat: { overflow: 'visible' }, // 안드로이드는 빠진 값을 되돌리지 않을 때가 있어 펼친 상태도 분명히 적는다
  under: { position: 'absolute', left: 0, top: 0, overflow: 'hidden' },
  clip: { overflow: 'hidden' },
  // 접혀 넘어온 종이의 뒷면과 그 그림자
  back: { overflow: 'hidden', backgroundColor: C.paper },
  // 흐림 그림자(boxShadow)는 기울어진 채 움직이면 안드로이드에서 느려서 그라데이션으로 대신한다
  edge: { position: 'absolute', top: 0, bottom: 0, width: 26, ...gradient(`linear-gradient(to right, ${shade(0.2)}, ${shade(0.07)} 40%, ${shade(0)})`) },
  rimTop: { position: 'absolute', left: 0, right: 0, top: -14, height: 14, ...gradient(`linear-gradient(to top, ${shade(0.13)}, ${shade(0)})`) },
  rimBottom: { position: 'absolute', left: 0, right: 0, bottom: -14, height: 14, ...gradient(`linear-gradient(to bottom, ${shade(0.16)}, ${shade(0)})`) },
  // 접히는 선을 따라 둥글게 말린 명암
  curl: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 110,
    ...gradient(`linear-gradient(to right, ${shade(0.26)}, ${shade(0.07)} 9%, ${C.shine} 26%, ${shade(0.09)} 62%, ${shade(0)})`),
  },
  // 들린 종이가 아래 장에 드리우는 그림자
  cast: { position: 'absolute', top: 0, bottom: 0, width: 50, ...gradient(`linear-gradient(to right, ${shade(0.3)}, ${shade(0.1)} 35%, ${shade(0)})`) },
}));
