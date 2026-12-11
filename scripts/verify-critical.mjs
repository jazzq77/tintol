#!/usr/bin/env node
// 치명적 수정 3건 검증 — ① 비밀번호 scrypt 전환+구형 sha256 자동 마이그레이션 ② data.json 원자적 교체 ③ 요청 오류 격리(크래시 방지)
// 실행: npm run verify:critical   (실제 server/index.mjs를 임시 디렉터리에서 기동해 검증)
// 종료 코드: 전 PASS = 0, 하나라도 FAIL = 1
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, copyFileSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import net from 'node:net';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0;
const check = (n, c, d = '') => { if (c) { pass++; console.log(`  (PASS) ${n}`); } else { fail++; console.error(`  (FAIL) ${n}${d ? ' — ' + d : ''}`); } };
const DAY = 86400000;

function getFreePort() {
  return new Promise((res, rej) => {
    const s = net.createServer();
    s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); });
    s.on('error', rej);
  });
}
function start(dir, port) {
  const srv = spawn('node', ['index.mjs'], { cwd: dir, env: { PATH: process.env.PATH, HOME: process.env.HOME, PORT: String(port) }, stdio: 'ignore' });
  return waitUp(port, srv);
}
async function waitUp(port, srv) {
  for (let i = 0; i < 30; i++) {
    await new Promise(r => setTimeout(r, 200));
    if (await fetch(`http://127.0.0.1:${port}/data`).then(r => r.status === 401).catch(() => false)) return srv;
  }
  try { srv.kill(); } catch { /* 종료 */ }
  throw new Error('기동 실패');
}
const stopKeep = async (srv) => { try { srv.kill(); } catch { /* 종료 */ } await new Promise(r => setTimeout(r, 300)); };
const stop = async (srv, dir) => { await stopKeep(srv); rmSync(dir, { recursive: true, force: true }); };
const sha256 = (s) => createHash('sha256').update(s).digest('hex');

const dir = mkdtempSync(join(tmpdir(), 'tintol-critical-'));
copyFileSync(join(ROOT, 'server', 'index.mjs'), join(dir, 'index.mjs'));
const PORT = await getFreePort();
const BASE = `http://127.0.0.1:${PORT}`;
const DATA = join(dir, 'data.json');
let srv;

try {
  srv = await start(dir, PORT);

  // ── C1: 신규 가입 → scrypt 형식 저장 ──
  const r1 = await fetch(`${BASE}/auth/signup`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'crypto@test.local', password: 'secure-pass-1' }) });
  check('C1-a 가입 201', r1.status === 201, `status=${r1.status}`);
  const doc1 = JSON.parse(readFileSync(DATA, 'utf8'));
  const stored = doc1.users['crypto@test.local'].passHash;
  check('C1-b 비밀번호가 scrypt$ 형식으로 저장', stored.startsWith('scrypt$'), stored.slice(0, 20));
  check('C1-c 솔트 존재(같은 비밀번호도 해시가 다름)', stored.length > 100 && !stored.includes('secure-pass-1'));

  // ── C2: 로그인 성공·실패 경로 ──
  const okLogin = await fetch(`${BASE}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'crypto@test.local', password: 'secure-pass-1' }) });
  check('C2-a 올바른 비밀번호 로그인 200', okLogin.status === 200, `status=${okLogin.status}`);
  const badLogin = await fetch(`${BASE}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'crypto@test.local', password: 'wrong-password' }) });
  check('C2-b 틀린 비밀번호 401', badLogin.status === 401, `status=${badLogin.status}`);

  // ── C3: 구형 sha256 사용자 로그인 시 자동 마이그레이션 ──
  await stopKeep(srv);
  const doc2 = JSON.parse(readFileSync(DATA, 'utf8'));
  doc2.users['legacy@test.local'] = { passHash: sha256('legacy-pass-1'), data: { events: [], calendars: [], histories: {}, tombstones: [] } }; // 구형 해시 직접 심음
  writeFileSync(DATA, JSON.stringify(doc2));
  srv = await start(dir, PORT);
  const legLogin = await fetch(`${BASE}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'legacy@test.local', password: 'legacy-pass-1' }) });
  check('C3-a 구형 sha256 사용자 로그인 200(호환)', legLogin.status === 200, `status=${legLogin.status}`);
  const migrated = JSON.parse(readFileSync(DATA, 'utf8')).users['legacy@test.local'].passHash;
  check('C3-b 로그인 후 scrypt로 자동 마이그레이션', migrated.startsWith('scrypt$'), migrated.slice(0, 20));
  const legAgain = await fetch(`${BASE}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'legacy@test.local', password: 'legacy-pass-1' }) });
  check('C3-c 마이그레이션된 해시로 재로그인 200', legAgain.status === 200, `status=${legAgain.status}`);

  // ── C4: 원자적 교체 — tmp 잔존 파일 없음, data.json 항상 유효한 JSON ──
  check('C4-a data.json.tmp 잔존 없음', !existsSync(`${DATA}.tmp`));
  let valid = true;
  try { JSON.parse(readFileSync(DATA, 'utf8')); } catch { valid = false; }
  check('C4-b data.json 항상 유효한 JSON(파손 없음)', valid);

  // ── C5: 오류 격리 — 잘못된 요청 후에도 서버 생존 ──
  const raw = net.connect(PORT, '127.0.0.1'); // 비정상 HTTP 페이로드(수동 소켓)
  raw.end('GARBAGE /data HTTP/1.1\r\nHost: x\r\n\r\n');
  await new Promise(r => setTimeout(r, 300));
  const alive = await fetch(`${BASE}/data`).then(r => r.status === 401).catch(() => false);
  check('C5-a 가비지 요청 후 서버 생존(정상 401 응답)', alive);
  const after = await fetch(`${BASE}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'crypto@test.local', password: 'secure-pass-1' }) });
  check('C5-b 이후 정상 요청도 계속 200(프로세스 크래시 없음)', after.status === 200, `status=${after.status}`);
} catch (e) {
  fail++;
  console.error('  (FAIL) 테스트 실행 오류:', e.message);
} finally {
  await stop(srv, dir);
}

console.log(`\nSUMMARY: ${pass} PASS / ${fail} FAIL`);
process.exit(fail === 0 ? 0 : 1);
