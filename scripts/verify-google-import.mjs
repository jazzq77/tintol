// 구글 일정 가져오기 검증 — 실행: npm run verify:google-import
import { spawnSync } from 'node:child_process';
import { mkdtempSync, symlinkSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

process.env.TZ = 'Asia/Seoul';
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'tintol-google-'));
const c = spawnSync('npx', ['tsc', 'lib/google-import.ts', 'lib/ics.ts', '--rootDir', '.', '--outDir', tmp,
  '--module', 'commonjs', '--moduleResolution', 'bundler', '--target', 'es2022', '--esModuleInterop', '--skipLibCheck', '--ignoreConfig'], { cwd: ROOT, encoding: 'utf8' });
if (c.status !== 0) { console.error('컴파일 실패:', c.stdout || c.stderr); process.exit(1); }
symlinkSync(join(ROOT, 'node_modules'), join(tmp, 'node_modules'));
const require = createRequire(import.meta.url);
const { convertEvents, planImport } = require(join(tmp, 'lib/google-import.js'));
const { parseIcs } = require(join(tmp, 'lib/ics.js'));
const { expandRule, parseRule } = require(join(tmp, 'lib/rrule.js'));
const { isOccurrenceOn, withCountEnd } = require(join(tmp, 'lib/repeat-ops.js'));

let fail = 0;
const t = (name, cond, info) => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond || info === undefined ? '' : ` → ${JSON.stringify(info)}`)); if (!cond) fail++; };
const eq = (name, a, b) => t(name, JSON.stringify(a) === JSON.stringify(b), a);
const TODAY = '2026-12-25';
const ics = (...events) => ['BEGIN:VCALENDAR', 'X-WR-CALNAME:내 일정', 'X-WR-TIMEZONE:Asia/Seoul', ...events.flatMap((e) => ['BEGIN:VEVENT', ...e, 'END:VEVENT']), 'END:VCALENDAR'].join('\r\n');
const conv = (...events) => convertEvents(parseIcs(ics(...events)).events, TODAY).map((d) => d.ev);
const at = (tz, a, b) => [`DTSTART;TZID=${tz}:${a}`, `DTEND;TZID=${tz}:${b}`];
const seoul = (a, b) => at('Asia/Seoul', a, b);
const ex = (rule, start, limit) => expandRule(parseRule(rule), start, limit);

// 반복 규칙 전개 (RFC 5545 예시)
eq('둘째 화요일', ex('FREQ=MONTHLY;BYDAY=2TU', '2026-01-13', '2026-04-30'), ['2026-01-13', '2026-02-10', '2026-03-10', '2026-04-14']);
eq('매월 마지막 평일', ex('FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1', '2026-01-30', '2026-04-30'), ['2026-01-30', '2026-02-27', '2026-03-31', '2026-04-30']);
eq('격주 화·목, 월요일 시작', ex('FREQ=WEEKLY;INTERVAL=2;COUNT=4;BYDAY=TU,TH', '2026-09-01', '2027-01-01'), ['2026-09-01', '2026-09-03', '2026-09-15', '2026-09-17']);
eq('주 시작 요일에 따라 달라지는 격주 (RFC 예시)', ex('FREQ=WEEKLY;INTERVAL=2;COUNT=4;BYDAY=TU,SU;WKST=SU', '1997-08-05', '1998-01-01'), ['1997-08-05', '1997-08-17', '1997-08-19', '1997-08-31']);
eq('매월 말일', ex('FREQ=MONTHLY;BYMONTHDAY=-1', '2026-01-31', '2026-04-30'), ['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30']);
eq('매년 11월 넷째 목요일', ex('FREQ=YEARLY;BYMONTH=11;BYDAY=4TH', '2024-11-28', '2026-12-31'), ['2024-11-28', '2025-11-27', '2026-11-26']);

// 한 번짜리 일정
const [one] = conv([...seoul('20261224T190000', '20261224T203000'), 'UID:one@google.com', 'SUMMARY:저녁\\, 약속', 'LOCATION:강남역', 'DESCRIPTION:<b>준비물</b><br>선물 &amp; 카드 https://meet.', ' google.com/x', 'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:-P0DT0H45M0S', 'END:VALARM', 'BEGIN:VALARM', 'ACTION:EMAIL', 'TRIGGER:-P1D', 'END:VALARM']);
eq('제목·날짜·시각', [one.title, one.date, one.endDate, one.start, one.end, one.repeat, one.sourceId], ['저녁, 약속', '2026-12-24', '2026-12-24', '19:00', '20:30', '없음', 'one']);
eq('서식 있는 설명은 글자만, 접힌 줄은 이어서', one.memo, '준비물\n선물 & 카드 https://meet.google.com/x');
eq('없는 알림 시간은 가장 가까운 값, 메일 알림은 뺌', one.reminder, '30분 전');
const [utc, none, ny] = conv(['DTSTART:20261224T160000Z', 'DTEND:20261224T170000Z', 'UID:u', 'SUMMARY:a'], ['DTSTART:20261224T010000Z', 'UID:n'], [...at('America/New_York', '20261224T200000', '20261224T210000'), 'UID:ny']);
eq('UTC 시각은 우리 시각으로', [utc.date, utc.start, utc.end], ['2026-12-25', '01:00', '02:00']);
eq('제목과 길이가 없으면', [none.title, none.start, none.end], ['(제목 없음)', '10:00', '10:30']);
eq('뉴욕 일정은 우리 날짜로', [ny.date, ny.start, ny.timezone], ['2026-12-25', '10:00', 'Asia/Seoul']);
const [trip] = conv(['DTSTART;VALUE=DATE:20261230', 'DTEND;VALUE=DATE:20270102', 'UID:t', 'SUMMARY:여행', 'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:-P0DT15H0M0S', 'END:VALARM']);
eq('여러 날 종일 일정의 마지막 날', [trip.allDay, trip.date, trip.endDate, trip.reminder], [true, '2026-12-30', '2027-01-01', '하루 전']);
t('취소된 일정은 뺌', conv([...seoul('20261224T190000', '20261224T200000'), 'UID:c', 'STATUS:CANCELLED']).length === 0);

// 반복 일정
const rep = (rule, ...rest) => conv([...seoul('20261201T100000', '20261201T110000'), 'UID:r', 'SUMMARY:반복', `RRULE:${rule}`, ...rest]);
eq('매주 → 매주', rep('FREQ=WEEKLY').map((e) => [e.repeat, e.weekday, e.date]), [['매주', 2, '2026-12-01']]);
eq('화·목 → 요일별 두 개, 횟수는 마지막 날짜로', rep('FREQ=WEEKLY;COUNT=5;BYDAY=TU,TH').map((e) => [e.repeat, e.weekday, e.date, e.repeatUntil]), [['매주', 2, '2026-12-01', '2026-12-15'], ['매주', 4, '2026-12-03', '2026-12-15']]);
eq('횟수 반복', rep('FREQ=DAILY;COUNT=3').map((e) => withCountEnd(e)).map((e) => [e.repeat, e.repeatCount, e.repeatUntil]), [['매일', 3, '2026-12-03']]);
eq('종료 시각이 회차 시작 전이면 그 회차는 제외', rep('FREQ=DAILY;UNTIL=20261205T005959Z')[0].repeatUntil, '2026-12-04');
eq('종료 시각이 회차와 같으면 포함', rep('FREQ=DAILY;UNTIL=20261205T010000Z')[0].repeatUntil, '2026-12-05');
eq('매월·매년', [rep('FREQ=MONTHLY;BYMONTHDAY=1')[0].repeat, rep('FREQ=YEARLY')[0].repeat], ['매월', '매년']);
const biweek = rep('FREQ=WEEKLY;INTERVAL=2');
eq('격주는 날짜별 일정으로, 앞으로 2년치', [biweek[0].repeat, biweek[1].date, biweek.at(-1).date.slice(0, 4)], ['없음', '2026-12-15', '2028']);
const skip = rep('FREQ=WEEKLY', 'EXDATE;TZID=Asia/Seoul:20261208T100000')[0];
t('뺀 날짜는 안 보임', !isOccurrenceOn(skip, '2026-12-08') && isOccurrenceOn(skip, '2026-12-15'));
const moved = conv([...seoul('20261201T100000', '20261201T110000'), 'UID:m@google.com', 'SUMMARY:회의', 'RRULE:FREQ=WEEKLY'], [...seoul('20261209T150000', '20261209T160000'), 'UID:m@google.com', 'RECURRENCE-ID;TZID=Asia/Seoul:20261208T100000', 'SUMMARY:회의(옮김)']);
t('옮긴 회차는 원래 날짜에서 빠지고 새 날짜에 하나', moved.length === 2 && !isOccurrenceOn(moved[0], '2026-12-08') && moved[1].date === '2026-12-09' && moved[1].start === '15:00');
const nyWeek = conv([...at('America/New_York', '20260302T200000', '20260302T210000'), 'UID:nw', 'RRULE:FREQ=WEEKLY;COUNT=3']);
eq('서머타임이 있는 나라의 반복은 회차마다 우리 시각으로', nyWeek.map((e) => `${e.date} ${e.start}`), ['2026-03-03 10:00', '2026-03-10 09:00', '2026-03-17 09:00']);
const utcWeek = conv(['DTSTART:20261130T230000Z', 'DTEND:20261201T000000Z', 'UID:uw', 'RRULE:FREQ=WEEKLY;BYDAY=MO']);
eq('UTC로 적힌 월요일 반복은 우리 화요일 반복', utcWeek.map((e) => [e.repeat, e.weekday, e.date, e.start]), [['매주', 2, '2026-12-01', '08:00']]);
const bday = conv(['DTSTART;VALUE=DATE:20100305', 'DTEND;VALUE=DATE:20100306', 'UID:b', 'SUMMARY:생일', 'RRULE:FREQ=YEARLY']);
eq('종일 매년', [bday[0].repeat, bday[0].date, bday[0].allDay], ['매년', '2010-03-05', true]);

// 중복 판정
const src = [[...seoul('20261224T190000', '20261224T200000'), 'UID:a@google.com', 'SUMMARY:치과'], [...seoul('20261201T100000', '20261201T110000'), 'UID:b@google.com', 'SUMMARY:회의', 'RRULE:FREQ=WEEKLY;BYDAY=TU,TH'], [...seoul('20261201T100000', '20261201T110000'), 'UID:d@google.com', 'SUMMARY:격주', 'RRULE:FREQ=WEEKLY;INTERVAL=2']];
const drafts = (list, today = TODAY) => convertEvents(parseIcs(ics(...list)).events, today);
const save = (list) => list.map((e, i) => ({ ...e, id: `id${i}` }));
const first = planImport([], drafts(src));
const saved = save(first.add);
const again = planImport(saved, drafts(src));
eq('같은 일정을 다시 가져오면 모두 건너뜀', [again.add.length, again.same, again.differs], [0, first.add.length, 0]);
const typed = { id: 'mine', title: ' 치과 ', date: '2026-12-24', start: '19:00', end: '20:00', allDay: false, timezone: 'Asia/Seoul', repeat: '없음', reminder: '하루 전', calendarId: 'personal' };
eq('직접 입력한 같은 일정도 건너뜀', [planImport([typed], drafts([src[0]])).add.length, planImport([typed], drafts([src[0]])).same], [0, 1]);
t('시각이 다르면 다른 일정', planImport([{ ...typed, start: '18:00' }], drafts([src[0]])).add.length === 1);
const edited = saved.map((e) => (e.title === '치과' ? { ...e, title: '치과 (확정)' } : e));
eq('틴톨에서 고친 일정은 그대로 두고 다시 넣지 않음', [planImport(edited, drafts(src)).add.length, planImport(edited, drafts(src)).differs], [0, 1]);
const nextYear = planImport(saved, drafts(src, '2027-06-01'));
t('날짜별로 푼 반복은 해가 바뀌면 새 날짜만 이어서 추가', nextYear.add.length > 20 && nextYear.add.every((e) => e.title === '격주' && e.date >= '2029'), nextYear.add.length);
eq('한 번에 두 번 들어 있어도 하나만', planImport([], drafts([src[0], src[0].map((l) => l.replace('a@', 'z@'))])).add.length, 1);
t('원래 있던 목록은 바뀌지 않음', JSON.stringify(saved) === JSON.stringify(save(first.add)));

const t0 = Date.now();
const many = Array.from({ length: 5000 }, (_, i) => [...seoul(`20${10 + (i % 17)}0${1 + (i % 9)}1${i % 10}T1${i % 10}0000`, `20${10 + (i % 17)}0${1 + (i % 9)}1${i % 10}T200000`), `UID:k${i}`, `SUMMARY:일정${i}`]);
t('5,000개를 3초 안에 처리', planImport([], drafts(many)).add.length === 5000 && Date.now() - t0 < 3000, Date.now() - t0);

console.log(fail ? `\nHAS_FAIL (${fail})` : '\nALL_PASS');
process.exit(fail ? 1 : 0);
