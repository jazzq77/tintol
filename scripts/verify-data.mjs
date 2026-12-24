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
const c = spawnSync('npx', ['tsc', 'lib/day-events.ts', 'lib/alarm-plan.ts', 'lib/backup-format.ts', '--rootDir', '.', '--outDir', tmp,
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
const { applyUpdate, applyDelete, applyUndo, nextOccurrence } = lib('repeat-ops.js');
const { eventsOn, sameDayAcrossYears } = lib('day-events.js');
const { planAlarms } = lib('alarm-plan.js');
const { serializeBackup, parseBackup, combineBackup } = lib('backup-format.js');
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
const past = sameDayAcrossYears(years, '2026-12-24', -1);
t('지난 10년 = 2025~2016 각 1건', past.length === 10 && past.every((r, i) => r.year === 2025 - i && ids(r.events) === `y${2025 - i}`));
const birthday = ev({ id: 'b', date: '2018-12-24', repeat: '매년' });
t('매년 반복은 시작한 해부터 매년 보임', sameDayAcrossYears([birthday], '2026-12-24', -1).filter((r) => r.events.length).length === 8 && sameDayAcrossYears([birthday], '2026-12-24', 1).every((r) => r.events.length === 1));
t('2월 29일: 없는 해는 null', sameDayAcrossYears([], '2028-02-29', -1).filter((r) => r.iso).map((r) => r.year).join() === '2024,2020');

// 반복 규칙
t('매월 31일은 31일이 있는 달만', nextOccurrence(ev({ date: '2027-01-31', repeat: '매월' }), '2027-01-31') === '2027-03-31');
t('12월 다음 매월 회차는 다음 해 1월', nextOccurrence(ev({ repeat: '매월' }), '2026-12-24') === '2027-01-24');
t('2월 29일 매년 반복은 다음 윤년', nextOccurrence(ev({ date: '2028-02-29', repeat: '매년' }), '2028-02-29') === '2032-02-29');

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
const file = serializeBackup({ events: [ev({ id: 'a', calendarId: 'cal-1', updatedAt: 5, memo: '줄\n바꿈' }), ev({ id: 'b', updatedAt: 5 })], calendars: [cal] }, 'now');
const restored = parseBackup(file);
t('백업 왕복: 내용·캘린더 보존', restored.events[0].memo === '줄\n바꿈' && restored.events[0].calendarId === 'cal-1' && restored.calendars[0].name === '가족');
const merged = combineBackup({ events: [ev({ id: 'b', title: '최근 수정', updatedAt: 9 }), ev({ id: 'c' })], calendars: [] }, restored);
t('가져오기: 기존 일정 유지·없는 일정 추가·최신 쪽 유지', merged.events.length === 3 && merged.added === 1 && merged.updated === 0 && merged.events.find((e) => e.id === 'b').title === '최근 수정');
const throws = (x) => { try { parseBackup(x); return false; } catch { return true; } };
t('백업이 아닌 파일은 거부', throws('hello') && throws('{"a":1}') && throws('null'));

rmSync(tmp, { recursive: true, force: true });
console.log(fail === 0 ? '\nALL_PASS' : `\nHAS_FAIL (${fail})`);
process.exit(fail === 0 ? 0 : 1);
