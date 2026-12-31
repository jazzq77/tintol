// 전체 일정 검색 — 달력 아래 '10년간의 …' 제목을 누르면 열린다
import React, { useMemo, useState } from 'react';
import { Keyboard, Platform, Pressable, SectionList, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { BackHeader, HomeBar, StatusBar } from '@/components/components';
import { Text, TextInput } from '@/components/text';
import { eventColor } from '@/lib/calendars';
import { dayLabel, todayISO } from '@/lib/date';
import { repeatLabel } from '@/lib/repeat';
import { SearchHit, searchEvents } from '@/lib/search';
import { useStore } from '@/lib/store';
import { C, EVENT_COLORS, themed } from '@/lib/tokens';

export default function SearchScreen() {
  const router = useRouter();
  const { events, sharedCalendars } = useStore();
  const [query, setQuery] = useState('');
  const years = useMemo(() => searchEvents(events, query, todayISO(), sharedCalendars), [events, query, sharedCalendars]);
  const count = years.reduce((n, y) => n + y.data.length, 0);
  const typed = !!query.trim();
  const open = (h: SearchHit) => {
    Keyboard.dismiss();
    router.push({ pathname: '/edit/[id]', params: { id: h.event.id, ...(h.occ ? { occ: h.occ } : {}) } });
  };

  return (
    <View style={s.root}>
      <StatusBar />
      <BackHeader label="달력" onBack={() => router.back()} />
      <View style={s.box}>
        <Text style={s.glass}>🔍</Text>
        <TextInput
          style={s.input}
          value={query}
          onChangeText={setQuery}
          placeholder="제목, 장소, 메모, 날짜로 검색"
          placeholderTextColor={C.faint}
          autoFocus
          autoCorrect={false}
          returnKeyType="search"
          accessibilityLabel="일정 검색"
        />
        {!!query && (
          <Pressable style={s.clear} onPress={() => setQuery('')} hitSlop={10} accessibilityRole="button" accessibilityLabel="검색어 지우기">
            <Text style={s.clearTxt}>×</Text>
          </Pressable>
        )}
      </View>
      <Text style={s.count}>{typed ? `찾은 일정 ${count}개` : `전체 일정 ${count}개`}</Text>
      <SectionList
        sections={years}
        keyExtractor={(h) => h.key}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        stickySectionHeadersEnabled={false}
        contentContainerStyle={s.list}
        renderSectionHeader={({ section }) => <Text style={s.year}>{section.title}</Text>}
        renderItem={({ item }) => <Row hit={item} color={EVENT_COLORS[eventColor(item.event, sharedCalendars)]} onPress={() => open(item)} />}
        ListEmptyComponent={<Text style={s.empty}>{typed ? '찾는 일정이 없어요' : '아직 등록한 일정이 없어요'}</Text>}
      />
      <HomeBar />
    </View>
  );
}

function Row({ hit, color, onPress }: { hit: SearchHit; color: string; onPress: () => void }) {
  const e = hit.event;
  return (
    <Pressable style={({ pressed }) => [s.row, pressed && { backgroundColor: C.soft }]} onPress={onPress} accessibilityRole="button" accessibilityLabel={`${e.title} 열기`}>
      <View style={[s.bar, { backgroundColor: color }]} />
      <View style={{ flex: 1 }}>
        <Text style={s.name}>{e.title}</Text>
        <Text style={s.meta}>{[dayLabel(hit.date), e.allDay ? '종일' : e.start, repeatLabel(e) && `↻ ${repeatLabel(e)}`].filter(Boolean).join(' · ')}</Text>
        {!!e.location && (
          <Text style={s.meta} numberOfLines={1}>
            {e.location}
          </Text>
        )}
        {!!e.memo && (
          <Text style={s.meta} numberOfLines={2}>
            {e.memo}
          </Text>
        )}
      </View>
    </Pressable>
  );
}

const s = themed(() => StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  box: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 50, marginHorizontal: 20, marginTop: 6, paddingHorizontal: 14, borderRadius: 14, borderWidth: 1.5, borderColor: C.ink, backgroundColor: C.card },
  glass: { fontSize: 15 },
  input: { flex: 1, height: 46, paddingVertical: 0, fontSize: 16, color: C.ink, minWidth: 0, ...(Platform.OS === 'web' && ({ outlineStyle: 'none' } as object)) },
  clear: { width: 24, height: 24, borderRadius: 12, backgroundColor: C.soft, alignItems: 'center', justifyContent: 'center' },
  clearTxt: { fontSize: 16, lineHeight: 20, color: C.sub },
  count: { fontSize: 13, color: C.sub, marginTop: 12, marginHorizontal: 22 },
  list: { paddingHorizontal: 20, paddingBottom: 32 },
  year: { fontSize: 17, lineHeight: 22, fontWeight: '700', color: C.ink, marginTop: 18, marginBottom: 4, marginLeft: 2 },
  row: { flexDirection: 'row', gap: 12, paddingVertical: 12, paddingHorizontal: 6, borderBottomWidth: 1, borderBottomColor: C.line },
  bar: { width: 4, borderRadius: 2 },
  name: { fontSize: 16, lineHeight: 21, fontWeight: '600', color: C.ink },
  meta: { fontSize: 13, lineHeight: 18, color: C.sub, marginTop: 2 },
  empty: { fontSize: 15, color: C.sub, textAlign: 'center', paddingVertical: 48 },
}));
