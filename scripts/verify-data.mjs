#!/usr/bin/env node
// 데이터 로직 단위 검증 — 날짜별 조회·10년 모아보기·반복 수정·알림 계산·폼 보정·백업 파일
// 실행: npm run verify:data   (브라우저·기기 불필요). 종료 코드: 전 PASS = 0
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { createRequire } from 'node:module';
import Module from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

process.env.TZ = 'Asia/Seoul';
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'tintol-data-'));
const c = spawnSync('npx', ['tsc', 'lib/day-events.ts', 'lib/form-values.ts', 'lib/time-blocks.ts', 'lib/alarm-plan.ts', 'lib/backup-format.ts', 'lib/briefing.ts', 'lib/critters.ts', 'lib/duplicates.ts', 'lib/search.ts', '--rootDir', '.', '--outDir', tmp,
  '--module', 'commonjs', '--moduleResolution', 'bundler', '--target', 'es2022', '--esModuleInterop', '--skipLibCheck', '--ignoreConfig'], { cwd: ROOT, encoding: 'utf8' });
if (c.status !== 0) { console.error('컴파일 실패:', c.stdout || c.stderr); process.exit(1); }
symlinkSync(join(ROOT, 'node_modules'), join(tmp, 'node_modules'));

// 기기 저장소를 메모리로 대체
const mem = new Map();
const kvStub = { getItemSync: (k) => mem.get(k) ?? null, setItemSync: (k, v) => mem.set(k, v), removeItemSync: (k) => mem.delete(k) };
const load = Module._load;
Module._load = function (id, ...rest) { return id === 'expo-sqlite/kv-store' ? { __esModule: true, default: kvStub } : load.call(this, id, ...rest); };
const require = createRequire(import.meta.url);
const lib = (n) => require(join(tmp, 'lib', n));
const { applyUpdate, applyDelete, applyUndo, nextOccurrence, nthOccurrence, withCountEnd, isOccurrenceOn } = lib('repeat-ops.js');
const { eventsOn, decadeOf } = lib('day-events.js');
const { lunarOf, solarOf, lunarTag, lunarFull } = lib('lunar.js');
const { layoutBlocks, layoutBars } = lib('time-blocks.js');
const { applyPatch, defaultFormValues, eventToFormValues, formToEventFields, formDiffs } = lib('form-values.js');
const { planAlarms } = lib('alarm-plan.js');
const { serializeBackup, parseBackup, combineBackup } = lib('backup-format.js');
const { briefing, briefLine } = lib('briefing.js');
const { critterAt, greetingAt, whisperAt } = lib('critters.js');
const { findDuplicates } = lib('duplicates.js');
const { searchEvents } = lib('search.js');
const { repeatLabel } = lib('repeat.js');
const { SKINS, EVENT_COLORS } = lib('tokens.js');
const { loadEvents, saveEvents } = lib('event-storage.js');

let fail = 0;
const t = (name, cond) => { console.log((cond ? 'PASS ' : 'FAIL ') + name); if (!cond) fail++; };
const ev = (o) => ({ id: 'x', title: '일정', date: '2026-12-24', start: '10:00', end: '11:00', allDay: false, timezone: 'Asia/Seoul', repeat: '없음', reminder: '없음', calendarId: 'personal', ...o });
const ids = (list) => list.map((d) => d.event.id).join();

// 날짜별 조회
const trip = ev({ id: 'trip', date: '2026-12-30', endDate: '2027-01-02' });
t('여러 날 일정은 중간·마지막 날에도 보임', ['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02'].every((d) => ids(eventsOn([trip], d)) === 'trip'));
t('여러 날 일정은 앞뒤 날에는 안 보임', !eventsOn([trip], '2026-12-29').length && !eventsOn([trip], '2027-01-03').length);
const overnight = ev({ id: 'night', repeat: '매주', weekday: 4, start: '23:00', end: '01:00', endDate: '2026-12-25' });
t('자정을 넘는 반복 회차는 다음 날에도 보이고 시작일을 가리킴', eventsOn([overnight], '2027-01-01')[0]?.occ === '2026-12-31');

// 10년 모아보기
const years = Array.from({ length: 12 }, (_, i) => ev({ id: `y${2026 - i}`, date: `${2026 - i}-12-24` }));
const ten = decadeOf(years, '2026-12-24');
t('10년 = 올해 2026부터 2017까지 각 1건', ten.length === 10 && ten.every((r, i) => r.year === 2026 - i && ids(r.events) === `y${2026 - i}`) && ten[0].label === '올해' && ten[9].label === '9년 전');
const birthday = ev({ id: 'b', date: '2018-12-24', repeat: '매년' });
t('매년 반복은 시작한 해부터 매년 보임', decadeOf([birthday], '2026-12-24').filter((r) => r.events.length).length === 9);
t('2월 29일: 없는 해는 null', decadeOf([], '2028-02-29').filter((r) => r.iso).map((r) => r.year).join() === '2028,2024,2020');

// 음력 — 실제 설날·추석 날짜와 대조
const seollal = { 2017: '01-28', 2020: '01-25', 2023: '01-22', 2024: '02-10', 2025: '01-29', 2026: '02-17', 2027: '02-07', 2028: '01-27' };
const chuseok = { 2017: '10-04', 2020: '10-01', 2023: '09-29', 2024: '09-17', 2025: '10-06', 2026: '09-25', 2027: '09-15' };
t('설날·추석 날짜', Object.entries(seollal).every(([y, d]) => solarOf(+y, 1, 1) === `${y}-${d}`) && Object.entries(chuseok).every(([y, d]) => solarOf(+y, 8, 15) === `${y}-${d}`));
t('윤달 표시 (2025년 윤6월)', lunarTag('2025-07-25') === '윤6.1' && lunarFull('2025-07-26') === '음력 윤6월 2일');
t('디자인 원본과 같은 표시', lunarTag('2026-12-09') === '11.1' && lunarTag('2026-12-18') === '11.10' && lunarTag('2026-12-28') === '11.20' && lunarTag('2026-12-23') === '' && lunarFull('2026-12-23') === '음력 11월 15일');
t('음력→양력→음력 왕복 (1900~2100)', Array.from({ length: 200 }, (_, i) => 1900 + i).every((y) => [1, 5, 12].every((m) => { const l = lunarOf(solarOf(y, m, 15)); return l.y === y && l.m === m && l.d === 15; })));
const jesa = ev({ id: 'j', date: '2019-12-23', repeat: '매년', repeatCal: 'lunar' });
const jd = lunarOf('2019-12-23');
let cur = jesa.date; const seen = [];
while (seen.length < 8 && (cur = nextOccurrence(jesa, cur))) seen.push(cur);
t('음력 매년 반복: 해마다 한 번, 같은 음력 날짜', seen.length === 8 && seen.every((d, i) => { const l = lunarOf(d); return l.y === jd.y + i + 1 && l.m === jd.m && l.d === jd.d && !l.leap && ids(eventsOn([jesa], d)) === 'j'; }));
const eom = ev({ date: solarOf(2026, 12, 30) ?? '', repeat: '매년', repeatCal: 'lunar' });
t('음력 30일이 없는 해에는 그믐(29일)에', [1, 2, 3, 4, 5, 6].every((n) => { const l = lunarOf(nthOccurrence({ ...eom, date: '2025-02-27', }, n) ?? '2000-01-01'); return l.last || l.d === lunarOf('2025-02-27').d; }));
const monthly = ev({ date: '2026-12-23', repeat: '매월', repeatCal: 'lunar' });
t('음력 매월 반복: 달마다 음력 15일', [1, 2, 3, 4].every((n) => lunarOf(nthOccurrence(monthly, n)).d === 15) && nthOccurrence(monthly, 1) === '2027-01-22');
t('음력 반복 알림도 음력 날짜에', planAlarms([{ ...monthly, reminder: '정시' }], new Date('2026-12-24T00:00:00+09:00').getTime(), '2026-12-24')[0].at === new Date('2027-01-22T10:00+09:00').getTime());
const toLunar = applyUpdate(ev({ date: '2020-12-23', repeat: '매년' }), { date: '2026-12-23', endDate: '2026-12-23', repeatCal: 'lunar' }, 'ALL', undefined, '2026-12-23').series;
t('양력→음력으로 바꾸면 보고 있던 음력 날짜 기준', toLunar.date === solarOf(2020, 11, 15) && isOccurrenceOn(toLunar, '2026-12-23'));

// 횟수로 끝나는 반복
const c3 = withCountEnd(ev({ id: 'c', date: '2026-12-24', repeat: '매주', repeatCount: 5 }));
t('매주 5회: 마지막은 4주 뒤', c3.repeatUntil === '2027-01-21' && nextOccurrence(c3, '2027-01-21') === null);
const cs = applyUpdate(c3, { ...formToEventFields(eventToFormValues(c3, [], '2027-01-07')), title: '바꿈' }, 'THIS_AND_AFTER', 'c2', '2027-01-07');
t('횟수 반복을 중간부터 바꿔도 전체 횟수 유지', cs.series.repeatUntil === '2027-01-06' && cs.splitSingle.repeatCount === 3 && cs.splitSingle.repeatUntil === '2027-01-21');
t('횟수 반복 전체 수정은 끝나는 날도 다시 계산', applyUpdate(c3, { date: '2026-12-24', repeatCount: 2 }, 'ALL', undefined, '2026-12-24').series.repeatUntil === '2026-12-31');

// 시간표 배치
const at2 = (id, start, end, o = {}) => ev({ id, date: '2026-12-23', start, end, ...o });
const bl = layoutBlocks(eventsOn([at2('a', '09:00', '10:00'), at2('b', '09:30', '11:00'), at2('c', '10:00', '10:30'), at2('d', '11:00', '12:00')], '2026-12-23'));
t('겹치는 약속만 나란히', bl.map((b) => `${b.item.event.id}${b.col}/${b.cols}`).join() === 'a0/2,b1/2,c0/2,d0/1');
const wk = ['20', '21', '22', '23', '24', '25', '26'].map((d) => `2026-12-${d}`);
const bars = layoutBars([at2('s', '09:00', '10:00', { date: '2026-12-18', endDate: '2026-12-21' }), at2('w', '09:00', '10:00', { date: '2026-12-24', endDate: '2026-12-29', allDay: true })], wk);
t('여러 날 일정은 주 안에서 이어진 막대', bars.map((b) => `${b.item.event.id}${b.from}-${b.to}`).join() === 's0-1,w4-6');

// 약속 창
const fv = defaultFormValues('2026-12-23');
t('새 약속은 오전 8시~9시', fv.start === '08:00' && fv.end === '09:00');
t('시작을 옮기면 종료도 같은 길이로', (() => { const x = applyPatch(fv, { start: '23:30' }); return x.end === '00:30' && x.endDate === '2026-12-24'; })());
t('종료가 시작보다 빠르면 보정', applyPatch(fv, { end: '07:00' }).end === '08:30');
const full = ev({ date: '2026-12-23', endDate: '2026-12-23', repeat: '매년', repeatCal: 'lunar', repeatCount: 7, reminder: '30분 전, 1시간 전', color: 2, location: '본가', memo: '메모' });
t('저장→수정 창→저장 왕복에서 바뀌는 것 없음', formDiffs(eventToFormValues(full, []), full, []).length === 0 && (() => { const o = formToEventFields(eventToFormValues(full, [])); return Object.keys(o).every((k) => o[k] === undefined || o[k] === full[k]); })());

// 반복 규칙
t('매월 31일은 31일이 있는 달만', nextOccurrence(ev({ date: '2027-01-31', repeat: '매월' }), '2027-01-31') === '2027-03-31');
t('12월 다음 매월 회차는 다음 해 1월', nextOccurrence(ev({ repeat: '매월' }), '2026-12-24') === '2027-01-24');
t('2월 29일 매년 반복은 다음 윤년', nextOccurrence(ev({ date: '2028-02-29', repeat: '매년' }), '2028-02-29') === '2032-02-29');

// 임의선택 (몇 개월마다)
const run = (e, n) => { const out = []; for (let c = nextOccurrence(e, '2000-01-01'); c && out.length < n; c = nextOccurrence(e, c)) out.push(c); return out.join(); };
const m36 = ev({ date: '2026-12-30', repeat: '매월', repeatEvery: 36 });
t('36개월마다', run(m36, 3) === '2026-12-30,2029-12-30,2032-12-30' && repeatLabel(m36) === '36개월마다 · 양력');
t('99개월마다', run(ev({ date: '2026-12-30', repeat: '매월', repeatEvery: 99 }), 3) === '2026-12-30,2035-03-30,2043-06-30');
t('없는 날은 말일로 맞춰 빠지는 회차가 없음', run(ev({ date: '2026-08-31', repeat: '매월', repeatEvery: 2 }), 5) === '2026-08-31,2026-10-31,2026-12-31,2027-02-28,2027-04-30');
t('회차 사이의 달에는 나오지 않음', !isOccurrenceOn(m36, '2027-12-30') && isOccurrenceOn(m36, '2029-12-30') && eventsOn([m36], '2028-12-30').length === 0);
t('중간 날짜에서 찾은 다음 회차', nextOccurrence(m36, '2028-05-05') === '2029-12-30' && nextOccurrence(m36, '2029-12-30') === '2032-12-30' && nextOccurrence({ ...m36, exDates: ['2029-12-30'] }, '2027-01-01') === '2032-12-30');
t('횟수로 끝나는 몇 개월마다', withCountEnd({ ...m36, repeatCount: 3 }).repeatUntil === '2032-12-30');
const l5 = ev({ date: '2026-12-24', repeat: '매월', repeatEvery: 5, repeatCal: 'lunar' }); // 음력 11월 16일
t('음력 5개월마다', run(l5, 4).split(',').map((d) => lunarFull(d)).join() === '음력 11월 16일,음력 4월 16일,음력 9월 16일,음력 2월 16일' && run(l5, 4).split(',').every((d) => isOccurrenceOn(l5, d)));
t('다음 회차 찾기와 날짜별 조회가 서로 맞음', [[2, 'solar'], [7, 'solar'], [3, 'lunar'], [12, 'lunar']].every(([repeatEvery, repeatCal]) => { const e = ev({ date: '2026-01-31', repeat: '매월', repeatEvery, repeatCal }); const days = []; for (let d = new Date('2026-01-31T12:00:00'); d.getFullYear() < 2034; d.setDate(d.getDate() + 1)) { const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; if (isOccurrenceOn(e, iso)) days.push(iso); } return days.length > 5 && run(e, days.length) === days.join(); }));
const f36 = eventToFormValues(m36, []);
t('약속 창을 거쳐도 간격 유지, 주기를 바꾸면 없어짐', formToEventFields(f36).repeatEvery === 36 && formToEventFields({ ...f36, repeat: '매년' }).repeatEvery === undefined && formDiffs({ ...f36, repeatEvery: 24 }, m36, []).length === 1);
t('이번 이후 수정도 간격 유지', applyUpdate(m36, { title: 'T' }, 'THIS_AND_AFTER', 'n', '2029-12-30').splitSingle.repeatEvery === 36 && applyUpdate(m36, {}, 'THIS_ONLY', 'n', '2029-12-30').splitSingle.repeatEvery === undefined);

// 다른 날짜의 10년
const span10 = (iso) => { const d = decadeOf([], iso, '2026-12-30'); return `${d[9].year}-${d[0].year} ${d.find((y) => y.iso === iso)?.label}`; };
t('고른 날짜의 10년', span10('2026-05-05') === '2017-2026 올해' && span10('2020-05-05') === '2017-2026 6년 전' && span10('2027-05-05') === '2018-2027 1년 뒤' && span10('2010-05-05') === '2001-2010 16년 전');

// 중복 합치기
const dup = findDuplicates([ev({ id: 'g', sourceId: 's1', memo: '구글 메모', location: '본가', reminder: '30분 전' }), ev({ id: 'a', title: ' 일정 ', reminder: '1시간 전', color: 2 }), ev({ id: 'b', start: '10:30' }), ev({ id: 'c', memo: '구글' })]);
t('같은 약속만 묶고 직접 적은 것을 남김', dup.length === 1 && dup[0].list.map((e) => e.id).join() === 'a,c,g' && dup[0].merged.id === 'a' && dup[0].merged.color === 2);
t('장소·메모·알림은 모아서 남김', dup[0].merged.location === '본가' && dup[0].merged.memo === '구글 메모' && dup[0].merged.reminder === '1시간 전, 30분 전' && dup[0].merged.sourceId === 's1');
t('장소·시각·반복이 다르면 합치지 않음', findDuplicates([ev({ id: 'a', location: '서울' }), ev({ id: 'b', location: '부산' }), ev({ id: 'c', repeat: '매년' }), ev({ id: 'd', repeat: '매월', repeatEvery: 2 }), ev({ id: 'e', repeat: '매월' })]).length === 0);
t('메모가 같거나 여러 줄이어도 한 번씩만', findDuplicates([ev({ id: 'a', memo: '가' }), ev({ id: 'b', memo: '가' }), ev({ id: 'c', memo: '나' })])[0].merged.memo === '가\n나');
t('한쪽에서만 지운 회차는 남김', findDuplicates([ev({ id: 'a', repeat: '매일', exDates: ['2026-12-25', '2026-12-26'] }), ev({ id: 'b', repeat: '매일', exDates: ['2026-12-26'] })])[0].merged.exDates.join() === '2026-12-26');

// 스킨 — 약속 색과 글자가 배경에 묻히지 않는지 (명도 대비)
const lum = (hex) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
for (const { name, colors: p, soft } of Object.values(SKINS)) {
  const dots = Math.min(...EVENT_COLORS.flatMap((c, i) => [contrast(c, p.bg), contrast(c, p.card), contrast(c, soft[i])]));
  const words = Math.min(contrast(p.ink, p.bg), contrast(p.sub, p.bg), contrast(p.sub, p.memo), contrast(p.onInk, p.ink), ...soft.flatMap((c) => [contrast(p.ink, c), contrast(p.sub, c)]));
  t(`${name} 스킨 대비: 약속 색 ${dots.toFixed(1)}, 글자 ${words.toFixed(1)}`, dots >= 2.7 && words >= 4.5);
}

// 전체 일정 검색
const pool = [ev({ id: 'a', title: '치과 예약', date: '2019-03-05', location: '시청역' }), ev({ id: 'b', title: '운동', date: '2026-01-06', repeat: '매주', memo: 'Pilates 매트' }), ev({ id: 'c', title: '치과', date: '2027-02-01' }), ev({ id: 'd', title: '옛 모임', date: '2018-05-01', repeat: '매월', repeatUntil: '2018-08-01' }), ev({ id: 'e', title: '외식', date: '2026-12-31', calendarId: 'cal-1' })];
const find = (q) => searchEvents(pool, q, '2026-12-31', [{ id: 'cal-1', name: '가족', color: '#000000' }]).map((y) => `${y.title}:${y.data.map((h) => h.key)}`).join(' ');
t('검색어가 없으면 전체를 최근 해부터', find('') === '2027년:c,b 2026년:e 2019년:a 2018년:d' && find('  ') === find(''));
t('제목·장소·메모·캘린더에서 찾음', find('치과') === '2027년:c 2019년:a' && find('시청') === '2019년:a' && find('pilates') === '2027년:b' && find('가족') === '2026년:e');
t('여러 말은 모두 들어 있어야 하고 띄어쓰기는 무시', find('치과 시청') === '2019년:a' && find('치과예약') === '2019년:a' && find('치과 부산') === '' && find('예약시청') === '');
t('날짜로도 찾음', find('2019년') === '2019년:a' && find('3월 5일') === '2019년:a' && find('2027-02-01') === '2027년:c');
t('반복 일정은 가까운 회차, 끝났으면 첫 회차', searchEvents(pool, '운동', '2026-12-31')[0].data[0].occ === '2027-01-05' && searchEvents(pool, '옛', '2026-12-31')[0].data[0].occ === '2018-05-01');

// 곤충의 한마디
const said = (h) => [...new Set(Array.from({ length: 60 }, (_, i) => whisperAt(new Date(2026, 11, 30, h), undefined, i / 60)))].sort().join();
t('낮에는 여섯 마디, 밤 9시 이후는 세 마디', said(20) === ['안녕', '반가워', '좋은일 있을거야', '행복해', '사랑해', '잘 될거야'].sort().join() && [21, 23, 2].every((h) => said(h) === ['내꿈꿔', '잘자', '널 사랑해'].sort().join()));
t('같은 말을 잇달아 하지 않음', Array.from({ length: 20 }, (_, i) => whisperAt(new Date(2026, 11, 30, 22), '잘자', i / 20)).every((w) => w !== '잘자'));

// 반복 수정 범위
const weekly = ev({ id: 'w', repeat: '매주', weekday: 4, exDates: ['2027-01-07', '2027-02-04'] }); // 목요일
const after = applyUpdate(weekly, { title: '새 제목', date: '2027-01-21', endDate: '2027-01-21' }, 'THIS_AND_AFTER', 'w2', '2027-01-21');
t('이번 이후 수정: 지난 회차는 그대로 두고 전날 종료', after.series.title === '일정' && after.series.repeatUntil === '2027-01-20');
t('이번 이후 수정: 새 시리즈가 이번 회차부터 시작', after.splitSingle.date === '2027-01-21' && after.splitSingle.repeat === '매주' && after.splitSingle.exDates.join() === '2027-02-04');
const both = [after.series, after.splitSingle];
t('이번 이후 수정: 각 날짜에 정확히 한 건', ids(eventsOn(both, '2027-01-14')) === 'w' && ids(eventsOn(both, '2027-01-21')) === 'w2' && ids(eventsOn(both, '2027-01-28')) === 'w2');
const all = applyUpdate(weekly, { title: 'T', date: '2027-01-22', endDate: '2027-01-22', weekday: 5 }, 'ALL', undefined, '2027-01-21').series;
t('전체 수정: 시작일이 회차 날짜로 바뀌지 않고 옮긴 만큼만 이동', all.date === '2026-12-25' && all.exDates[0] === '2027-01-08');
const one = applyUpdate(weekly, { date: '2027-01-22', endDate: '2027-01-22' }, 'THIS_ONLY', 'o', '2027-01-21');
t('이번만 수정: 바꾼 날짜로 분리', one.splitSingle.date === '2027-01-22' && one.series.exDates.includes('2027-01-21'));
const cut = applyDelete(weekly, 'THIS_AND_AFTER', '2027-01-21').series;
t('이번 이후 삭제의 실행취소', applyUndo([cut], { event: weekly })[0].repeatUntil === undefined);

// 시간대별 곤충
const bug = (time) => critterAt(new Date(`2026-12-24T${time}+09:00`));
const SLOTS = [['00:00:00', '04:59:59', 'owl'], ['05:00:00', '06:59:59', 'caterpillar'], ['07:00:00', '08:59:59', 'ant'], ['09:00:00', '11:59:59', 'bee'], ['12:00:00', '14:59:59', 'butterfly'], ['15:00:00', '17:59:59', 'ladybug'], ['18:00:00', '20:59:59', 'cricket'], ['21:00:00', '23:59:59', 'firefly']];
t('시간대별 곤충 8가지, 시작과 끝 1초까지', SLOTS.every(([a, b, c]) => bug(a) === c && bug(b) === c));

const hi = (time) => greetingAt(new Date(`2026-12-24T${time}+09:00`))?.text;
t('인사는 아침 5시·점심 12시·저녁 18시부터, 그 밖에는 없음', hi('04:59:59') === undefined && hi('05:00:00') === '좋은 아침' && hi('11:59:59') === '좋은 아침' && hi('12:00:00') === '맛점 하세요.' && hi('15:00:00') === undefined && hi('18:00:00') === '행복한 저녁 되셔용' && hi('21:00:00') === undefined);

// 곤충이 알려주는 약속
const brief = (time, ...list) => briefing(list.map((e, i) => ev({ id: `b${i}`, ...e })), new Date(`2026-12-24T${time}:00+09:00`));
const say = (l) => l.map((i) => `${i.d.event.id} ${i.when}`).join();
const b1 = brief('09:35', { start: '09:00', end: '10:00' }, { start: '08:00', end: '09:00' }, { start: '11:00', end: '12:00' }, { start: '11:36', end: '12:00' }, { allDay: true });
t('진행 중과 두 시간 안의 약속을 먼저, 끝난 약속은 맨 뒤', say(b1.urgent) === 'b0 진행 중,b2 1시간 25분 뒤' && say(b1.rest) === 'b4 종일,b3 11:36,b1 끝남' && b1.next === null);
t('인사 다음 한 줄', briefLine(b1) === '지금 일정 외 3개' && briefLine(brief('09:00')) === null);
const b2 = brief('23:00', { date: '2026-12-25', start: '00:30', end: '01:00' }, { date: '2026-12-25', start: '08:00', end: '09:00' });
t('자정 넘어 곧 시작하는 약속도 미리 알림', say(b2.urgent) === 'b0 1시간 30분 뒤');
const b3 = brief('09:00', { date: '2026-12-23', start: '23:00', endDate: '2026-12-24', end: '10:00' });
t('어제 시작해 아직 끝나지 않은 약속은 진행 중', say(b3.urgent) === 'b0 진행 중');
const b4 = brief('09:00', { date: '2027-03-02' }, { date: '2026-12-18', repeat: '매주', weekday: 5 });
t('오늘 약속이 없으면 가장 가까운 다음 약속(반복 포함)', b4.next.when === '내일 10:00' && b4.next.d.occ === '2026-12-25' && brief('09:00').next === null);
t('다른 시간대 약속도 실제 시작 시각으로', say(brief('23:00', { timezone: 'America/New_York', start: '10:00', end: '11:00' }).urgent) === 'b0 1시간 뒤');

// 알림
const now = new Date('2026-12-24T09:00:00+09:00').getTime();
const at = (s) => new Date(s).getTime();
const alarms = (e) => planAlarms([ev(e)], now, '2026-12-24');
t('30분 전·정시 알림 시각', alarms({ reminder: '30분 전, 정시' }).map((a) => a.at).join() === [at('2026-12-24T09:30+09:00'), at('2026-12-24T10:00+09:00')].join());
t('지난 알림은 예약 안 함', alarms({ start: '08:00', reminder: '정시' }).length === 0);
const w = alarms({ repeat: '매주', weekday: 4, reminder: '하루 전', exDates: ['2026-12-31'] });
t('반복 일정은 다음 회차들도 예약, 제외 회차는 건너뜀', w[0].at === at('2027-01-06T10:00+09:00') && w.length > 40);
t('다른 시간대 일정은 현지 시각 기준', alarms({ timezone: 'America/New_York', reminder: '정시' })[0].at === at('2026-12-24T10:00-05:00'));
t('종일 일정은 오전 9시 기준', alarms({ date: '2026-12-25', allDay: true, reminder: '하루 전, 정시' }).map((a) => a.at).join() === `${at('2026-12-25T09:00+09:00')}`);
t('60개 제한은 가까운 순', (() => { const l = planAlarms([ev({ id: 'd', repeat: '매일', reminder: '정시' }), ev({ id: 's', date: '2026-12-26', reminder: '정시' })], now, '2026-12-24'); return l.length === 60 && l.some((a) => a.id === 's'); })());

// 저장 — 10년치 분량과 손상 데이터
const big = Array.from({ length: 20000 }, (_, i) => ev({ id: `e${i}`, title: `일정 ${i}`, date: `${2017 + (i % 10)}-0${1 + (i % 9)}-1${i % 10}`, memo: '메모'.repeat(20), updatedAt: i + 1 }));
await saveEvents(big);
const back = await loadEvents([]);
t('일정 20,000개 저장 후 그대로 읽힘 (수정 시각 포함)', back.length === 20000 && back[19999].title === '일정 19999' && back[5].updatedAt === 6);
let s0 = performance.now(); for (let i = 1; i <= 31; i++) eventsOn(big, `2026-07-${String(i).padStart(2, '0')}`); const ms = performance.now() - s0;
t(`일정 20,000개에서 한 달 조회 ${ms.toFixed(0)}ms`, ms < 500);
mem.set('tintol:events:v1', '{깨진 데이터');
t('손상된 데이터는 비우기 전에 따로 보관', (await loadEvents([])).length === 0 && [...mem].some(([k, v]) => k.startsWith('tintol:events:v1:damaged') && v === '{깨진 데이터'));

// 백업 파일
const cal = { id: 'cal-1', name: '가족', members: 1, role: '소유자' };
const file = serializeBackup({ events: [ev({ id: 'a', calendarId: 'cal-1', updatedAt: 5, memo: '줄\n바꿈' }), ev({ id: 'b', updatedAt: 5, repeat: '매년', repeatCal: 'lunar', repeatCount: 7, color: 3 })], calendars: [cal] }, 'now');
const restored = parseBackup(file);
t('백업 왕복: 내용·캘린더 보존', restored.events[0].memo === '줄\n바꿈' && restored.events[0].calendarId === 'cal-1' && restored.events[1].repeatCal === 'lunar' && restored.events[1].repeatCount === 7 && restored.events[1].color === 3 && restored.calendars[0].name === '가족');
const merged = combineBackup({ events: [ev({ id: 'b', title: '최근 수정', updatedAt: 9 }), ev({ id: 'c' })], calendars: [] }, restored);
t('가져오기: 기존 일정 유지·없는 일정 추가·최신 쪽 유지', merged.events.length === 3 && merged.added === 1 && merged.updated === 0 && merged.events.find((e) => e.id === 'b').title === '최근 수정');
const throws = (x) => { try { parseBackup(x); return false; } catch { return true; } };
t('백업이 아닌 파일은 거부', throws('hello') && throws('{"a":1}') && throws('null'));

rmSync(tmp, { recursive: true, force: true });
console.log(fail === 0 ? '\nALL_PASS' : `\nHAS_FAIL (${fail})`);
process.exit(fail === 0 ? 0 : 1);
