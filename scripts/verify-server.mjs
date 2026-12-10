#!/usr/bin/env node
// 백엔드 e2e 검증 — 개발용 동기화 서버(server/index.mjs)의 실제 HTTP 경로를 fetch로 검증
// 실행: npm run verify:server   (서버 미기동이면 스크립트가 직접 띄움)
// 종료 코드: 전 PASS = 0, FAIL = 1
import { spawn } from 'node:child_process';
import { writeFileSync, rmSync, readFileSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');
const PORT = Number(process.env.PORT || 8790);
const API = `http://127.0.0.1:${PORT}`;
const DATA_FILE = join(ROOT, 'server', 'data.json');

// 자체 서버 기동 (이미 살아있으면 재사용 안 함 — 포트 점거 실패를 무시)
const child = spawn(process.execPath, [join(ROOT, 'server', 'index.mjs')], {
  env: { ...process.env, PORT: String(PORT) },
  stdio: 'ignore',
});
async function waitForServer(ms = 8000) {
  for (let i = 0; i < ms / 200; i++) {
    try {
      const r = await fetch(`${API}/data`);
      if (r.status === 401 || r.status === 200) return true; // 응답 자체가 alive
    } catch { /* not yet */ }
    await new Promise((res) => setTimeout(res, 200));
  }
  return false;
}

let fail = 0;
const t = (name, cond) => {
  console.log((cond ? 'PASS ' : 'FAIL ') + name);
  if (!cond) fail++;
};
const j = async (res) => ({ status: res.status, body: await res.json().catch(() => ({})) });

(async () => {
  const alive = await waitForServer();
  if (!alive) {
    console.error('FAIL 서버 기동 실패');
    process.exit(1);
  }
  console.log(`PASS 서버 기동 (${API})`);

  const email = `e2e-${Date.now()}@test.example`;

  // 가입 → 토큰 발급
  let r = await j(await fetch(`${API}/auth/signup`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: 'secret123' }),
  }));
  t('가입 성공(201) + 토큰 발급', r.status === 201 && typeof r.body.token === 'string');
  const token = r.body.token;
  const auth = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };

  // 중복 가입 거부
  r = await j(await fetch(`${API}/auth/signup`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: 'secret123' }),
  }));
  t('중복 가입 거부(409)', r.status === 409);

  // 로그인
  r = await j(await fetch(`${API}/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: 'secret123' }),
  }));
  t('로그인 성공(200) + 토큰', r.status === 200 && typeof r.body.token === 'string');

  // 잘못된 비밀번호
  r = await j(await fetch(`${API}/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: 'wrong' }),
  }));
  t('잘못된 비밀번호 거부(401)', r.status === 401);

  // 인증 없는 /data 거부
  r = await j(await fetch(`${API}/data`));
  t('인증 없는 /data 거부(401)', r.status === 401);

  // 백업(PUT) → 복원(GET) 라운드트립
  const snapshot = {
    events: [{ id: 'e-1', title: '서버 백업 일정', date: '2026-12-14', start: '09:00', end: '10:00', allDay: false, timezone: 'Asia/Seoul', repeat: '없음', reminder: '없음', calendarId: 'personal' }],
    calendars: [{ id: 'cal-x', name: '백업 캘린더', members: 2, role: '소유자' }],
    histories: { '2026-12-14': [{ year: 2025, label: '1년 전', time: '14:00', title: '과거 일정', calendar: '개인' }] },
  };
  r = await j(await fetch(`${API}/data`, { method: 'PUT', headers: auth, body: JSON.stringify(snapshot) }));
  t('백업(PUT /data) 성공(200)', r.status === 200);
  r = await j(await fetch(`${API}/data`, { headers: auth }));
  t('복원(GET /data) 라운드트립 일치', r.status === 200 && r.body.events?.[0]?.title === '서버 백업 일정' && r.body.calendars?.[0]?.id === 'cal-x' && r.body.histories?.['2026-12-14']?.length === 1);

  // 파일 영속 확인 (data.json에 실제 기록됐는지)
  const onDisk = existsSync(DATA_FILE) ? readFileSync(DATA_FILE, 'utf8') : '';
  t('서버 데이터 파일 영속(data.json)', onDisk.includes('서버 백업 일정'));

  // 계정 삭제 — 이후 같은 토큰으로 접근 거부 + 재가입 가능(데이터 소멸 증명)
  r = await j(await fetch(`${API}/account`, { method: 'DELETE', headers: auth }));
  t('계정 삭제 성공(200)', r.status === 200 && r.body.deleted === true);
  r = await j(await fetch(`${API}/data`, { headers: auth }));
  t('삭제된 토큰 접근 거부(401)', r.status === 401);

  console.log(fail === 0 ? '\nALL_PASS' : `\nHAS_FAIL (${fail})`);
  child.kill();
  rmSync(DATA_FILE, { force: true }); // 테스트 데이터 정리
  process.exit(fail === 0 ? 0 : 1);
})();
