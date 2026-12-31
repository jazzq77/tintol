// 화면 맨 위 빈 공간을 돌아다니는 곤충 — 시간대마다 종류가 바뀌고, 누르면 오늘 약속을 알려준다
import React, { useEffect, useRef, useState } from 'react';
import { Animated, AppState, Easing, Pressable, StyleSheet, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { CRITTER_NAMES, Critter as Kind } from '@/lib/critters';
import { C, themed } from '@/lib/tokens';
import { useReduceMotion } from '@/lib/use-reduce-motion';
import { Text } from './text';

type Gait = 'fly' | 'crawl' | 'hop' | 'perch';
const LOOKS: Record<Kind, { gait: Gait; size: number; speed: number; emoji?: string }> = {
  owl: { gait: 'perch', size: 30, speed: 70 },
  caterpillar: { gait: 'crawl', size: 23, speed: 11, emoji: '🐛' },
  ant: { gait: 'crawl', size: 19, speed: 32, emoji: '🐜' },
  bee: { gait: 'fly', size: 22, speed: 60, emoji: '🐝' },
  butterfly: { gait: 'fly', size: 25, speed: 40, emoji: '🦋' },
  ladybug: { gait: 'crawl', size: 20, speed: 20, emoji: '🐞' },
  cricket: { gait: 'hop', size: 23, speed: 80, emoji: '🦗' },
  firefly: { gait: 'fly', size: 22, speed: 24 },
};

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const SINE = Easing.inOut(Easing.sin);

// 앱이 앞에 있고 이 화면이 보일 때만 움직인다 (배터리)
function useAwake(): boolean {
  const [focused, setFocused] = useState(true);
  const [active, setActive] = useState(true);
  useFocusEffect(
    React.useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, [])
  );
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => setActive(state === 'active'));
    return () => sub.remove();
  }, []);
  return focused && active;
}

interface Props {
  kind: Kind;
  alert: boolean; // 곧 시작하는 약속이 있으면 느낌표를 달고 다닌다
  talking: boolean; // 말풍선이 열려 있는 동안 가운데에 머문다
  onPress: () => void;
}

// 움직이는 작은 곤충을 정확히 누르기 어려우므로 돌아다니는 공간 전체가 눌린다
export function Critter({ kind, alert, talking, onPress }: Props) {
  const [box, setBox] = useState({ w: 0, h: 0 });
  return (
    <Pressable
      style={s.space}
      onLayout={(e) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${CRITTER_NAMES[kind]}, 오늘 약속 듣기`}
    >
      {box.w > 40 && <Wanderer key={`${kind}:${box.w}`} kind={kind} alert={alert} talking={talking} w={box.w} h={box.h} />}
    </Pressable>
  );
}

function Wanderer({ kind, alert, talking, w, h }: Omit<Props, 'onPress'> & { w: number; h: number }) {
  const { gait, size, speed, emoji } = LOOKS[kind];
  const still = useReduceMotion();
  const awake = useAwake() && !still;
  const maxX = w - size;
  const ground = h - size - 5;
  const spot = useRef({ x: rand(0.2, 0.8) * maxX, y: gait === 'fly' ? rand(4, ground) : ground, dir: 1 }).current;
  const x = useRef(new Animated.Value(spot.x)).current;
  const y = useRef(new Animated.Value(spot.y)).current;
  const face = useRef(new Animated.Value(-1)).current; // 이모지는 왼쪽을 보고 있다
  const beat = useRef(new Animated.Value(0)).current;

  // 날갯짓·꼬물거림
  useEffect(() => {
    if (!awake) return;
    const duration = kind === 'butterfly' ? 420 : kind === 'bee' ? 260 : kind === 'caterpillar' ? 900 : kind === 'firefly' ? 2600 : 480;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(beat, { toValue: 1, duration: duration / 2, easing: SINE, useNativeDriver: true }),
        Animated.timing(beat, { toValue: 0, duration: duration / 2, easing: SINE, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [awake, beat, kind]);

  // 돌아다니기
  useEffect(() => {
    if (!awake) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const move = (toX: number, toY: number, duration: number, then: () => void, arc = 0) => {
      const dir = toX >= spot.x ? 1 : -1;
      if (dir !== spot.dir) spot.dir = dir;
      face.setValue(-dir);
      const top = Math.max(2, Math.min(spot.y, toY) - arc);
      Object.assign(spot, { x: toX, y: toY });
      const vertical = arc
        ? Animated.sequence([
            Animated.timing(y, { toValue: top, duration: duration / 2, easing: Easing.out(Easing.quad), useNativeDriver: true }),
            Animated.timing(y, { toValue: toY, duration: duration / 2, easing: Easing.in(Easing.quad), useNativeDriver: true }),
          ])
        : Animated.timing(y, { toValue: toY, duration, easing: Easing.inOut(Easing.quad), useNativeDriver: true });
      Animated.parallel([Animated.timing(x, { toValue: toX, duration, easing: gait === 'fly' ? SINE : Easing.linear, useNativeDriver: true }), vertical]).start(({ finished }) => {
        if (finished && alive) then();
      });
    };
    const rest = (ms: number) => {
      timer = setTimeout(roam, ms);
    };
    // 너무 짧게 서성이지 않게 지금 자리에서 떨어진 곳을 고른다
    const elsewhere = () => {
      for (let i = 0; i < 8; i++) {
        const to = rand(0, maxX);
        if (Math.abs(to - spot.x) > maxX * 0.3) return to;
      }
      return spot.x > maxX / 2 ? 0 : maxX;
    };
    function roam() {
      if (!alive) return;
      if (gait === 'fly') {
        const to = elsewhere();
        move(to, rand(3, ground), (Math.abs(to - spot.x) / speed) * 1000 + 300, roam);
      } else if (gait === 'crawl') {
        const to = elsewhere();
        move(to, ground, (Math.abs(to - spot.x) / speed) * 1000, () => rest(rand(500, 1900)));
      } else if (gait === 'hop') {
        let dir = Math.random() < 0.8 ? spot.dir : -spot.dir;
        const far = rand(18, 34);
        if (spot.x + dir * far < 0 || spot.x + dir * far > maxX) dir = -dir;
        move(Math.min(maxX, Math.max(0, spot.x + dir * far)), ground, 360, () => rest(rand(350, 1900)), 16);
      } else {
        move(elsewhere(), ground, 1300, () => rest(rand(5000, 10000)), 14);
      }
    }
    if (talking) move(maxX / 2, ground, 320, () => {}, gait === 'hop' ? 16 : 0);
    else rest(gait === 'fly' ? 0 : rand(300, 900));
    return () => {
      alive = false;
      clearTimeout(timer);
      x.stopAnimation();
      y.stopAnimation();
    };
  }, [awake, talking, gait, ground, maxX, speed, face, spot, x, y]);

  const range = (a: number | string, b: number | string) => beat.interpolate({ inputRange: [0, 1], outputRange: [a, b] as number[] });
  const flying = gait === 'fly';
  return (
    <Animated.View style={[s.critter, { width: size, height: size, transform: [{ translateX: x }, { translateY: y }] }]}>
      <Animated.View
        style={[
          s.fill,
          {
            transform: [
              { translateY: range(flying ? -2 : 0, flying ? 2 : 0) },
              { rotate: range(...((kind === 'owl' ? ['0deg', '0deg'] : flying ? ['-7deg', '7deg'] : ['-3deg', '3deg']) as [string, string])) },
              { scaleX: face },
              { scaleX: kind === 'butterfly' ? range(0.6, 1) : kind === 'caterpillar' ? range(0.9, 1.1) : 1 },
            ],
          },
        ]}
      >
        {kind === 'owl' ? <Owl awake={awake} /> : kind === 'firefly' ? <Firefly glow={beat} still={!awake} /> : <Text style={[s.emoji, { fontSize: size * 0.86, lineHeight: size * 1.1, width: size * 1.4 }]}>{emoji}</Text>}
      </Animated.View>
      {alert && (
        <View style={s.badge}>
          <Text style={s.badgeTxt}>!</Text>
        </View>
      )}
    </Animated.View>
  );
}

/* 곤충이 건네는 짧은 한마디 */
export function CritterSay({ text, center, top }: { text: string; center: number; top: number }) {
  const show = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    show.setValue(0);
    Animated.timing(show, { toValue: 1, duration: 260, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
  }, [show, text]);
  return (
    <Animated.View
      style={[s.sayRow, { left: center - 120, top, opacity: show, transform: [{ scale: show.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1] }) }] }]}
      accessibilityLiveRegion="polite"
    >
      <View style={s.say}>
        <Text style={s.sayTxt} numberOfLines={1}>
          {text}
        </Text>
      </View>
      <View style={s.sayTail} />
    </Animated.View>
  );
}

/* 눈을 깜빡이는 부엉이 — 이모지는 눈을 움직일 수 없어 그림으로 그린다 */
function Owl({ awake }: { awake: boolean }) {
  const lid = useRef(new Animated.Value(-9)).current;
  useEffect(() => {
    if (!awake) return;
    const to = (toValue: number, duration: number) => Animated.timing(lid, { toValue, duration, useNativeDriver: true });
    const blink = (hold: number) => [to(0, 90), Animated.delay(hold), to(-9, 120)];
    const loop = Animated.loop(Animated.sequence([Animated.delay(1700), ...blink(60), Animated.delay(2300), ...blink(40), Animated.delay(130), ...blink(60), Animated.delay(1500), ...blink(420)]));
    loop.start();
    return () => {
      loop.stop();
      lid.setValue(-9);
    };
  }, [awake, lid]);
  const eye = (side: 'left' | 'right') => (
    <View style={[o.eye, { [side]: 5 }]}>
      <View style={o.pupil}>
        <View style={o.glint} />
      </View>
      <Animated.View style={[o.lid, { transform: [{ translateY: lid }] }]} />
    </View>
  );
  return (
    <View style={s.fill}>
      <View style={[o.ear, { left: 4, transform: [{ rotate: '20deg' }] }]} />
      <View style={[o.ear, { right: 4, transform: [{ rotate: '70deg' }] }]} />
      <View style={o.body} />
      <View style={o.belly} />
      <View style={[o.wing, { left: 2 }]} />
      <View style={[o.wing, { right: 2 }]} />
      <View style={[o.foot, { left: 10 }]} />
      <View style={[o.foot, { right: 10 }]} />
      {eye('left')}
      {eye('right')}
      <View style={o.beak} />
    </View>
  );
}

/* 꽁무니가 은은하게 빛나는 반딧불이 (이모지가 없다) */
function Firefly({ glow, still }: { glow: Animated.Value; still: boolean }) {
  const light = still ? 1 : glow.interpolate({ inputRange: [0, 0.35, 1], outputRange: [0.12, 0.45, 1] });
  return (
    <View style={s.fill}>
      <Animated.View style={[f.halo, { opacity: light }]} />
      <View style={[f.wing, { left: 8, transform: [{ rotate: '35deg' }] }]} />
      <View style={[f.wing, { left: 11, transform: [{ rotate: '62deg' }] }]} />
      <View style={f.body} />
      <View style={f.head} />
      <View style={f.tail} />
      <Animated.View style={[f.tail, f.lit, { opacity: light }]} />
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  space: { flex: 1, alignSelf: 'stretch', marginTop: -10, marginBottom: -6, marginHorizontal: 10, overflow: 'visible' },
  critter: { position: 'absolute', left: 0, top: 0, pointerEvents: 'none' },
  fill: { flex: 1 },
  emoji: { // 안드로이드는 투명한 그림자를 글자색(검정)으로 그리므로 빛이 필요한 스킨에서만 넣는다
    ...(C.dark && { textShadowColor: C.glow, textShadowRadius: 7 }), textAlign: 'center', marginLeft: '-20%' },
  badge: { position: 'absolute', top: -4, right: -5, width: 12, height: 12, borderRadius: 6, backgroundColor: C.accent, alignItems: 'center', justifyContent: 'center' },
  sayRow: { position: 'absolute', width: 240, marginTop: 4, alignItems: 'center', pointerEvents: 'none' },
  say: { backgroundColor: C.card, borderRadius: 14, paddingVertical: 8, paddingHorizontal: 14, boxShadow: '0 6px 18px rgba(0,0,0,0.16)' },
  sayTail: { position: 'absolute', top: -4, left: 115, width: 10, height: 10, borderRadius: 2, backgroundColor: C.card, transform: [{ rotate: '45deg' }] },
  sayTxt: { fontSize: 14, fontWeight: '600', color: C.ink },
  badgeTxt: { fontSize: 9, lineHeight: 11, fontWeight: '800', color: C.onAccent },
}));

const BROWN = '#8a5a3c';
const o = themed(() => StyleSheet.create({
  ear: { position: 'absolute', top: 1, width: 8, height: 8, borderRadius: 1.5, backgroundColor: BROWN },
  body: { position: 'absolute', left: 3, right: 3, top: 3, bottom: 2, borderRadius: 12, backgroundColor: BROWN },
  belly: { position: 'absolute', left: 9, right: 9, top: 14, bottom: 3, borderRadius: 6, backgroundColor: '#eed3ae' },
  wing: { position: 'absolute', top: 13, width: 6, height: 12, borderRadius: 4, backgroundColor: '#6d432b' },
  foot: { position: 'absolute', bottom: 0, width: 4, height: 3, borderRadius: 1.5, backgroundColor: '#e8a33d' },
  eye: { position: 'absolute', top: 6, width: 10, height: 10, borderRadius: 5, backgroundColor: '#fff6df', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  pupil: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#1d1c1a' },
  glint: { position: 'absolute', top: 1, left: 1, width: 2, height: 2, borderRadius: 1, backgroundColor: '#ffffff' },
  lid: { position: 'absolute', left: 0, right: 0, top: 0, height: 10, backgroundColor: '#a87350' },
  beak: { position: 'absolute', left: 13, top: 13, width: 4, height: 5, borderRadius: 2, backgroundColor: '#e8a33d' },
}));

// 왼쪽을 보는 옆모습 (22×22)
const f = themed(() => StyleSheet.create({
  halo: { position: 'absolute', left: 13, top: 9, width: 7, height: 7, borderRadius: 3.5, backgroundColor: '#ffd83d', boxShadow: '0 0 10px 6px rgba(255,214,51,0.75)' },
  wing: { position: 'absolute', top: 2, width: 5, height: 11, borderRadius: 3, backgroundColor: 'rgba(150,170,190,0.55)' },
  body: { position: 'absolute', left: 5, top: 10, width: 10, height: 6, borderRadius: 3, backgroundColor: '#4a3b32' },
  head: { position: 'absolute', left: 2, top: 10, width: 5, height: 5, borderRadius: 2.5, backgroundColor: '#c65a3f' },
  tail: { position: 'absolute', left: 12, top: 10, width: 7, height: 6, borderRadius: 3, backgroundColor: '#a89a4a' },
  lit: { backgroundColor: '#ffe45c' },
}));
