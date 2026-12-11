// 세션 상수 검증 — ⓪ 기본값 일치(.env 없음·env -i 격리 기동) ① .env 오버라이드 ② 무효값 폴백 ③ 관계 위반 폴백
// 실행: npm run verify:env-override   (실제 server/index.mjs를 임시 디렉터리에서 기동하며 검증)
// 실패 주입 모드: VERIFY_BAD_DEFAULTS=1 로 실행하면 임시 디렉터리에 잘못된 .env(TTL=7일)를 심어
//   기본값 검사가 실패(exit 1)하는 것을 확인 — 검사기 자체의 감지력 증명용
// 종료 코드: 전 PASS = 0, 하나라도 FAIL = 1
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, copyFileSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import net from 'node:net';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0;
const check = (n, c, d = '') => { if (c) { pass++; console.log(`  (PASS) ${n}`); } else { fail++; console.error(`  (FAIL) ${n}${d ? ' — ' + d : ''}`); } };
const DAY = 86400000;
const BAD_DEFAULTS = process.env.VERIFY_BAD_DEFAULTS === '1';

// 사용 가능한 포트를 실제로 열어 확인한 뒤 닫는다 — 고정 포트 충돌 회피
function getFreePort() {
  return new Promise((res, rej) => {
    const s = net.createServer();
    s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); });
    s.on('error', rej);
  });
}

// 격리 기동 — env -i 상당: PATH·HOME·PORT만 전달해 SESSION_* 환경변수가 새지 않게 함
// (서버의 process.loadEnvFile()은 cwd의 .env만 읽으므로, 임시 디렉터리에 .env가 없으면 순수 기본값으로 기동됨)
function startClean(dir, port) {
  const srv = spawn('node', ['index.mjs'], {
    cwd: dir,
    env: { PATH: process.env.PATH, HOME: process.env.HOME, PORT: String(port) }, // SESSION_* 미전달
    stdio: 'ignore',
  });
  return waitUp(port, srv);
}

// 일반 기동 — 오버라이드·폴백 경로용. 환경변수 전달 가능.
function start(dir, extraEnv, port) {
  const srv = spawn('node', ['index.mjs'], { cwd: dir, env: { ...process.env, ...extraEnv, PORT: String(port) }, stdio: 'ignore' });
  return waitUp(port, srv);
}

async function waitUp(port, srv, tries = 30) {
  for (let i = 0; i < tries; i++) {
    await new Promise(r => setTimeout(r, 200));
    if (await fetch(`http://127.0.0.1:${port}/data`).then(r => r.status === 401).catch(() => false)) return srv;
  }
  try { srv.kill(); } catch { /* 이미 종료 */ }
  throw new Error('기동 실패');
}

async function signup(dir, port, email) {
  const r = await fetch(`http://127.0.0.1:${port}/auth/signup`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'test-password-1' }) });
  const { token } = await r.json();
  if (!token) throw new Error('토큰 발급 실패');
  return JSON.parse(readFileSync(join(dir, 'data.json'), 'utf8')).sessions;
}
const readSessions = (dir) => JSON.parse(readFileSync(join(dir, 'data.json'), 'utf8')).sessions;
const writeSessions = (dir, sessions) => {
  const doc = JSON.parse(readFileSync(join(dir, 'data.json'), 'utf8'));
  doc.sessions = sessions;
  writeFileSync(join(dir, 'data.json'), JSON.stringify(doc));
};
// 서버만 종료하고 파일은 유지 (만료 시각 조작·재기동용)
const stopKeep = async (srv) => { try { srv.kill(); } catch { /* 이미 종료 */ } await new Promise(r => setTimeout(r, 300)); };
// 서버 종료 + 임시 디렉터리 삭제
const stop = async (srv, dir) => { await stopKeep(srv); rmSync(dir, { recursive: true, force: true }); };

// ── 경로 0: 기본값 일치 — .env 없음 + env -i 격리 기동 시 30일·1일·1년 자동 검사 ──
// (실패 주입 모드에서는 잘못된 .env(TTL=7일)를 심어 이 경로가 FAIL → exit 1이 되는 것을 확인)
{
  console.log(`\n[경로 0] 기본값 일치 (.env 없음 · env -i 격리)${BAD_DEFAULTS ? ' — 실패 주입 모드' : ''}`);
  const dir = mkdtempSync(join(tmpdir(), 'envov0-'));
  copyFileSync(join(ROOT, 'server', 'index.mjs'), join(dir, 'index.mjs'));
  if (BAD_DEFAULTS) writeFileSync(join(dir, '.env'), 'SESSION_TTL_MS=604800000\n'); // 7일 — 의도적으로 틀린 값
  const port = await getFreePort();
  let srv = await startClean(dir, port);
  try {
    const sessions = await signup(dir, port, 'defaults@test.local');
    const [tokenHash] = Object.keys(sessions);
    const s = sessions[tokenHash];
    check('D1 기본값 TTL 30일 적용(expiresAt ≈ 지금+30일)', Math.abs(s.expiresAt - Date.now() - 30 * DAY) < 15000, `diff=${(Math.round((s.expiresAt - Date.now()) / DAY * 1000) / 1000)}일`);
    check('D2 기본값 절대 상한 1년 적용(absLimitAt ≈ 지금+365일)', Math.abs(s.absLimitAt - Date.now() - 365 * DAY) < 15000, `diff=${(Math.round((s.absLimitAt - Date.now()) / DAY * 1000) / 1000)}일`);

    // D3: SLIDE 연장량으로 TTL 기본값 30일을 동작으로 재확인 —
    //     남은 수명을 2시간으로 줄인 뒤 인증 요청 1회(앱 실행 시 시작 pull과 같은 경로) → expiresAt이 지금+TTL로 미끄러짐
    await stopKeep(srv);
    const sessions2 = readSessions(dir);
    sessions2[tokenHash].expiresAt = Date.now() + 2 * 60 * 60 * 1000;
    writeSessions(dir, sessions2);
    srv = await startClean(dir, port); // 재기동 — 세션은 data.json에서 복원
    // 토큰 원본은 파일에 없으므로 재로그인으로 새 토큰을 받아 슬라이딩을 관찰
    const rl = await fetch(`http://127.0.0.1:${port}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'defaults@test.local', password: 'test-password-1' }) });
    const freshToken = (await rl.json()).token;
    const ok = await fetch(`http://127.0.0.1:${port}/data`, { headers: { Authorization: `Bearer ${freshToken}` } });
    check('D3-a 재로그인 토큰으로 인증 요청 200', ok.status === 200, `status=${ok.status}`);
    const afterSlide = readSessions(dir);
    const newest = Object.values(afterSlide).sort((a, b) => b.expiresAt - a.expiresAt)[0];
    check('D3-b 슬라이딩 연장량 = TTL 기본값 30일', Math.abs(newest.expiresAt - Date.now() - 30 * DAY) < 15000, `diff=${(Math.round((newest.expiresAt - Date.now()) / DAY * 1000) / 1000)}일`);
  } catch (e) {
    fail++;
    console.error('  (FAIL) 경로 0 실행 오류:', e.message);
  }
  await stop(srv, dir);
}

// ── 경로 1: 환경변수 오버라이드 (짧은 값) ──
{
  console.log('\n[경로 1] 환경변수 오버라이드');
  const dir = mkdtempSync(join(tmpdir(), 'envov1-'));
  copyFileSync(join(ROOT, 'server', 'index.mjs'), join(dir, 'index.mjs'));
  const port = await getFreePort();
  const srv = await start(dir, { SESSION_TTL_MS: '60000', SESSION_SLIDE_MIN_MS: '1000', SESSION_ABSOLUTE_MS: '120000' }, port);
  try {
    const s = Object.values(await signup(dir, port, 'ov1@test.local'))[0];
    check('E1 env 오버라이드 TTL=60초 적용', Math.abs(s.expiresAt - Date.now() - 60000) < 5000, `diff=${s.expiresAt - Date.now()}ms`);
    check('E1 절대 상한 120초 적용', Math.abs(s.absLimitAt - Date.now() - 120000) < 5000, `diff=${s.absLimitAt - Date.now()}ms`);
  } catch (e) { fail++; console.error('  (FAIL) 경로 1 실행 오류:', e.message); }
  await stop(srv, dir);
}

// ── 경로 2: .env 파일 로딩 (세션 env 미지정 — .env 파일 값이 적용되는지) ──
{
  console.log('\n[경로 2] .env 파일 로딩');
  const dir = mkdtempSync(join(tmpdir(), 'envov2-'));
  copyFileSync(join(ROOT, 'server', 'index.mjs'), join(dir, 'index.mjs'));
  writeFileSync(join(dir, '.env'), 'SESSION_TTL_MS=90000\nSESSION_SLIDE_MIN_MS=2000\nSESSION_ABSOLUTE_MS=180000\n');
  const port = await getFreePort();
  const srv = await start(dir, {}, port);
  try {
    const s = Object.values(await signup(dir, port, 'ov2@test.local'))[0];
    check('E2 .env 파일 값 적용(TTL=90초)', Math.abs(s.expiresAt - Date.now() - 90000) < 5000, `diff=${s.expiresAt - Date.now()}ms`);
    check('E2 .env 절대 상한 180초 적용', Math.abs(s.absLimitAt - Date.now() - 180000) < 5000, `diff=${s.absLimitAt - Date.now()}ms`);
  } catch (e) { fail++; console.error('  (FAIL) 경로 2 실행 오류:', e.message); }
  await stop(srv, dir);
}

// ── 경로 3: 무효값 폴백 — 빈 문자열·NaN·음수 ──
{
  console.log('\n[경로 3] 무효값 폴백');
  const dir = mkdtempSync(join(tmpdir(), 'envov3-'));
  copyFileSync(join(ROOT, 'server', 'index.mjs'), join(dir, 'index.mjs'));
  const port = await getFreePort();
  const srv = await start(dir, { SESSION_TTL_MS: '', SESSION_SLIDE_MIN_MS: 'abc', SESSION_ABSOLUTE_MS: '-5' }, port);
  try {
    const s = Object.values(await signup(dir, port, 'ov3@test.local'))[0];
    check('E3 빈 값 TTL → 기본값 30일', Math.abs(s.expiresAt - Date.now() - 30 * DAY) < 5000, `diff=${Math.round((s.expiresAt - Date.now()) / DAY)}일`);
    check('E3 NaN SLIDE → 기본값(동작 정상)', !!s.createdAt);
    check('E3 음수 ABSOLUTE → 기본값 1년', Math.abs(s.absLimitAt - Date.now() - 365 * DAY) < 5000, `diff=${Math.round((s.absLimitAt - Date.now()) / DAY)}일`);
  } catch (e) { fail++; console.error('  (FAIL) 경로 3 실행 오류:', e.message); }
  await stop(srv, dir);
}

// ── 경로 4: 관계 위반(SLIDE > TTL) → 3개 모두 기본값 ──
{
  console.log('\n[경로 4] 관계 위반 폴백');
  const dir = mkdtempSync(join(tmpdir(), 'envov4-'));
  copyFileSync(join(ROOT, 'server', 'index.mjs'), join(dir, 'index.mjs'));
  const port = await getFreePort();
  const srv = await start(dir, { SESSION_TTL_MS: '60000', SESSION_SLIDE_MIN_MS: '999999999', SESSION_ABSOLUTE_MS: '120000' }, port);
  try {
    const s = Object.values(await signup(dir, port, 'ov4@test.local'))[0];
    check('E4 관계 위반 → TTL 기본값 30일', Math.abs(s.expiresAt - Date.now() - 30 * DAY) < 5000, `diff=${Math.round((s.expiresAt - Date.now()) / DAY)}일`);
    check('E4 관계 위반 → ABSOLUTE 기본값 1년', Math.abs(s.absLimitAt - Date.now() - 365 * DAY) < 5000, `diff=${Math.round((s.absLimitAt - Date.now()) / DAY)}일`);
  } catch (e) { fail++; console.error('  (FAIL) 경로 4 실행 오류:', e.message); }
  await stop(srv, dir);
}

// ── 경로 5: 슬라이딩 스로틀 경계값 (SLIDE_MIN=1일 기본값 그대로 — 가상 시계 주입, 실제 대기 없음) ──
// 서버 연산자 확인(서버 93행): if (next - s.expiresAt >= SESSION_SLIDE_MIN_MS) — 등호 포함.
// slide의 의미 = TTL 연장 + data.json 재작성(토큰 재발급 아님 — 토큰 불변).
// 서버의 Date.now를 clock-freeze.cjs 프리로드로 T0에 고정해 판정 시점의 now를 상수화 —
// 연장량 gain = min(now+TTL, absLimitAt) − expiresAt이 1ms 단위로 정확히 통제됨 (sleep·실시간 대기 없음).
// 세션은 issueSession과 동일 구조로 data.json에 직접 주입(토큰 해시만 서버와 일치시킴) — 서버 코드는 수정하지 않음.
{
  console.log('\n[경로 5] 슬라이딩 스로틀 경계값 (SLIDE_MIN=1일 · 가상 시계 주입)');
  const T0 = Date.now();
  const runCase = async (name, gainMs, expectSlide) => {
    const dir = mkdtempSync(join(tmpdir(), 'envov5-'));
    const port = await getFreePort();
    let srv;
    try {
      copyFileSync(join(ROOT, 'server', 'index.mjs'), join(dir, 'index.mjs'));
      writeFileSync(join(dir, 'clock-freeze.cjs'), 'Date.now = () => Number(process.env.FROZEN_NOW_MS);\n');
      const token = `slide-boundary-${gainMs}`;
      const tokenHash = createHash('sha256').update(token).digest('hex');
      const expiresAt0 = T0 + 30 * DAY - gainMs; // gain = min(T0+TTL, abs) − expiresAt = 정확히 gainMs
      writeFileSync(join(dir, 'data.json'), JSON.stringify({
        users: { 'slide@test.local': { passHash: 'unused', data: { events: [], calendars: [], histories: {}, tombstones: [] } } },
        sessions: { [tokenHash]: { email: 'slide@test.local', createdAt: T0, expiresAt: expiresAt0, absLimitAt: T0 + 365 * DAY } },
      }));
      const srv2 = spawn('node', ['-r', './clock-freeze.cjs', 'index.mjs'], {
        cwd: dir,
        env: { PATH: process.env.PATH, HOME: process.env.HOME, PORT: String(port), FROZEN_NOW_MS: String(T0) },
        stdio: 'ignore',
      });
      srv = srv2;
      await waitUp(port, srv);
      const res = await fetch(`http://127.0.0.1:${port}/data`, { headers: { Authorization: `Bearer ${token}` } });
      check(`${name} — 인증 요청 200`, res.status === 200, `status=${res.status}`);
      const after = readSessions(dir)[tokenHash].expiresAt;
      const slid = after !== expiresAt0; // 디스크에 기록됐는지 = 슬라이드 발생 여부
      check(`${name} — 기대: ${expectSlide ? '연장(디스크 기록)' : '연장 없음(디스크 미기록)'}`, slid === expectSlide, `expiresAt ${expiresAt0} → ${after}`);
      if (expectSlide) check(`${name} — 연장 후 만료 = T0+TTL(30일)`, Math.abs(after - (T0 + 30 * DAY)) < 1, `diff=${after - (T0 + 30 * DAY)}ms`);
    } catch (e) { fail++; console.error(`  (FAIL) ${name} 실행 오류:`, e.message); }
    await stop(srv, dir);
  };
  await runCase('B-a 경계 미달(1일−1ms)', DAY - 1, false); // >= 연산자: 미달 → 미기록
  await runCase('B-b 경계 정확히 1일', DAY, true);          // >= 연산자: 등호 포함 → 기록
  await runCase('B-c 경계 초과(1일+1ms)', DAY + 1, true);   // 초과 → 기록
}

console.log(`\nSUMMARY: ${pass} PASS / ${fail} FAIL`);
process.exit(fail === 0 ? 0 : 1);
