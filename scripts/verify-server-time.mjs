#!/usr/bin/env node
// 서버 수신 시각 정규화 검증 — 기기 시계가 몇 시간씩 어긋나도 "나중에 서버에 도착한 편집"이 이기는지 실서버로 확인
// 실행: npm run verify:server-time   (실제 server/index.mjs를 임시 디렉터리에서 기동해 HTTP로 검증)
// 종료 코드: 전 PASS = 0, 하나라도 FAIL = 1
import { spawnSync, spawn } from 'node:child_process';
import { mkdtempSync, rmSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');
const PORT = 8791; // 테스트 전용 포트
const BASE = `http://127.0.0.1:${PORT}`;

// 1) 격리된 임시 디렉터리에서 서버 기동 (data.json 오염 방지)
const tmp = mkdtempSync(join(tmpdir(), 'tintol-servertime-'));
copyFileSync(join(ROOT, 'server', 'index.mjs'), join(tmp, 'index.mjs'));
const srv = spawn('node', ['index.mjs'], { cwd: tmp, env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' });

let pass = 0, fail = 0;
function check(name, cond, detail = '') {
  if (cond) { pass++; console.log(`  (PASS) ${name}`); }
  else { fail++; console.error(`  (FAIL) ${name}${detail ? ' — ' + detail : ''}`); }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 기기 시계 시뮬레이터 — 스탬프를 기기의 (틀린) 시계로 찍어 전송
const skewOf = { pc: 3 * 3600 * 1000, phone: -2 * 3600 * 1000 }; // PC +3시간, 폰 -2시간 오차
let seq = 0;
const ev = (id, title, deviceId) => ({
  id, title, date: '2026-12-15', start: '09:00', end: '10:00', allDay: false,
  timezone: 'Asia/Seoul', repeat: '없음', reminder: '없음', calendarId: 'personal',
  updatedAt: Date.now() + skewOf[deviceId], updatedBy: deviceId, // 기기 시계 그대로 — 서버가 정규화할 것
});

try {
  // 서버 기동 대기
  let up = false;
  for (let i = 0; i < 30 && !up; i++) {
    await sleep(200);
    up = await fetch(`${BASE}/data`).then((r) => r.status === 401).catch(() => false);
  }
  if (!up) throw new Error('서버 기동 실패');

  // ── 가입 (각각 다른 계정으로 개별 스냅샷 소유) ──
  const signup = async (email) => {
    const r = await fetch(`${BASE}/auth/signup`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'test-password-1' }) });
    const b = await r.json();
    if (!r.ok) throw new Error(b.error || '가입 실패');
    return b.token;
  };
  const put = (token, snap) => fetch(`${BASE}/data`, { method: 'PUT', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(snap) });
  const get = (token) => fetch(`${BASE}/data`, { headers: { Authorization: `Bearer ${token}` } }).then((r) => r.json());

  // ── 케이스 1: 기기 시계 오차와 무관하게 "나중에 도착한 편집"이 승리 ──
  // PC(+3h 오차)가 X를 먼저 push, 폰(-2h 오차)이 같은 일정 X를 나중에 push
  // 기기 시각만 보면 PC 스탬프(미래)가 폰보다 "새로워" 폰 편집이 져야 하지만,
  // 서버 정규화로 도착 순서대로 스탬프가 매겨지므로 나중에 도착한 폰 편집이 이겨야 함
  {
    const tA = await signup('skew-a@test.local'); // PC 편집자
    await put(tA, { events: [ev('x', 'PC에서 편집(시계 +3h, 먼저 도착)', 'pc')], calendars: [], histories: {}, tombstones: [] });
    await sleep(20); // 서버 스탬프 순서 보장용 최소 대기
    const tB = await signup('skew-b@test.local'); // 폰 편집자
    await put(tB, { events: [ev('x', '폰에서 편집(시계 -2h, 나중 도착)', 'phone')], calendars: [], histories: {}, tombstones: [] });

    const stored = await get(tB);
    const x = stored.events.find((e) => e.id === 'x');
    check('C1 나중에 도착한 편집이 승리(폰)', x && x.title === '폰에서 편집(시계 -2h, 나중 도착)', x?.title);
    check('C1 승자 스탬프는 서버 수신 시각(updatedBy=server)', x?.updatedBy === 'server', x?.updatedBy);
    check('C1 승자 스탬프가 서버 현재 시각과 일치(기기 시각 폐기 확인)', Math.abs(x.updatedAt - Date.now()) < 60_000, `diff=${Math.abs(x.updatedAt - Date.now())}ms`);
  }

  // ── 케이스 2: 변경 없는 항목은 스탬프 유지 (변경 없는데 새로 찍히면 병합이 깨짐) ──
  {
    const t = await signup('skew-c@test.local');
    await put(t, { events: [ev('u1', '변경 없는 일정', 'pc'), ev('u2', '변경 있는 일정', 'pc')], calendars: [], histories: {}, tombstones: [] });
    const before = (await get(t)).events.find((e) => e.id === 'u1').updatedAt;
    await sleep(20);
    await put(t, { events: [ev('u1', '변경 없는 일정', 'pc'), ev('u2', '변경 있음!', 'pc')], calendars: [], histories: {}, tombstones: [] }); // u1 동일 내용 재전송
    const after = (await get(t)).events;
    check('C2 변경 없는 항목 스탬프 보존', after.find((e) => e.id === 'u1').updatedAt === before,
      `before=${before} after=${after.find((e) => e.id === 'u1').updatedAt}`);
    check('C2 변경 있는 항목만 재스탬프', after.find((e) => e.id === 'u2').updatedAt > before);
  }

  // ── 케이스 3: 삭제 묘비 — 나중에 도착한 삭제가 수정을 이기고, 재시작 후에도 유지 ──
  {
    const t = await signup('skew-d@test.local');
    await put(t, { events: [ev('d1', '삭제될 일정', 'pc')], calendars: [], histories: {}, tombstones: [] });
    await sleep(20);
    // 폰(-2h 시계)이 나중에 삭제를 보고 → 묘비
    await put(t, { events: [], calendars: [], histories: {}, tombstones: [{ id: 'd1', kind: 'event', deletedAt: Date.now() + skewOf.phone, deletedBy: 'phone' }] });
    let stored = await get(t);
    check('C3 삭제 후 항목 제거', stored.events.length === 0);
    check('C3 묘비 스탬프가 서버 수신 시각으로 정규화', Math.abs(stored.tombstones.find((x) => x.id === 'd1').deletedAt - Date.now()) < 60_000,
      `diff=${Math.abs(stored.tombstones.find((x) => x.id === 'd1').deletedAt - Date.now())}ms`);
    // 재시작 후에도 유지 — 서버 프로세스 재기동 (토큰은 메모리라 재로그인 필요)
    srv.kill();
    await sleep(300);
    const srv2 = spawn('node', ['index.mjs'], { cwd: tmp, env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' });
    let up2 = false;
    for (let i = 0; i < 30 && !up2; i++) { await sleep(200); up2 = await fetch(`${BASE}/data`).then((r) => r.status === 401).catch(() => false); }
    const rl = await fetch(`${BASE}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'skew-d@test.local', password: 'test-password-1' }) });
    const t2 = (await rl.json()).token;
    stored = await get(t2);
    check('C3 서버 재시작 후에도 삭제 유지(부활 없음)', stored.events.length === 0 && stored.tombstones.length === 1);
    srv2.kill();
  }

  // ── 케이스 4: 클라이언트 병합과 조합 — 스탬프가 서버 도메인으로 통일된 뒤 로컬 병합해도 같은 승자 ──
  {
    // C3에서 서버를 재기동·종료했으므로 C4용으로 다시 기동
    const srv3 = spawn('node', ['index.mjs'], { cwd: tmp, env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' });
    try {
    let up3 = false;
    for (let i = 0; i < 30 && !up3; i++) { await sleep(200); up3 = await fetch(`${BASE}/data`).then((r) => r.status === 401).catch(() => false); }
    if (!up3) throw new Error('C4 서버 기동 실패');
    // 서버가 정규화해 저장한 두 버전을 로컬 병합기로 다시 승부 → 도착 순서 승자 유지
    const t = await signup('skew-e@test.local');
    await put(t, { events: [ev('m', '먼저 도착', 'pc')], calendars: [], histories: {}, tombstones: [] });
    await sleep(20);
    await put(t, { events: [ev('m', '나중 도착', 'phone')], calendars: [], histories: {}, tombstones: [] });
    const stored = await get(t);
    const tmpC = mkdtempSync(join(tmpdir(), 'tintol-mergecheck-'));
    const cc = spawnSync('npx', ['tsc', 'lib/sync-merge.ts', 'lib/types.ts', '--outDir', tmpC, '--module', 'commonjs', '--target', 'es2020', '--esModuleInterop', '--skipLibCheck', '--ignoreConfig'], { cwd: ROOT, encoding: 'utf8' });
    if (cc.status !== 0) throw new Error(cc.stderr || 'tsc 실패');
    const { createRequire } = await import('node:module');
    const req = createRequire(import.meta.url);
    const { mergeEvents } = req(join(tmpC, 'sync-merge.js'));
    const merged = mergeEvents([stored.events[0]], [], []); // 서버 저장본(나중 도착)이 로컬에 있고 원격은 빈 경우
    check('C4 병합기가 서버 정규화 스탬프를 그대로 존중', merged[0].title === '나중 도착', merged[0]?.title);
    rmSync(tmpC, { recursive: true, force: true });
    } finally {
      srv3.kill();
    }
  }
} catch (e) {
  fail++;
  console.error('  (FAIL) 테스트 실행 오류:', e.message);
} finally {
  try { srv.kill(); } catch { /* 이미 종료 */ }
  rmSync(tmp, { recursive: true, force: true });
}

console.log(`\nSUMMARY: ${pass} PASS / ${fail} FAIL`);
process.exit(fail === 0 ? 0 : 1);
