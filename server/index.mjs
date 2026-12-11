#!/usr/bin/env node
// 틴톨 개발용 동기화 서버 — 의존성 없는 단일 파일 (node:http)
// 엔드포인트:
//   POST   /auth/signup  {email, password} → {token, email}
//   POST   /auth/login   {email, password} → {token, email}
//   GET    /data         (Authorization: Bearer) → {events, calendars, histories}
//   PUT    /data         (Authorization: Bearer) ← 스냅샷 저장 (항목별 서버 수신 시각 정규화 — 기기 시계 오차 제거)
//   DELETE /account      (Authorization: Bearer) → 계정+데이터 삭제, 세션 무효화 (스토어 계정삭제 요건)
// 세션: data.json에 sha256 해시로 영속. 비활성 30일 만료(슬라이딩 — 인증 요청마다 연장, 디스크 쓰기 스로틀 1일), 절대 상한 1년. 비밀번호는 scrypt 솔트 해시(구형 sha256 사용자는 로그인 시 자동 마이그레이션). data.json은 원자적 교체(tmp+rename)로 저장.
// 실행: PORT=8790 node server/index.mjs
import { createServer } from 'node:http';
import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync, renameSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const DATA_FILE = join(HERE, 'data.json');
const PORT = Number(process.env.PORT || 8790);

// .env 로딩 — Node 내장 로더(의존성 없음). 파일이 없거나 구버전 Node면 조용히 건너뛰고 기본값 사용.
// 저장소 루트(서버 기동 cwd)의 .env를 process.env에 적재 — PORT와 세션 상수 3종이 여기서 읽힘.
try { process.loadEnvFile(); } catch { /* .env 없음 — 기본값 사용 */ }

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
// 세션 상수 — .env에서 읽음(밀리초 정수). 기본값: 비활성 만료 창 30일 / 디스크 쓰기 스로틀 1일 / 절대 상한 1년.
// 파싱 규칙: 정수·양수만 허용 — 빈 값은 0이 되는 함정, NaN·음수·소수도 전부 기본값으로 폴백 + 경고 출력.
// 관계 검증: SLIDE_MIN ≤ TTL ≤ ABSOLUTE 위반 시 3개 모두 기본값으로 폴백(부분 적용으로 만료 로직 깨짐 방지).
function intEnv(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback; // 빈 문자열은 0이 되는 함정 회피
  const n = Number(raw);
  if (!Number.isFinite(n) || !Number.isInteger(n) || n <= 0) {
    console.warn(`[tintol-server] ${name}="${raw}" 무효 — 기본값 사용`);
    return fallback;
  }
  return n;
}
const DEF_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30일
const DEF_SLIDE_MIN_MS = 24 * 60 * 60 * 1000; // 1일
const DEF_ABSOLUTE_MS = 365 * 24 * 60 * 60 * 1000; // 1년
let _ttlMs = intEnv('SESSION_TTL_MS', DEF_TTL_MS);
let _slideMinMs = intEnv('SESSION_SLIDE_MIN_MS', DEF_SLIDE_MIN_MS);
let _absoluteMs = intEnv('SESSION_ABSOLUTE_MS', DEF_ABSOLUTE_MS);
if (!(_slideMinMs <= _ttlMs && _ttlMs <= _absoluteMs)) {
  console.warn('[tintol-server] 세션 상수 관계 위반(SLIDE_MIN ≤ TTL ≤ ABSOLUTE 필요) — 3개 모두 기본값 사용');
  _ttlMs = DEF_TTL_MS; _slideMinMs = DEF_SLIDE_MIN_MS; _absoluteMs = DEF_ABSOLUTE_MS;
}
const SESSION_TTL_MS = _ttlMs; // 비활성 만료 창 — 인증 요청(앱 실행 포함)마다 expiresAt이 이 값으로 미끄러짐(슬라이딩)
const SESSION_SLIDE_MIN_MS = _slideMinMs; // 디스크 쓰기 스로틀 — 남은 수명이 이 값 이상 늘어날 때만 data.json 재작성
const SESSION_ABSOLUTE_MS = _absoluteMs; // 절대 상한 — createdAt 기준, 지나면 연장 없이 무조건 재로그인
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
if (pruneExpiredSessions()) persist(); // 적재 직후 만료 세션 정리 — 삭제가 있으면 즉시 영속 (파일에 만료 세션 잔존 방지)
function issueSession(token, email) {
  const h = hash(token);
  const now = Date.now();
  db.sessions[h] = { email, createdAt: now, expiresAt: now + SESSION_TTL_MS, absLimitAt: now + SESSION_ABSOLUTE_MS };
  persist();
}
// 슬라이딩 만료 연장 — 인증 성공 요청마다 호출. 남은 수명이 하루 이상 늘어날 때만 디스크에 기록(스로틀)
function slideSession(rawToken) {
  const h = hash(rawToken);
  const s = db.sessions[h];
  if (!s) return;
  const now = Date.now();
  if (s.absLimitAt && now >= s.absLimitAt) return; // 절대 상한 도달 — 연장 없음(만료로 전락)
  const next = Math.min(now + SESSION_TTL_MS, s.absLimitAt ?? now + SESSION_TTL_MS);
  if (next - s.expiresAt >= SESSION_SLIDE_MIN_MS) {
    s.expiresAt = next;
    persist();
  }
}
function dropSessionsFor(email) {
  for (const [h, s] of Object.entries(db.sessions)) {
    if (s && s.email === email) delete db.sessions[h];
  }
  persist();
}
function persist() {
  // 원자적 교체 — 쓰기 도중 크래시·정전으로도 data.json이 반쯤 쓰인 채 남지 않음 (데이터 유실 방지)
  const tmp = `${DATA_FILE}.tmp`;
  writeFileSync(tmp, JSON.stringify(db));
  renameSync(tmp, DATA_FILE);
}
const hash = (s) => createHash('sha256').update(s).digest('hex');

// ── 비밀번호 해시 (scrypt — 메모리 하드 KDF, Node 내장 · 의존성 없음) ──
// 기존의 솔트 없는 sha256은 레인보우 테이블·무차별 대입에 취약한 치명적 결함이어서 교체.
// 저장 형식: 'scrypt$<salt hex>$<key hex>' — 구형 저장값(64자 sha256 hex)은 로그인 성공 시 자동 재해시해 마이그레이션.
const SCRYPT_KEYLEN = 64;
function hashPassword(p) {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString('hex')}$${scryptSync(p, salt, SCRYPT_KEYLEN).toString('hex')}`;
}
function verifyPassword(p, stored) {
  try {
    if (typeof stored === 'string' && stored.startsWith('scrypt$')) {
      const [, saltHex, keyHex] = stored.split('$');
      const expected = Buffer.from(keyHex, 'hex');
      if (expected.length !== SCRYPT_KEYLEN) return false;
      return timingSafeEqual(scryptSync(p, Buffer.from(saltHex, 'hex'), SCRYPT_KEYLEN), expected);
    }
    // 구형 sha256 경로 — 길이 대조 후 상수 시간 비교 (타이밍 누출 방지)
    const legacy = Buffer.from(hash(p), 'hex');
    const storedBuf = Buffer.from(stored ?? '', 'hex');
    return storedBuf.length === legacy.length && timingSafeEqual(storedBuf, legacy);
  } catch {
    return false; // 형식 불일치·저장값 손상 — 인증 실패로 처리 (크래시 아님)
  }
}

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
  slideSession(raw); // 비활성 만료 연장(슬라이딩) — 스로틀 규칙에 따라 필요할 때만 디스크 기록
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

async function handleRequest(req, res) {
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
    db.users[e] = { passHash: hashPassword(p), data: { events: [], calendars: [], histories: {}, tombstones: [] } };
    persist();
    const token = randomBytes(24).toString('hex');
    issueSession(token, e); // 해시만 data.json에 영속 — 재시작 후에도 유효
    return json(res, 201, { token, email: e });
  }

  // ── 로그인 ──
  if (req.method === 'POST' && url === '/auth/login') {
    const { email: e, password: p } = await readBody(req);
    const u = db.users[e];
    if (!u || !verifyPassword(p, u.passHash)) return json(res, 401, { error: '이메일 또는 비밀번호가 올바르지 않습니다.' });
    if (!u.passHash.startsWith('scrypt$')) { // 구형 sha256 해시 — 로그인 성공 시 scrypt로 자동 마이그레이션
      u.passHash = hashPassword(p);
      persist();
    }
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
}

// 처리 오류를 프로세스 크래시 대신 500 응답으로 전환 — 단일 요청의 예외가 서버 전체를 죽이지 않음
const server = createServer((req, res) => {
  handleRequest(req, res).catch((err) => {
    console.error('[tintol-server] 처리 오류:', err?.message ?? err);
    try {
      if (!res.headersSent) json(res, 500, { error: '서버 내부 오류' });
      else res.end();
    } catch { /* 이미 응답 완료 */ }
  });
});

server.listen(PORT, () => console.log(`[tintol-server] listening on :${PORT}`));
