#!/usr/bin/env node
// 틴톨 개발용 동기화 서버 — 의존성 없는 단일 파일 (node:http)
// 엔드포인트:
//   POST   /auth/signup  {email, password} → {token, email}
//   POST   /auth/login   {email, password} → {token, email}
//   GET    /data         (Authorization: Bearer) → {events, calendars, histories}
//   PUT    /data         (Authorization: Bearer) ← 스냅샷 저장 (항목별 서버 수신 시각 정규화 — 기기 시계 오차 제거)
//   DELETE /account      (Authorization: Bearer) → 계정+데이터 삭제, 세션 무효화 (스토어 계정삭제 요건)
// 저장: 서버 디렉터리의 data.json (파일 영속 — 세션은 sha256 해시로 함께 저장되어 재시작 후에도 로그인 유지). 비밀번호는 sha256 해시(데모용 — 실서비스는 bcrypt 필수, 체크리스트 참조).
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
    try {
      const parsed = JSON.parse(readFileSync(DATA_FILE, 'utf8'));
      // 마이그레이션: 구형 data.json(세션 키 없음)도 그대로 적재 — 없으면 빈 세션 저장소로 채움
      if (!parsed.sessions || typeof parsed.sessions !== 'object') parsed.sessions = {};
      return parsed;
    } catch { /* 손상 시 초기화 */ }
  }
  return { users: {}, sessions: {} }; // users[email] = { passHash, data } · sessions[tokenHash] = { email, createdAt, expiresAt }
}
let db = load();

// ── 세션 관리 (data.json에 함께 영속 — 재시작 후에도 로그인 유지) ──
// 보안: 원본 토큰은 절대 저장하지 않고 sha256 해시만 저장 — 파일 유출로도 세션 하이재킹 불가
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30일
function pruneExpiredSessions() {
  const now = Date.now();
  let changed = false;
  for (const [h, s] of Object.entries(db.sessions)) {
    if (!s || typeof s.expiresAt !== 'number' || s.expiresAt <= now) {
      delete db.sessions[h];
      changed = true;
    }
  }
  return changed;
}
pruneExpiredSessions(); // 적재 직후 만료 세션 정리
function issueSession(token, email) {
  const h = hash(token);
  db.sessions[h] = { email, createdAt: Date.now(), expiresAt: Date.now() + SESSION_TTL_MS };
  persist();
}
function dropSessionsFor(email) {
  for (const [h, s] of Object.entries(db.sessions)) {
    if (s && s.email === email) delete db.sessions[h];
  }
  persist();
}
function persist() {
  writeFileSync(DATA_FILE, JSON.stringify(db));
}
const hash = (s) => createHash('sha256').update(s).digest('hex');

// ── 서버 수신 시각 정규화 ──
// 기기 시계 오차를 없애기 위해 승부 기록(updatedAt/deletedAt)을 서버 시각으로 통일한다.
// 규칙: 신규·내용 변경 항목에만 수신 시각 기록, 변경 없는 항목은 저장된 스탬프 유지
// (수신 스냅샷 전부를 다시 찍으면 변경 없는 항목까지 새로 편집된 것처럼 보여 항목별 병합이 깨짐)
let lastStamp = 0;
function nextStamp() {
  lastStamp = Math.max(Date.now(), lastStamp + 1); // 단조 증가 — 같은 ms에 몰려도 승부 보장
  return lastStamp;
}
function seedLastStamp() {
  let m = 0;
  for (const u of Object.values(db.users)) {
    for (const e of u.data?.events ?? []) m = Math.max(m, e.updatedAt ?? 0);
    for (const c of u.data?.calendars ?? []) m = Math.max(m, c.updatedAt ?? 0);
    for (const t of u.data?.tombstones ?? []) m = Math.max(m, t.deletedAt ?? 0);
  }
  lastStamp = m; // 재시작 후에도 기존 기록보다 큰 스탬프만 나가도록 시드
}
seedLastStamp();

const contentOf = (item) => {
  if (!item || typeof item !== 'object') return '';
  const { updatedAt, updatedBy, ...rest } = item;
  return JSON.stringify(rest); // 스탬프 제외한 내용 기준 비교
};

function normalizeItems(incoming, stored) {
  const storedById = new Map((stored ?? []).map((it) => [it.id, it]));
  return (incoming ?? []).map((it) => {
    if (!it || typeof it !== 'object' || !it.id) return it;
    const prev = storedById.get(it.id);
    if (prev && contentOf(prev) === contentOf(it)) return prev; // 내용 동일 — 저장 스탬프 보존
    return { ...it, updatedAt: nextStamp(), updatedBy: 'server' }; // 신규·변경 — 서버 수신 시각(기기 시각 폐기)
  });
}

function normalizeTombstones(incoming, stored) {
  const out = new Map((stored ?? []).map((t) => [`${t.kind}:${t.id}`, t]));
  for (const t of incoming ?? []) {
    if (!t || !t.id || !t.kind) continue;
    const key = `${t.kind}:${t.id}`;
    if (out.has(key)) continue; // 기존 묘비 유지 — 서버가 최초 받은 시각이 기준
    out.set(key, { ...t, deletedAt: nextStamp() }); // 신규 묘비 — 서버 수신 시각
  }
  return [...out.values()];
}

// ── 응답 헬퍼 ──
function json(res, code, body) {
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Expose-Headers': 'X-Server-Time', // 클라이언트가 시계 오차 추정에 사용
    'X-Server-Time': String(Date.now()),
  });
  res.end(JSON.stringify(body));
}
function auth(req) {
  const h = req.headers.authorization || '';
  const raw = h.startsWith('Bearer ') ? h.slice(7) : '';
  if (!raw) return null;
  const s = db.sessions[hash(raw)]; // 원본 토큰 → sha256 해시로 조회
  if (!s) return null;
  if (s.expiresAt <= Date.now()) { // 만료 — 즉시 제거(정리) 후 거부
    delete db.sessions[hash(raw)];
    persist();
    return null;
  }
  return s.email;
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
      'Access-Control-Expose-Headers': 'X-Server-Time',
      'X-Server-Time': String(Date.now()),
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
    issueSession(token, e); // 해시만 data.json에 영속 — 재시작 후에도 유효
    return json(res, 201, { token, email: e });
  }

  // ── 로그인 ──
  if (req.method === 'POST' && url === '/auth/login') {
    const { email: e, password: p } = await readBody(req);
    const u = db.users[e];
    if (!u || u.passHash !== hash(p)) return json(res, 401, { error: '이메일 또는 비밀번호가 올바르지 않습니다.' });
    const token = randomBytes(24).toString('hex');
    issueSession(token, e); // 해시만 data.json에 영속 — 재시작 후에도 유효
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
      events: normalizeItems(body.events, user.data.events),
      calendars: normalizeItems(body.calendars, user.data.calendars),
      histories: typeof body.histories === 'object' && body.histories !== null ? body.histories : {},
      tombstones: normalizeTombstones(body.tombstones, user.data.tombstones), // 삭제 묘비 — 신규만 서버 시각 기록
    };
    persist();
    return json(res, 200, { saved: true });
  }
  // ── 계정 삭제 (Google Play·앱스토어 요건) — 계정+모든 데이터 즉시 삭제, 토큰 무효화 ──
  if (req.method === 'DELETE' && url === '/account') {
    delete db.users[email];
    dropSessionsFor(email); // 해당 계정 세션(해시)도 함께 제거 + 영속
    for (const [t, e] of Object.entries(db.sessions)) { if (e.email === email) delete db.sessions[t]; } // 잔존 정리
    persist();
    return json(res, 200, { deleted: true });
  }

  json(res, 404, { error: 'not found' });
});

server.listen(PORT, () => console.log(`[tintol-server] listening on :${PORT}`));
