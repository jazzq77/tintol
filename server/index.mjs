#!/usr/bin/env node
// 틴톨 개발용 동기화 서버 — 의존성 없는 단일 파일 (node:http)
// 엔드포인트:
//   POST   /auth/signup  {email, password} → {token, email}
//   POST   /auth/login   {email, password} → {token, email}
//   GET    /data         (Authorization: Bearer) → {events, calendars, histories}
//   PUT    /data         (Authorization: Bearer) ← 같은 형태 저장 (last-write-wins)
//   DELETE /account      (Authorization: Bearer) → 계정+데이터 삭제, 토큰 무효화 (스토어 계정삭제 요건)
// 저장: 서버 디렉터리의 data.json (파일 영속). 비밀번호는 sha256 해시(데모용 — 실서비스는 bcrypt 필수, 체크리스트 참조).
// 실행: PORT=8790 node server/index.mjs
import { createServer } from 'node:http';
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const DATA_FILE = join(HERE, 'data.json');
const PORT = Number(process.env.PORT || 8790);

// ── 저장소 (파일 영속) ──
function load() {
  if (existsSync(DATA_FILE)) {
    try { return JSON.parse(readFileSync(DATA_FILE, 'utf8')); } catch { /* 손상 시 초기화 */ }
  }
  return { users: {} }; // users[email] = { passHash, data }
}
let db = load();
function persist() {
  writeFileSync(DATA_FILE, JSON.stringify(db));
}
const hash = (s) => createHash('sha256').update(s).digest('hex');
const tokens = new Map(); // token → email (재시작 시 초기화 — 재로그인 필요)

// ── 응답 헬퍼 ──
function json(res, code, body) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
  res.end(JSON.stringify(body));
}
function auth(req) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : '';
  return tokens.get(token) ?? null;
}
function readBody(req) {
  return new Promise((res) => {
    let b = '';
    req.on('data', (c) => (b += c));
    req.on('end', () => {
      try { res(JSON.parse(b || '{}')); } catch { res({}); }
    });
  });
}

const server = createServer(async (req, res) => {
  const url = req.url.split('?')[0];
  const email = auth(req);
  const user = email ? db.users[email] : null;

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET,PUT,POST,DELETE,OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    });
    return res.end();
  }

  // ── 가입 ──
  if (req.method === 'POST' && url === '/auth/signup') {
    const { email: e, password: p } = await readBody(req);
    if (!e || !p || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e) || p.length < 6) {
      return json(res, 400, { error: '이메일 형식과 6자 이상 비밀번호가 필요합니다.' });
    }
    if (db.users[e]) return json(res, 409, { error: '이미 가입된 이메일입니다.' });
    db.users[e] = { passHash: hash(p), data: { events: [], calendars: [], histories: {}, tombstones: [] } };
    persist();
    const token = randomBytes(24).toString('hex');
    tokens.set(token, e);
    return json(res, 201, { token, email: e });
  }

  // ── 로그인 ──
  if (req.method === 'POST' && url === '/auth/login') {
    const { email: e, password: p } = await readBody(req);
    const u = db.users[e];
    if (!u || u.passHash !== hash(p)) return json(res, 401, { error: '이메일 또는 비밀번호가 올바르지 않습니다.' });
    const token = randomBytes(24).toString('hex');
    tokens.set(token, e);
    return json(res, 200, { token, email: e });
  }

  // ── 아래는 인증 필요 ──
  if (!email || !user) return json(res, 401, { error: '인증이 필요합니다.' });

  if (req.method === 'GET' && url === '/data') {
    return json(res, 200, user.data);
  }
  if (req.method === 'PUT' && url === '/data') {
    const body = await readBody(req);
    user.data = {
      events: Array.isArray(body.events) ? body.events : [],
      calendars: Array.isArray(body.calendars) ? body.calendars : [],
      histories: typeof body.histories === 'object' && body.histories !== null ? body.histories : {},
      tombstones: Array.isArray(body.tombstones) ? body.tombstones : [], // 삭제 묘비 — 기기 간 부활 방지용으로 보존
    };
    persist();
    return json(res, 200, { saved: true });
  }
  // ── 계정 삭제 (Google Play·앱스토어 요건) — 계정+모든 데이터 즉시 삭제, 토큰 무효화 ──
  if (req.method === 'DELETE' && url === '/account') {
    delete db.users[email];
    persist();
    for (const [t, e] of tokens) if (e === email) tokens.delete(t);
    return json(res, 200, { deleted: true });
  }

  json(res, 404, { error: 'not found' });
});

server.listen(PORT, () => console.log(`[tintol-server] listening on :${PORT}`));
