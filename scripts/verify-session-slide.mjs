#!/usr/bin/env node
// 슬라이딩 세션 만료 검증 — 인증 요청(앱 실행 시 시작 pull 포함)마다 만료가 연장되고, 재시작 후에도 유지되는지 실서버로 확인
// 실행: npm run verify:session-slide   (실제 server/index.mjs를 임시 디렉터리에서 기동·재기동하며 검증)
// 종료 코드: 전 PASS = 0, 하나라도 FAIL = 1
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');
const PORT = 8793; // 테스트 전용 포트
const BASE = `http://127.0.0.1:${PORT}`;
const DAY = 24 * 60 * 60 * 1000;

const tmp = mkdtempSync(join(tmpdir(), 'tintol-slide-'));
copyFileSync(join(ROOT, 'server', 'index.mjs'), join(tmp, 'index.mjs'));
const DATA = join(tmp, 'data.json');
let srv;
const startServer = () => spawn('node', ['index.mjs'], { cwd: tmp, env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' });
const waitUp = async () => {
  for (let i = 0; i < 30; i++) {
    await new Promise((r) => setTimeout(r, 200));
    if (await fetch(`${BASE}/data`).then((r) => r.status === 401).catch(() => false)) return true;
  }
  return false;
};
const stopServer = async () => { try { srv.kill(); } catch { /* 종료 */ } await new Promise((r) => setTimeout(r, 300)); };

let pass = 0, fail = 0;
const check = (name, cond, detail = '') => {
  if (cond) { pass++; console.log(`  (PASS) ${name}`); }
  else { fail++; console.error(`  (FAIL) ${name}${detail ? ' — ' + detail : ''}`); }
};
const call = (token) => fetch(`${BASE}/data`, { headers: { Authorization: `Bearer ${token}` } });
const readSessions = () => JSON.parse(readFileSync(DATA, 'utf8')).sessions;
const writeSessions = (sessions) => {
  const doc = JSON.parse(readFileSync(DATA, 'utf8'));
  doc.sessions = sessions;
  writeFileSync(DATA, JSON.stringify(doc));
};

try {
  srv = startServer();
  if (!(await waitUp())) throw new Error('서버 기동 실패');

  // 가입 → 토큰 발급 (expiresAt = 지금 + 30일)
  const r = await fetch(`${BASE}/auth/signup`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'slide@test.local', password: 'test-password-1' }) });
  const { token } = await r.json();
  if (!token) throw new Error('토큰 발급 실패');
  const [tokenHash] = Object.keys(readSessions());

  // ── S-A: 시간 경과 시뮬레이션 — 남은 수명 2시간으로 만든 뒤 인증 요청 1회 ──
  await stopServer();
  const sessions1 = readSessions();
  sessions1[tokenHash].expiresAt = Date.now() + 2 * 60 * 60 * 1000; // 비활성으로 28일 지나 남은 수명 2시간인 상태
  writeSessions(sessions1);
  srv = startServer();
  if (!(await waitUp())) throw new Error('재기동 실패');
  const okA = await call(token); // 앱 실행 시 시작 pull(pullAll)이 이 경로를 지난다
  check('A1 남은 수명 2시간 상태에서 인증 요청 200', okA.status === 200, `status=${okA.status}`);
  const afterSlide = readSessions()[tokenHash].expiresAt;
  check('A2 만료가 연장됨(expiresAt ≈ 지금+30일)', afterSlide > Date.now() + 29 * DAY, `remaining=${Math.round((afterSlide - Date.now()) / DAY)}일`);

  // ── S-B: 연장된 만료가 재시작 후에도 유지 ──
  await stopServer();
  srv = startServer();
  if (!(await waitUp())) throw new Error('재기동 실패');
  const okB = await call(token);
  check('B1 재시작 후 연장된 만료 유지(200)', okB.status === 200, `status=${okB.status}`);
  check('B2 data.json의 만료 기록도 연장본 유지', readSessions()[tokenHash].expiresAt === afterSlide);

  // ── S-C: 절대 상한 — absLimitAt이 지났으면 연장되지 않음 ──
  await stopServer();
  const sessions2 = readSessions();
  sessions2[tokenHash].absLimitAt = Date.now() - 1000; // 1년 상한 도달 시뮬레이션
  sessions2[tokenHash].expiresAt = Date.now() + 2 * 60 * 60 * 1000; // 남은 수명 2시간
  writeSessions(sessions2);
  srv = startServer();
  if (!(await waitUp())) throw new Error('재기동 실패');
  const okC = await call(token);
  check('C1 상한 도달해도 기존 만료까지는 200(즉시 차단 아님)', okC.status === 200, `status=${okC.status}`);
  check('C2 절대 상한 도달 시 연장되지 않음(expiresAt 불변)', readSessions()[tokenHash].expiresAt === sessions2[tokenHash].expiresAt);

  // ── S-D: 유휴 만료 — 남은 수명이 지나면 401 + 세션 삭제 ──
  await stopServer();
  const sessions3 = readSessions();
  sessions3[tokenHash].expiresAt = Date.now() - 1000; // 만료 시점 경과
  writeSessions(sessions3);
  srv = startServer();
  if (!(await waitUp())) throw new Error('재기동 실패');
  const expired = await call(token);
  check('D1 만료 세션 401', expired.status === 401, `status=${expired.status}`);
  check('D2 만료 세션은 data.json에서 제거', !(tokenHash in readSessions()));
} catch (e) {
  fail++;
  console.error('  (FAIL) 테스트 실행 오류:', e.message);
} finally {
  try { srv.kill(); } catch { /* 이미 종료 */ }
  rmSync(tmp, { recursive: true, force: true });
}

console.log(`\nSUMMARY: ${pass} PASS / ${fail} FAIL`);
process.exit(fail === 0 ? 0 : 1);
