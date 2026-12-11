#!/usr/bin/env node
// 세션 영속 검증 — 서버 재시작 후에도 같은 토큰으로 재로그인 없이 200, 원본 토큰은 data.json에 부재
// 실행: npm run verify:session-persist   (실제 server/index.mjs를 임시 디렉터리에서 기동·재기동하며 검증)
// 종료 코드: 전 PASS = 0, 하나라도 FAIL = 1
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, copyFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');
const PORT = 8792;
const BASE = `http://127.0.0.1:${PORT}`;

const tmp = mkdtempSync(join(tmpdir(), 'tintol-session-'));
copyFileSync(join(ROOT, 'server', 'index.mjs'), join(tmp, 'index.mjs'));
const startServer = () => spawn('node', ['index.mjs'], { cwd: tmp, env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' });
const waitUp = async () => {
  for (let i = 0; i < 30; i++) {
    await new Promise((r) => setTimeout(r, 200));
    if (await fetch(`${BASE}/data`).then((r) => r.status === 401).catch(() => false)) return true;
  }
  return false;
};

let pass = 0, fail = 0;
const check = (name, cond, detail = '') => {
  if (cond) { pass++; console.log(`  (PASS) ${name}`); }
  else { fail++; console.error(`  (FAIL) ${name}${detail ? ' — ' + detail : ''}`); }
};

let srv = startServer();
try {
  if (!(await waitUp())) throw new Error('서버 기동 실패');

  // 가입 → 토큰 발급
  const r = await fetch(`${BASE}/auth/signup`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'persist@test.local', password: 'test-password-1' }) });
  const { token } = await r.json();
  if (!token) throw new Error('토큰 발급 실패');

  // 세션 저장 파일에 원본 토큰 부재 확인 (해시만 저장)
  const raw = readFileSync(join(tmp, 'data.json'), 'utf8');
  check('S1 data.json에 원본 토큰 부재(해시만 저장)', !raw.includes(token));
  check('S1 sessions 키에 해시 레코드 존재', raw.includes('"sessions"') && raw.length > token.length);

  // ── 재시작 ──
  srv.kill();
  await new Promise((r2) => setTimeout(r2, 300));
  srv = startServer();
  if (!(await waitUp())) throw new Error('재기동 실패');

  // 재로그인 없이 같은 토큰으로 인증 엔드포인트 호출 → 200
  const after = await fetch(`${BASE}/data`, { headers: { Authorization: `Bearer ${token}` } });
  check('S2 재시작 후 같은 토큰으로 200(재로그인 불필요)', after.status === 200, `status=${after.status}`);

  // 유효하지 않은 토큰 → 401
  const bad = await fetch(`${BASE}/data`, { headers: { Authorization: `Bearer deadbeef` } });
  check('S3 무효 토큰 401', bad.status === 401, `status=${bad.status}`);

  // 만료 강제 — data.json의 expiresAt을 과거로 바꾸고 재기동 후 401 기대
  srv.kill();
  await new Promise((r2) => setTimeout(r2, 300));
  const doc = JSON.parse(readFileSync(join(tmp, 'data.json'), 'utf8'));
  for (const s of Object.values(doc.sessions)) s.expiresAt = Date.now() - 1000;
  const { writeFileSync } = await import('node:fs');
  writeFileSync(join(tmp, 'data.json'), JSON.stringify(doc));
  srv = startServer();
  if (!(await waitUp())) throw new Error('재기동 실패');
  const expired = await fetch(`${BASE}/data`, { headers: { Authorization: `Bearer ${token}` } });
  check('S4 만료 토큰 401', expired.status === 401, `status=${expired.status}`);

  // 계정 삭제 → 세션 무효화 확인
  const rl = await fetch(`${BASE}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'persist@test.local', password: 'test-password-1' }) });
  const t2 = (await rl.json()).token;
  const del = await fetch(`${BASE}/account`, { method: 'DELETE', headers: { Authorization: `Bearer ${t2}` } });
  check('S5 계정 삭제 200', del.status === 200, `status=${del.status}`);
  const gone = await fetch(`${BASE}/data`, { headers: { Authorization: `Bearer ${t2}` } });
  check('S5 삭제 후 토큰 무효(401)', gone.status === 401, `status=${gone.status}`);
} catch (e) {
  fail++;
  console.error('  (FAIL) 테스트 실행 오류:', e.message);
} finally {
  try { srv.kill(); } catch { /* 이미 종료 */ }
  rmSync(tmp, { recursive: true, force: true });
}

console.log(`\nSUMMARY: ${pass} PASS / ${fail} FAIL`);
process.exit(fail === 0 ? 0 : 1);
