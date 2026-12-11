// sync-merge.ts 병합 로직 단위 검증 — last-write-wins 전체 덮어쓰기 대체(항목별 타임스탬프 병합)의 핵심 케이스
// 실행: npm run verify:sync-merge   (tsc 임시 컴파일 후 node 실행, 저장소·브라우저 불필요)
// 종료 코드: 전 PASS = 0, 하나라도 FAIL = 1
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');

// 1) sync-merge.ts + 의존(types/api 중 타입만) 임시 컴파일
const tmp = mkdtempSync(join(tmpdir(), 'tintol-sync-merge-'));
const c = spawnSync('npx', ['tsc', 'lib/sync-merge.ts', 'lib/types.ts',
  '--outDir', tmp, '--module', 'commonjs', '--target', 'es2020',
  '--esModuleInterop', '--skipLibCheck', '--ignoreConfig'],
  { cwd: ROOT, encoding: 'utf8' });
if (c.status !== 0) {
  console.error(c.stdout, c.stderr);
  process.exit(1);
}
// tsc가 공통 루트(lib 프리픽스 없이 outDir에 직행)로 출력 — createRequire로 CJS 모듈 적재
const require = createRequire(import.meta.url);
const t1 = require(join(tmp, 'sync-merge.js'));
const mergeSnapshot = t1.mergeSnapshot;
const mergeEvents = t1.mergeEvents;

let pass = 0, fail = 0;
function check(name, cond, detail = '') {
  if (cond) { pass++; console.log(`  (PASS) ${name}`); }
  else { fail++; console.error(`  (FAIL) ${name}${detail ? ' — ' + detail : ''}`); }
}

// 헬퍼 — 최소 일정 레코드
function ev(id, title, updatedAt, updatedBy) {
  return { id, title, date: '2026-12-15', start: '09:00', end: '10:00', allDay: false,
    timezone: 'Asia/Seoul', repeat: '없음', reminder: '없음', calendarId: 'personal',
    ...(updatedAt !== undefined ? { updatedAt, updatedBy } : {}) };
}
const T = (id, kind, deletedAt, deletedBy) => ({ id, kind, deletedAt, deletedBy });

// ── 케이스 1: 서로 다른 항목 동시 편집 — 양쪽 모두 유지 (합집합, 손실 0) ──
{
  const local = [ev('a', 'PC에서 수정', 2000, 'dev-pc'), ev('b', 'B 일정', 1500, 'dev-pc')];
  const remote = [ev('a', 'A 원본', 1000, 'dev-phone'), ev('c', '폰에서 추가', 1800, 'dev-phone')];
  const m = mergeSnapshot(
    { events: local, calendars: [], histories: {}, tombstones: [] },
    { events: remote, calendars: [], histories: {}, tombstones: [] }
  );
  const ids = m.events.map((e) => e.id).sort();
  check('C1 합집합 — a/b/c 모두 유지', ids.join(',') === 'a,b,c', ids.join(','));
  check('C1 a는 새로운 PC쪽 승', m.events.find((e) => e.id === 'a').title === 'PC에서 수정');
}

// ── 케이스 2: 같은 항목 — updatedAt이 큰 쪽 승 ──
{
  const local = [ev('x', '폰 수정 (더 새로움)', 3000, 'dev-phone')];
  const remote = [ev('x', 'PC 수정 (더 오래됨)', 2500, 'dev-pc')];
  const m = mergeSnapshot(
    { events: local, calendars: [], histories: {}, tombstones: [] },
    { events: remote, calendars: [], histories: {}, tombstones: [] }
  );
  check('C2 새 타임스탬프 승', m.events.length === 1 && m.events[0].title === '폰 수정 (더 새로움)');

  // 방향 뒤집어도 동일 승자 (교환律)
  const m2 = mergeSnapshot(
    { events: remote, calendars: [], histories: {}, tombstones: [] },
    { events: local, calendars: [], histories: {}, tombstones: [] }
  );
  check('C2 순서 바꿔도 같은 승자', m2.events[0].title === '폰 수정 (더 새로움)');
}

// ── 케이스 2-b: 타임스탬프 동률 — 기기 id 사전순 결정적 tiebreak ──
{
  const local = [ev('x', '스탬프 동률-피씨', 3000, 'dev-pc')];
  const remote = [ev('x', '스탬프 동률-폰', 3000, 'dev-phone')];
  const m1 = mergeSnapshot({ events: local, calendars: [], histories: {}, tombstones: [] },
                           { events: remote, calendars: [], histories: {}, tombstones: [] });
  const m2 = mergeSnapshot({ events: remote, calendars: [], histories: {}, tombstones: [] },
                           { events: local, calendars: [], histories: {}, tombstones: [] });
  // dev-pc < dev-phone 사전순 → dev-phone 승 (양방향 동일)
  check('C2-b 동률 tiebreak 결정적(피씨 기준)', m1.events[0].title === '스탬프 동률-폰');
  check('C2-b 동률 tiebreak 결정적(폰 기준)', m2.events[0].title === '스탬프 동률-폰');
}

// ── 케이스 3: 삭제 vs 수정 — 묘비 판정 ──
{
  // 3-a: 삭제가 더 새로움 → 제거 (부활 방지)
  const local = [ev('d', '삭제된 일정', 1000, 'dev-pc')];
  const remote = [];
  const tombs = [T('d', 'event', 2000, 'dev-phone')];
  const m = mergeSnapshot({ events: local, calendars: [], histories: {}, tombstones: [] },
                          { events: remote, calendars: [], histories: {}, tombstones: tombs });
  check('3-a 묘비가 새로우면 제거(부활 방지)', m.events.length === 0);
  check('3-a 묘비는 병합 결과에 보존(전파용)', m.tombstones.length === 1);

  // 3-b: 수정이 더 새로움 → 살아남음 (삭제 후 복원/재편집 케이스)
  const local2 = [ev('d', '삭제 후 다시 편집', 3000, 'dev-pc')];
  const m2 = mergeSnapshot({ events: local2, calendars: [], histories: {}, tombstones: [] },
                           { events: [], calendars: [], histories: {}, tombstones: [T('d', 'event', 2000, 'dev-phone')] });
  check('3-b 수정이 묘비보다 새로우면 생존', m2.events.length === 1 && m2.events[0].title === '삭제 후 다시 편집');
}

// ── 케이스 4: 레거시(스탬프 없는) 데이터 — 손실 없이 유지, 스탬프된 변경이 승 ──
{
  const legacyLocal = [{ id: 'old', title: '스탬프 없는 기존 일정', date: '2026-12-15', start: '08:00', end: '09:00',
    allDay: false, timezone: 'Asia/Seoul', repeat: '없음', reminder: '없음', calendarId: 'personal' }];
  const remote = [ev('old', '새 기기에서 편집', 1000, 'dev-phone')];
  const m = mergeSnapshot({ events: legacyLocal, calendars: [], histories: {}, tombstones: [] },
                          { events: remote, calendars: [], histories: {}, tombstones: [] });
  check('4 레거시 항목 유지(소실 0)', m.events.length === 1);
  check('4 스탬프된 변경이 레거시를 이김', m.events[0].title === '새 기기에서 편집');

  // 양쪽 모두 레거시 → 로컬 우선의 결정적 결과(합집합 유지)
  const legacyRemote = [{ ...legacyLocal[0], title: '원격 레거시' }];
  const m2 = mergeSnapshot({ events: legacyLocal, calendars: [], histories: {}, tombstones: [] },
                           { events: legacyRemote, calendars: [], histories: {}, tombstones: [] });
  check('4 양쪽 레거시 — 결정적 승자(로컬)', m2.events[0].title === '스탬프 없는 기존 일정');
}

// ── 케이스 5: 과거 기록·캘린더 병합 ──
{
  const m = mergeSnapshot(
    { events: [], calendars: [{ id: 'c1', name: '로컬 이름', members: 2, role: '소유자', updatedAt: 2000, updatedBy: 'dev-pc' }],
      histories: { '2026-12-14': [{ year: 2016, label: '10년 전', time: '종일', title: 'PC에서 추가', calendar: '개인' }] },
      tombstones: [] },
    { events: [], calendars: [{ id: 'c1', name: '폰 이름', members: 2, role: '소유자', updatedAt: 1000, updatedBy: 'dev-phone' }],
      histories: { '2026-12-14': [{ year: 2020, label: '6년 전', time: '종일', title: '폰에서 추가', calendar: '개인' }] },
      tombstones: [] }
  );
  check('5 캘린더 — 새 스탬프 승', m.calendars[0].name === '로컬 이름');
  check('5 과거 기록 — 날짜별 합집합(중복 제거)', m.histories['2026-12-14'].length === 2);
}

// ── 케이스 6: 묘비 합집합 — 같은 대상은 새 deletedAt 유지 ──
{
  const local = [T('e1', 'event', 1000, 'dev-pc'), T('e2', 'event', 500, 'dev-pc')];
  const remote = [T('e1', 'event', 2000, 'dev-phone')];
  const merged = mergeEvents([], [], local); // smoke
  const m = mergeSnapshot({ events: [], calendars: [], histories: {}, tombstones: local },
                          { events: [], calendars: [], histories: {}, tombstones: remote });
  check('6 묘비 합집합 — 2건(e1은 새 쪽)', m.tombstones.length === 2);
  check('6 e1 묘비는 새로운 쪽(2000) 유지', m.tombstones.find((t) => t.id === 'e1').deletedAt === 2000);
}

console.log(`\nSUMMARY: ${pass} PASS / ${fail} FAIL`);
process.exit(fail === 0 ? 0 : 1);
