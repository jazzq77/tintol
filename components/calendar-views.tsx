// 월·주·일 보기 — 치수와 색은 디자인 원본 TinTol.html을 그대로 따른다
import React, { useMemo } from 'react';
import { DimensionValue, Pressable, StyleSheet, View } from 'react-native';
import { eventColor } from '@/lib/calendars';
import { WEEKDAYS, dayLabel, pad2, shiftISO, toDate, weekOf } from '@/lib/date';
import { DayEvent, eventsOn } from '@/lib/day-events';
import { lunarFull, lunarTag } from '@/lib/lunar';
import { useStore } from '@/lib/store';
import { Block, duration, firstHour, isStrip, layoutBars, layoutBlocks, toMin } from '@/lib/time-blocks';
import { C, EVENT_COLORS, EVENT_SOFT, WEEKEND_COLOR } from '@/lib/tokens';
import { Event } from '@/lib/types';
import { Text, keepWords } from './text';

export interface ViewProps {
  events: Event[];
  today: string;
  nowMin: number; // 지금 시각(0시부터 센 분)
  selected: string;
  onSelect: (iso: string) => void;
  onOpen: (d: DayEvent) => void;
}

const pct = (n: number) => `${n}%` as DimensionValue;

function useColorIndex() {
  const cals = useStore().sharedCalendars;
  return (e: Event) => eventColor(e, cals);
}

/* ---------- 월 ---------- */
export function MonthView({ events, today, selected, onSelect, year, month }: ViewProps & { year: number; month: number }) {
  const color = useColorIndex();
  const cells = useMemo(() => {
    const first = `${year}-${pad2(month)}-01`;
    const lead = toDate(first).getDay();
    const days = new Date(year, month, 0).getDate();
    return Array.from({ length: Math.ceil((lead + days) / 7) * 7 }, (_, i) => {
      const iso = shiftISO(first, i - lead);
      return { iso, out: i < lead || i >= lead + days, list: eventsOn(events, iso) };
    });
  }, [events, year, month]);
  return (
    <View style={s.grid}>
      <View style={s.row}>
        {WEEKDAYS.map((w, i) => (
          <Text key={w} style={[s.dow, WEEKEND_COLOR[i]]}>
            {w}
          </Text>
        ))}
      </View>
      <View style={{ rowGap: 2 }}>
        {Array.from({ length: cells.length / 7 }, (_, r) => (
          <View key={r} style={s.row}>
            {cells.slice(r * 7, r * 7 + 7).map(({ iso, out, list }, i) => {
              const isToday = iso === today;
              const sel = iso === selected;
              return (
                <Pressable
                  key={iso}
                  style={({ pressed }) => [s.day, out && { opacity: 0.5 }, (pressed || (sel && !isToday)) && { backgroundColor: sel ? C.accentSoft : C.soft }]}
                  onPress={() => onSelect(iso)}
                  accessibilityLabel={`${dayLabel(iso)} 약속 ${list.length}개`}
                >
                  <View key={isToday ? 'today' : 'day'} style={[s.num, isToday && s.numToday]}>
                    <Text style={[s.dayTxt, out && { color: C.faint }, WEEKEND_COLOR[i], isToday && s.numTodayTxt]}>{Number(iso.slice(8))}</Text>
                  </View>
                  <Text mono style={s.lunar}>
                    {lunarTag(iso)}
                  </Text>
                  <View style={s.dots}>
                    {list.slice(0, 3).map((d) => (
                      <View key={d.key} style={[s.dot, { backgroundColor: EVENT_COLORS[color(d.event)] }]} />
                    ))}
                  </View>
                  {isToday && sel && <View style={[s.ring, { borderRadius: 14 }]} />}
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>
    </View>
  );
}

/* ---------- 요일 줄 (주·일 공용) ---------- */
function WeekStrip({ week, today, selected, onSelect, gutter }: { week: string[]; today: string; selected: string; onSelect: (iso: string) => void; gutter: boolean }) {
  return (
    <View style={gutter ? s.stripWeek : s.stripDay}>
      {week.map((iso, i) => {
        const isToday = iso === today;
        const sel = iso === selected;
        return (
          <Pressable
            key={iso}
            style={({ pressed }) => [s.sd, (pressed || (sel && !isToday)) && { backgroundColor: sel ? C.accentSoft : C.soft }]}
            onPress={() => onSelect(iso)}
            accessibilityLabel={dayLabel(iso)}
          >
            <Text style={[s.sdWd, WEEKEND_COLOR[i]]}>{WEEKDAYS[i]}</Text>
            <View key={isToday ? 'today' : 'day'} style={[s.num, { marginTop: 3 }, isToday && s.numToday]}>
              <Text style={[s.sdNum, WEEKEND_COLOR[i], isToday && { color: C.bg }]}>{Number(iso.slice(8))}</Text>
            </View>
            <Text mono style={[s.lunar, { marginTop: 2 }]}>
              {lunarTag(iso)}
            </Text>
            {isToday && sel && <View style={[s.ring, { borderRadius: 12 }]} />}
          </Pressable>
        );
      })}
    </View>
  );
}

/* ---------- 시간표 바탕 ---------- */
const H1 = 24;

function Hours({ h0, ph, width }: { h0: number; ph: number; width: number }) {
  return (
    <>
      {Array.from({ length: H1 - h0 }, (_, i) => (
        <React.Fragment key={i}>
          <View style={[s.hr, { top: i * ph }]} />
          {i > 0 && (
            <Text mono style={[s.hl, { top: i * ph - 6, width }]}>
              {pad2(h0 + i)}
            </Text>
          )}
        </React.Fragment>
      ))}
    </>
  );
}

function NowLine({ nowMin, h0, ph }: { nowMin: number; h0: number; ph: number }) {
  if (nowMin < h0 * 60) return null;
  return (
    <View style={[s.now, { top: ((nowMin - h0 * 60) / 60) * ph }]} pointerEvents="none">
      <View style={s.nowDot} />
    </View>
  );
}

/* ---------- 주 ---------- */
export function WeekView({ events, today, nowMin, selected, onSelect, onOpen }: ViewProps) {
  const color = useColorIndex();
  const ph = 26;
  const week = useMemo(() => weekOf(selected), [selected]);
  const cols = useMemo(() => week.map((iso) => layoutBlocks(eventsOn(events, iso))), [events, week]);
  const bars = useMemo(() => layoutBars(events, week), [events, week]);
  const h0 = firstHour(cols.flat());
  const lanes = bars.reduce((n, b) => Math.max(n, b.lane + 1), 0);
  return (
    <View>
      <WeekStrip week={week} today={today} selected={selected} onSelect={onSelect} gutter />
      {lanes > 0 && (
        <View style={[s.adrow, { height: lanes * 18 - 2 }]}>
          <Text mono style={s.adlbl}>
            종일
          </Text>
          <View style={{ flex: 1 }}>
            {bars.map((b) => {
              const c = color(b.item.event);
              return (
                <Pressable
                  key={b.item.key}
                  style={[s.adbar, { left: pct((b.from / 7) * 100), width: pct(((b.to - b.from + 1) / 7) * 100), top: b.lane * 18 }]}
                  onPress={() => onOpen(b.item)}
                >
                  <View style={[s.adbarIn, { backgroundColor: EVENT_SOFT[c], borderLeftColor: EVENT_COLORS[c] }]}>
                    <Text style={s.adbarTxt} numberOfLines={1}>
                      {b.item.event.title}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        </View>
      )}
      <View style={[s.tg, { height: (H1 - h0) * ph }]}>
        <Hours h0={h0} ph={ph} width={30} />
        <View style={[s.cols, { left: 34 }]}>
          {cols.map((blocks, i) => (
            <Pressable key={week[i]} style={[s.col, week[i] === selected && { backgroundColor: C.selCol }]} onPress={() => onSelect(week[i])}>
              {blocks.map((b) => (
                <WeekBlock key={b.item.key} b={b} h0={h0} ph={ph} c={color(b.item.event)} onPress={() => onOpen(b.item)} />
              ))}
              {week[i] === today && <NowLine nowMin={nowMin} h0={h0} ph={ph} />}
            </Pressable>
          ))}
        </View>
      </View>
    </View>
  );
}

function WeekBlock({ b, h0, ph, c, onPress }: { b: Block; h0: number; ph: number; c: number; onPress: () => void }) {
  const e = b.item.event;
  const narrow = b.cols > 1;
  return (
    <Pressable
      style={{
        position: 'absolute',
        top: ((toMin(e.start) - h0 * 60) / 60) * ph + 1,
        height: Math.max(ph * 0.8, (duration(e) / 60) * ph - 2),
        left: pct((b.col / b.cols) * 100),
        width: pct(100 / b.cols),
        paddingRight: 2,
      }}
      onPress={onPress}
      accessibilityLabel={`${e.title} 수정`}
    >
      <View style={[s.blk, narrow && s.blkNarrow, { backgroundColor: EVENT_SOFT[c], borderLeftColor: EVENT_COLORS[c] }]}>
        <Text style={narrow ? s.blkTxtNarrow : s.blkTxt} numberOfLines={narrow ? 4 : 2}>
          {narrow ? e.title : keepWords(e.title)}
        </Text>
      </View>
    </Pressable>
  );
}

/* ---------- 일 ---------- */
export function DayView({ events, today, nowMin, selected, onSelect, onOpen }: ViewProps) {
  const color = useColorIndex();
  const ph = 56;
  const week = useMemo(() => weekOf(selected), [selected]);
  const list = useMemo(() => eventsOn(events, selected), [events, selected]);
  const blocks = useMemo(() => layoutBlocks(list), [list]);
  const strip = list.filter((d) => isStrip(d.event));
  const h0 = firstHour(blocks);
  return (
    <View>
      <WeekStrip week={week} today={today} selected={selected} onSelect={onSelect} gutter={false} />
      <View style={s.dayHead}>
        <Text style={s.dayHeadBig}>{dayLabel(selected)}</Text>
        <Text style={s.dayHeadLun}>{lunarFull(selected)}</Text>
        <Text style={s.dayHeadCnt}>약속 {list.length}개</Text>
      </View>
      {strip.length > 0 && (
        <View style={[s.adrow, { marginBottom: 2 }]}>
          <Text mono style={[s.adlbl, { width: 40 }]}>
            종일
          </Text>
          <View style={{ flex: 1, gap: 4 }}>
            {strip.map((d) => {
              const c = color(d.event);
              return (
                <Pressable key={d.key} style={[s.adbig, { backgroundColor: EVENT_SOFT[c], borderLeftColor: EVENT_COLORS[c] }]} onPress={() => onOpen(d)}>
                  <Text style={s.adbigTxt} numberOfLines={2}>
                    {d.event.title}
                    {!d.event.allDay && (
                      <Text mono style={s.adbigTime}>
                        {' '}
                        {d.event.start}–{d.event.end}
                      </Text>
                    )}
                    {!!d.event.location && <Text style={s.adbigPlace}> · {d.event.location}</Text>}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      )}
      <View style={[s.tg, { height: (H1 - h0) * ph }]}>
        <Hours h0={h0} ph={ph} width={34} />
        <View style={[s.cols, { left: 40 }]}>
          <View style={s.col}>
            {blocks.map((b) => {
              const e = b.item.event;
              const c = color(e);
              return (
                <Pressable
                  key={b.item.key}
                  style={{
                    position: 'absolute',
                    top: ((toMin(e.start) - h0 * 60) / 60) * ph + 2,
                    minHeight: Math.max(ph - 4, (duration(e) / 60) * ph - 4),
                    left: pct((b.col / b.cols) * 100),
                    width: pct(100 / b.cols),
                    paddingHorizontal: 6,
                  }}
                  onPress={() => onOpen(b.item)}
                  accessibilityLabel={`${e.title} 수정`}
                >
                  <View style={[s.big, { backgroundColor: EVENT_SOFT[c], borderLeftColor: EVENT_COLORS[c] }]}>
                    <Text style={s.bigTitle} numberOfLines={2}>
                      {e.title}
                      {e.repeat !== '없음' && <Text style={{ fontSize: 13, fontWeight: '600', color: 'rgba(29,28,26,0.5)' }}> ↻</Text>}
                    </Text>
                    <Text style={s.bigMeta} numberOfLines={1}>
                      <Text mono style={s.bigMeta}>
                        {e.start}
                        {e.end !== e.start ? `–${e.end}` : ''}
                      </Text>
                      {e.location ? ` · ${e.location}` : ''}
                    </Text>
                    {!!e.memo && (
                      <Text style={s.bigMemo} numberOfLines={2}>
                        {e.memo}
                      </Text>
                    )}
                  </View>
                </Pressable>
              );
            })}
            {selected === today && <NowLine nowMin={nowMin} h0={h0} ph={ph} />}
          </View>
        </View>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row' },
  grid: { paddingHorizontal: 14 },
  dow: { flex: 1, textAlign: 'center', fontSize: 11, lineHeight: 13, fontWeight: '600', color: C.faint, paddingBottom: 8 },
  day: { flex: 1, height: 56, alignItems: 'center', paddingTop: 4, borderRadius: 14 },
  num: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  numToday: { backgroundColor: C.ink },
  numTodayTxt: { color: C.bg, fontWeight: '700' },
  dayTxt: { fontSize: 15, fontWeight: '500', color: C.ink },
  lunar: { fontSize: 8.5, lineHeight: 10, height: 10, letterSpacing: -0.17, fontWeight: '500', color: C.faint },
  dots: { flexDirection: 'row', gap: 3, marginTop: 3, height: 5 },
  dot: { width: 5, height: 5, borderRadius: 2.5 },
  ring: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderWidth: 1.5, borderColor: C.accent, pointerEvents: 'none' },
  stripWeek: { flexDirection: 'row', paddingLeft: 42, paddingRight: 12 },
  stripDay: { flexDirection: 'row', paddingHorizontal: 14 },
  sd: { flex: 1, alignItems: 'center', paddingTop: 4, paddingBottom: 6, borderRadius: 12 },
  sdWd: { fontSize: 11, lineHeight: 13, fontWeight: '600', color: C.faint },
  sdNum: { fontSize: 15, fontWeight: '600', color: C.ink },
  adrow: { flexDirection: 'row', marginTop: 8, marginBottom: 2, marginLeft: 8, marginRight: 12 },
  adlbl: { width: 34, fontSize: 8.5, lineHeight: 12, color: C.faint, textAlign: 'right', paddingRight: 4, paddingTop: 4 },
  adbar: { position: 'absolute', height: 16, paddingRight: 1 },
  adbarIn: { flex: 1, borderRadius: 4, borderLeftWidth: 2, paddingHorizontal: 5, justifyContent: 'center' },
  adbarTxt: { fontSize: 9.5, lineHeight: 12, fontWeight: '600', color: C.ink },
  adbig: { minHeight: 28, borderRadius: 7, borderLeftWidth: 3, paddingVertical: 6, paddingHorizontal: 9 },
  adbigTxt: { fontSize: 12, lineHeight: 16, fontWeight: '600', color: C.ink },
  adbigTime: { fontSize: 10, color: 'rgba(29,28,26,0.6)' },
  adbigPlace: { fontSize: 12, color: 'rgba(29,28,26,0.65)' },
  tg: { marginTop: 8, marginLeft: 8, marginRight: 12, borderTopWidth: 1, borderTopColor: C.line },
  hr: { position: 'absolute', left: 0, right: 0, height: 1, marginTop: 0, backgroundColor: C.line },
  hl: { position: 'absolute', left: 0, textAlign: 'right', fontSize: 9.5, lineHeight: 12, color: C.faint, backgroundColor: C.bg, paddingRight: 3 },
  cols: { position: 'absolute', right: 0, top: 0, bottom: 0, flexDirection: 'row' },
  col: { flex: 1, borderLeftWidth: 1, borderLeftColor: C.line },
  now: { position: 'absolute', left: 0, right: 0, height: 1.5, backgroundColor: C.accent, zIndex: 3 },
  nowDot: { position: 'absolute', left: -4, top: -3, width: 7, height: 7, borderRadius: 3.5, backgroundColor: C.accent },
  blk: { flex: 1, borderRadius: 6, borderLeftWidth: 2, paddingVertical: 2, paddingHorizontal: 3, overflow: 'hidden' },
  blkNarrow: { paddingVertical: 1, paddingHorizontal: 2 },
  blkTxt: { fontSize: 9, lineHeight: 10.4, fontWeight: '600', color: C.ink },
  blkTxtNarrow: { fontSize: 7.5, lineHeight: 8.3, letterSpacing: -0.15, fontWeight: '600', color: C.ink },
  dayHead: { flexDirection: 'row', alignItems: 'baseline', gap: 10, paddingTop: 14, paddingHorizontal: 22, paddingBottom: 2 },
  dayHeadBig: { fontSize: 17, fontWeight: '700', color: C.ink },
  dayHeadLun: { fontSize: 12, color: C.sub },
  dayHeadCnt: { marginLeft: 'auto', fontSize: 12, color: C.faint },
  big: { flexGrow: 1, borderRadius: 8, borderLeftWidth: 3, paddingVertical: 6, paddingHorizontal: 10 },
  bigTitle: { fontSize: 13, lineHeight: 15, fontWeight: '600', color: C.ink },
  bigMeta: { fontSize: 11.5, lineHeight: 14, fontWeight: '500', color: C.sub, marginTop: 2 },
  bigMemo: { fontSize: 11.5, lineHeight: 13.5, color: C.sub, marginTop: 3 },
});
