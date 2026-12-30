// 로고를 누르면 화면 가득 터지는 폭죽 — 잠깐 밤하늘처럼 어두워졌다가 돌아온다
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, View, useWindowDimensions } from 'react-native';

const COLORS = [
  ['#ffd166', '#fff3c4'],
  ['#ff6b6b', '#ffd0c2'],
  ['#4dd9ff', '#d8f6ff'],
  ['#c58bff', '#f1dcff'],
  ['#5df2a0', '#dcffe9'],
  ['#ff8ad1', '#ffe0f2'],
  ['#ffab4d', '#fff0d6'],
];
const RISE = 520;
const BLOOM = 1700;
const rand = (a: number, b: number) => a + Math.random() * (b - a);

// 처음에 빠르게 퍼지고, 점점 느려지면서 아래로 떨어진다
const T = [0, 0.06, 0.14, 0.26, 0.42, 0.62, 0.82, 1];
const spread = (t: number) => 1 - Math.exp(-5.5 * t);

interface Shot {
  x: number;
  y: number;
  delay: number;
  size: number;
  color: string[];
}

export function Fireworks({ onDone }: { onDone: () => void }) {
  const { width, height } = useWindowDimensions();
  const [shots] = useState<Shot[]>(() => {
    const xs = [0.5, 0.22, 0.78, 0.36, 0.66, 0.18, 0.84, 0.5];
    return xs.map((x, i) => ({
      x: (x + rand(-0.05, 0.05)) * width,
      y: (i === 0 ? 0.3 : i === 7 ? 0.36 : rand(0.17, 0.52)) * height,
      delay: [0, 420, 640, 1050, 1250, 1600, 1720, 2150][i],
      size: Math.min(width, 520) * (i === 7 ? 0.52 : i === 0 ? 0.42 : rand(0.27, 0.37)),
      color: COLORS[(i * 3 + Math.floor(rand(0, 7))) % COLORS.length],
    }));
  });
  const night = useRef(new Animated.Value(0)).current;
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    const fade = (toValue: number, duration: number) => Animated.timing(night, { toValue, duration, useNativeDriver: true });
    const show = Animated.sequence([fade(1, 260), Animated.delay(3400), fade(0, 700)]);
    show.start(({ finished }) => finished && done.current());
    return () => show.stop();
  }, [night]);
  return (
    <View style={s.sky} aria-hidden testID="fireworks">
      <Animated.View style={[s.night, { opacity: night }]} />
      {shots.map((shot, i) => (
        <Burst key={i} shot={shot} floor={height} last={i === shots.length - 1} />
      ))}
    </View>
  );
}

function Burst({ shot, floor, last }: { shot: Shot; floor: number; last: boolean }) {
  const rise = useRef(new Animated.Value(0)).current;
  const bloom = useRef(new Animated.Value(0)).current;
  const [sparks] = useState(() => {
    const ring = (n: number, color: string, near: number, wide: number, long: number) =>
      Array.from({ length: n }, (_, i) => {
        const angle = ((i + rand(-0.2, 0.2)) / n) * Math.PI * 2;
        const far = shot.size * rand(near, wide);
        return {
          color,
          long,
          angle: `${angle}rad`,
          x: bloom.interpolate({ inputRange: T, outputRange: T.map((t) => Math.cos(angle) * far * spread(t)) }),
          y: bloom.interpolate({ inputRange: T, outputRange: T.map((t) => Math.sin(angle) * far * spread(t) + shot.size * 0.42 * t * t) }),
        };
      });
    return [...ring(last ? 26 : 20, shot.color[0], 0.94, 1.05, 12), ...ring(last ? 16 : 12, shot.color[1], 0.3, 0.75, 8)];
  });
  useEffect(() => {
    const show = Animated.sequence([
      Animated.delay(shot.delay),
      Animated.timing(rise, { toValue: 1, duration: RISE, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      Animated.timing(bloom, { toValue: 1, duration: BLOOM, easing: Easing.linear, useNativeDriver: true }),
    ]);
    show.start();
    return () => show.stop();
  }, [rise, bloom, shot.delay]);

  // 꺼지기 전에 두어 번 반짝인다
  const glow = bloom.interpolate({ inputRange: [0, 0.01, 0.5, 0.62, 0.7, 0.8, 0.88, 1], outputRange: [0, 1, 1, 0.55, 0.95, 0.35, 0.6, 0] });
  const thin = bloom.interpolate({ inputRange: [0, 0.1, 0.55, 1], outputRange: [0.4, 2.4, 0.7, 0.28] });
  return (
    <View style={[s.at, { left: shot.x, top: shot.y }]}>
      <Animated.View
        style={[
          s.trail,
          {
            backgroundColor: shot.color[1],
            opacity: rise.interpolate({ inputRange: [0, 0.05, 0.75, 1], outputRange: [0, 0.9, 0.7, 0] }),
            transform: [{ translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [floor - shot.y, 0] }) }, { scaleY: rise.interpolate({ inputRange: [0, 1], outputRange: [1, 0.25] }) }],
          },
        ]}
      />
      <Animated.View
        style={[
          s.flash,
          {
            backgroundColor: shot.color[1],
            boxShadow: `0 0 34px 20px ${shot.color[0]}`,
            opacity: bloom.interpolate({ inputRange: [0, 0.01, 0.11, 1], outputRange: [0, 1, 0, 0] }),
            transform: [{ scale: bloom.interpolate({ inputRange: [0, 0.11, 1], outputRange: [0.3, 1.5, 1.5] }) }],
          },
        ]}
      />
      {sparks.map((p, i) => (
        <Animated.View key={i} style={[s.spark, { width: p.long, marginLeft: -p.long / 2, backgroundColor: p.color, opacity: glow, transform: [{ translateX: p.x }, { translateY: p.y }, { rotate: p.angle }, { scaleX: thin }] }]} />
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  sky: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, zIndex: 20, overflow: 'hidden', pointerEvents: 'none' },
  night: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: 'rgba(7,8,24,0.9)' },
  at: { position: 'absolute', width: 0, height: 0 },
  trail: { position: 'absolute', left: -1.5, top: 0, width: 3, height: 54, borderRadius: 2 },
  flash: { position: 'absolute', left: -10, top: -10, width: 20, height: 20, borderRadius: 10 },
  spark: { position: 'absolute', left: 0, top: -1.5, height: 3, borderRadius: 2 },
});
