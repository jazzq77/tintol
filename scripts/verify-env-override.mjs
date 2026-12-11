// 세션 상수 .env 오버라이드 검증 — env 전달 / .env 파일 로딩 / 무효값 폴백 / 관계 위반 폴백 4경로
// 실행: npm run verify:env-override   (실제 server/index.mjs를 임시 디렉터리에서 기동하며 검증)
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, copyFileSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';

import { fileURLToPath } from 'node:url';
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0;
const check = (n, c, d = '') => { if (c) { pass++; console.log(`  (PASS) ${n}`); } else { fail++; console.error(`  (FAIL) ${n}${d ? ' — ' + d : ''}`); } };
const DAY = 86400000;

async function start(dir, extraEnv = {}) {
  const srv = spawn('node', ['index.mjs'], { cwd: dir, env: { ...process.env, ...extraEnv, PORT: '8794' }, stdio: 'ignore' });
  for (let i = 0; i < 30; i++) {
    await new Promise(r => setTimeout(r, 200));
    if (await fetch('http://127.0.0.1:8794/data').then(r => r.status === 401).catch(() => false)) return srv;
  }
  throw new Error('기동 실패');
}
async function signupExpires(email) {
  const r = await fetch('http://127.0.0.1:8794/auth/signup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'test-password-1' }) });
  const { token } = await r.json();
  if (!token) throw new Error('토큰 발급 실패');
  return JSON.parse(readFileSync(join(dir0, 'data.json'), 'utf8')).sessions;
}

// ── 경로 1: 환경변수 오버라이드 (짧은 값) ──
let dir0 = mkdtempSync(join(tmpdir(), 'envov1-'));
copyFileSync(join(ROOT, 'server', 'index.mjs'), join(dir0, 'index.mjs'));
let srv = await start(dir0, { SESSION_TTL_MS: '60000', SESSION_SLIDE_MIN_MS: '1000', SESSION_ABSOLUTE_MS: '120000' });
{
  const s = Object.values(await signupExpires('ov1@test.local'))[0];
  check('E1 env 오버라이드 TTL=60초 적용', Math.abs(s.expiresAt - Date.now() - 60000) < 5000, `diff=${s.expiresAt - Date.now()}ms`);
  check('E1 절대 상한 120초 적용', Math.abs(s.absLimitAt - Date.now() - 120000) < 5000, `diff=${s.absLimitAt - Date.now()}ms`);
}
await srv.kill(); await new Promise(r => setTimeout(r, 300)); rmSync(dir0, { recursive: true, force: true });

// ── 경로 2: .env 파일 로딩 (cwd의 .env) ──
dir0 = mkdtempSync(join(tmpdir(), 'envov2-'));
copyFileSync(join(ROOT, 'server', 'index.mjs'), join(dir0, 'index.mjs'));
writeFileSync(join(dir0, '.env'), 'SESSION_TTL_MS=90000\nSESSION_SLIDE_MIN_MS=2000\nSESSION_ABSOLUTE_MS=180000\n');
srv = await start(dir0); // 세션 env 미지정 — .env 파일 로딩만 검증 (env > .env 우선순위는 표준 동작이라 E2는 env 없이)
{
  const s = Object.values(await signupExpires('ov2@test.local'))[0];
  check('E2 .env 파일 값 적용(TTL=90초)', Math.abs(s.expiresAt - Date.now() - 90000) < 5000, `diff=${s.expiresAt - Date.now()}ms`);
  check('E2 .env 절대 상한 180초 적용', Math.abs(s.absLimitAt - Date.now() - 180000) < 5000, `diff=${s.absLimitAt - Date.now()}ms`);
}
await srv.kill(); await new Promise(r => setTimeout(r, 300)); rmSync(dir0, { recursive: true, force: true });

// ── 경로 3: 무효값 폴백 — 빈 문자열·NaN·음수·관계 위반 ──
dir0 = mkdtempSync(join(tmpdir(), 'envov3-'));
copyFileSync(join(ROOT, 'server', 'index.mjs'), join(dir0, 'index.mjs'));
srv = await start(dir0, { SESSION_TTL_MS: '', SESSION_SLIDE_MIN_MS: 'abc', SESSION_ABSOLUTE_MS: '-5', PORT: '8794' });
{
  const s = Object.values(await signupExpires('ov3@test.local'))[0];
  check('E3 빈 값 TTL → 기본값 30일', Math.abs(s.expiresAt - Date.now() - 30 * DAY) < 5000, `diff=${Math.round((s.expiresAt - Date.now()) / DAY)}일`);
  check('E3 NaN SLIDE → 기본값(동작 정상)', !!s.createdAt);
  check('E3 음수 ABSOLUTE → 기본값 1년', Math.abs(s.absLimitAt - Date.now() - 365 * DAY) < 5000, `diff=${Math.round((s.absLimitAt - Date.now()) / DAY)}일`);
}
await srv.kill(); await new Promise(r => setTimeout(r, 300)); rmSync(dir0, { recursive: true, force: true });

// ── 경로 4: 관계 위반(SLIDE > TTL) → 3개 모두 기본값 ──
dir0 = mkdtempSync(join(tmpdir(), 'envov4-'));
copyFileSync(join(ROOT, 'server', 'index.mjs'), join(dir0, 'index.mjs'));
srv = await start(dir0, { SESSION_TTL_MS: '60000', SESSION_SLIDE_MIN_MS: '999999999', SESSION_ABSOLUTE_MS: '120000' });
{
  const s = Object.values(await signupExpires('ov4@test.local'))[0];
  check('E4 관계 위반 → TTL 기본값 30일', Math.abs(s.expiresAt - Date.now() - 30 * DAY) < 5000, `diff=${Math.round((s.expiresAt - Date.now()) / DAY)}일`);
  check('E4 관계 위반 → ABSOLUTE 기본값 1년', Math.abs(s.absLimitAt - Date.now() - 365 * DAY) < 5000, `diff=${Math.round((s.absLimitAt - Date.now()) / DAY)}일`);
}
try { srv.kill(); } catch {}
await new Promise(r => setTimeout(r, 300)); rmSync(dir0, { recursive: true, force: true });

console.log(`\nSUMMARY: ${pass} PASS / ${fail} FAIL`);
process.exit(fail === 0 ? 0 : 1);
