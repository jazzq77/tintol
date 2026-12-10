#!/usr/bin/env node
// 통합 검증 러너 — 시나리오 1~8을 한 번에 실행하고 한 줄 요약 출력
//
// 구성 (기존 스크립트를 자식 프로세스로 순차 실행 — process.exit·브라우저/서버 상태 공유 회피):
//   시나리오 1~7 (+S7 재진입): scripts/verify-scenarios.mjs  — SUMMARY 라인의 "sN-…: PASS|FAIL" 파싱
//   시나리오 8 ('서울 시간' 라벨): scripts/verify-detail-tz.mjs — reached_detail + 브라우저 TZ 2종(뉴욕/서울) 라벨 true 파싱
//
// 실행:
//   npm run verify:all
//   (또는) node scripts/verify-all.mjs --url http://127.0.0.1:8099 --out agent-runs
// 옵션은 두 자식 스크립트에 그대로 전달됨 (--url/-u = BASE_URL, --out/-o = SHOT_DIR)
// 종료 코드: 8개 시나리오 전부 PASS = 0, FAIL·자식 크래시 1건이라도 = 1 (CI 사용 가능)
import { spawn } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));

// ── 옵션 파싱 (자식 스크립트와 동일 규칙: env fallback) ──
const argv = process.argv.slice(2);
const argOf = (flag, short, fallback) => {
  const i = argv.indexOf(flag), j = argv.indexOf(short);
  if (i >= 0 && argv[i + 1]) return argv[i + 1];
  if (j >= 0 && argv[j + 1]) return argv[j + 1];
  return fallback;
};
const BASE = argOf('--url', '-u', process.env.BASE_URL || 'http://127.0.0.1:8099');
const OUT_DIR = resolve(argOf('--out', '-o', process.env.SHOT_DIR || 'agent-runs'));

function runChild(script, args) {
  return new Promise((resolveP) => {
    const child = spawn(process.execPath, [join(HERE, script), ...args], {
      stdio: ['ignore', 'pipe', 'pipe'],
      cwd: resolve(HERE, '..'),
    });
    let out = '', err = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; });
    child.on('close', (code, signal) => resolveP({ code, signal, out, err }));
    child.on('error', (e) => resolveP({ code: -1, signal: null, out, err: String(e) }));
  });
}

(async () => {
  const passArgs = ['--url', BASE, '--out', OUT_DIR];
  console.log(`[verify-all] BASE=${BASE} OUT=${OUT_DIR}`);
  console.log('[verify-all] 1/2 시나리오 1~7: verify-scenarios.mjs 실행 중…');
  const s17 = await runChild('verify-scenarios.mjs', passArgs);
  console.log('[verify-all] 2/2 시나리오 8: verify-detail-tz.mjs 실행 중…');
  const s8 = await runChild('verify-detail-tz.mjs', passArgs);

  // ── 시나리오 1~7 파싱: SUMMARY 섹션의 "sN-key: PASS|FAIL" (+second 판정 포함) ──
  const scenario = {}; // number → { pass, detail }
  const verdictRe = /^(s(\d+)[\w-]*):\s+(PASS|FAIL)(.*)$/gm;
  let m;
  const summaryIdx = s17.out.indexOf('===== SUMMARY');
  const summaryText = summaryIdx >= 0 ? s17.out.slice(summaryIdx) : s17.out;
  while ((m = verdictRe.exec(summaryText)) !== null) {
    const num = Number(m[2]);
    const tail = m[4] ?? '';
    // 같은 시나리오에 second 판정이 붙으면("second(...): FAIL") FAIL로 통합
    const secondFail = /second\([^)]*\):\s*FAIL/.test(tail);
    const ok = m[3] === 'PASS' && !secondFail;
    if (!scenario[num] || !ok) scenario[num] = { pass: ok, detail: `${m[1]}: ${m[3]}${secondFail ? ' +second FAIL' : ''}` };
  }
  // 시나리오 1~7이 파싱되지 않았으면(자식 크래시 등) 전부 FAIL 처리
  for (let n = 1; n <= 7; n++) {
    if (!scenario[n]) {
      scenario[n] = {
        pass: false,
        detail: `자식 결과 없음 (exit=${s17.code}${s17.signal ? ', signal=' + s17.signal : ''})${s17.err ? ' · ' + s17.err.slice(0, 120) : ''}`,
      };
    }
  }

  // ── 시나리오 8 파싱: reached_detail + 두 브라우저 TZ 모두 라벨 true ──
  const reached = /reached_detail:\s*true/.test(s8.out);
  const nyOk = /seoul_time_label_shown \(NY browser\):\s*true/.test(s8.out);
  const seoulOk = /seoul_time_label_shown \(Seoul browser\):\s*true/.test(s8.out);
  const s8ok = reached && nyOk && seoulOk && s8.code === 0;
  scenario[8] = {
    pass: s8ok,
    detail: `reached=${reached}, NY=${nyOk}, Seoul=${seoulOk}, exit=${s8.code}${!s8ok && s8.err ? ' · ' + s8.err.slice(0, 120) : ''}`,
  };

  // ── 진단 출력: 자식 스크립트의 상세 로그를 그대로 통과 ──
  if (s17.out.trim()) console.log('\n──── [시나리오 1~7 상세] ────\n' + s17.out.trim());
  if (s17.err.trim()) console.error('[시나리오 1~7 stderr]\n' + s17.err.trim());
  if (s8.out.trim()) console.log('\n──── [시나리오 8 상세] ────\n' + s8.out.trim());
  if (s8.err.trim()) console.error('[시나리오 8 stderr]\n' + s8.err.trim());

  // ── 한 줄 요약 ──
  console.log('\n===== 통합 요약 =====');
  for (let n = 1; n <= 8; n++) {
    console.log(`S${n} (${scenario[n].pass ? 'PASS' : 'FAIL'}) — ${scenario[n].detail}`);
  }
  const passed = Object.values(scenario).filter((s) => s.pass).length;
  const fails = Object.entries(scenario).filter(([, s]) => !s.pass).map(([n]) => 'S' + n);
  const summary =
    fails.length === 0
      ? `SUMMARY: ${passed}/8 PASS (S1..S8)`
      : `SUMMARY: ${passed}/8 PASS — FAIL: ${fails.join(', ')}`;
  console.log(summary);
  process.exit(passed === 8 ? 0 : 1); // CI용 종료 코드
})();
