// EAS Update 설정 게이트 — app.json/eas.json의 필수·보류 항목을 검사한다.
// 실행: node scripts/verify-eas-config.mjs [--strict]
// 종료 코드: 로컬 필수 항목 누락 = 1, projectId/updates.url 미기입(사용자 단계) = 0 + TODO 출력
//           --strict: TODO가 1개라도 남으면 1 (CI 게이트용 — eas update:configure 완료를 강제)
import { readFileSync } from 'node:fs';

const STRICT = process.argv.includes('--strict');

const app = JSON.parse(readFileSync('app.json', 'utf8')).expo;
const eas = JSON.parse(readFileSync('eas.json', 'utf8'));
const problems = [];
const todos = [];

// ── 로컬 필수(이미 커밋됨, e274c5b) ──
if (!app.updates || typeof app.updates !== 'object') problems.push('app.json: expo.updates 없음');
if (app.updates?.fallbackToCacheTimeout !== 0)
  problems.push('app.json: updates.fallbackToCacheTimeout이 0이 아님');
if (app.runtimeVersion?.policy !== 'appVersion')
  problems.push('app.json: runtimeVersion이 {"policy":"appVersion"} 아님');
for (const [profile, channel] of [
  ['development', 'development'],
  ['preview', 'preview'],
  ['production', 'production'],
]) {
  if (eas.build?.[profile]?.channel !== channel)
    problems.push(`eas.json: build.${profile}.channel이 "${channel}" 아님`);
}

// ── 사용자 단계(로그인 후 eas update:configure가 기입) ──
if (!app.updates?.url) todos.push('app.json: updates.url — `npx eas-cli update:configure`가 기입 (로그인 필요)');
if (!app.extra?.eas?.projectId)
  todos.push('app.json: extra.eas.projectId — 동일 명령이 기입 (로그인 필요)');

for (const p of problems) console.log('FAIL:', p);
for (const t of todos) console.log('TODO:', t);
console.log(
  'SUMMARY: local=%s pending=%s%s',
  problems.length ? 'FAIL' : 'OK',
  todos.length,
  STRICT ? ' mode=strict' : ''
);
// 실패 우선순위: 로컬 필수 누락(problems) > 미기입 TODO(strict 모드 한정)
if (problems.length) process.exit(1);
if (STRICT && todos.length) process.exit(1);
process.exit(0);
