// 마이그레이션 시나리오 수정 창 진입 자동화 (7/7 PASS 확인판 — agent-runs/scenarios-verify2.js와 동일 로직)
// 재실행 방법:
//   1) 웹 빌드 + 정적 서버:  npx expo export --platform web && python3 -m http.server 8099 --directory dist
//   2) Playwright 설치:      npm i --no-save playwright && npx playwright install chromium
//   3) 실행:                 npm run verify:scenarios
//                            (또는) node scripts/verify-scenarios.mjs --url http://127.0.0.1:8099 --out agent-runs
// 옵션:  --url/-u  앱 URL        (기본 http://127.0.0.1:8099, 환경변수 BASE_URL로도 지정 가능)
//        --out/-o  스크린샷 출력 디렉터리 (기본 agent-runs, 환경변수 SHOT_DIR로도 지정 가능)
// 종료 코드: 전 시나리오 PASS = 0, FAIL 1건이라도 = 1 (CI 사용 가능)
// 검증 기준: 수정 창에 실제로 채워진 값만 사용(시드·목록 행 텍스트 아님). 행 없음/타임아웃/미진입 = FAIL
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

// ── 실행 옵션 파싱 (하드코딩 금지 — env/CLI로 지정) ──
const argv = process.argv.slice(2);
const argOf = (flag, short, fallback) => {
  const i = argv.indexOf(flag), j = argv.indexOf(short);
  if (i >= 0 && argv[i + 1]) return argv[i + 1];
  if (j >= 0 && argv[j + 1]) return argv[j + 1];
  return fallback;
};
const BASE = argOf('--url', '-u', process.env.BASE_URL || 'http://127.0.0.1:8099');
const OUT_DIR = resolve(argOf('--out', '-o', process.env.SHOT_DIR || 'agent-runs'));
const BROWSER_TZ = 'America/New_York'; // 라벨이 앱 데이터 기반임을 증명하는 통제 조건
mkdirSync(OUT_DIR, { recursive: true });

const CALS = JSON.stringify([
  { name: '가족 캘린더', members: 3, role: '소유자' },
  { id: 'cal-team-gajung', name: '가족 캘린더', members: 2, role: '편집자' },
  { id: 'cal-work', name: '회사 캘린더', members: 6, role: '편집자' },
]);

// 7개 시나리오 (시간대 확인은 scripts/verify-detail-tz.mjs)
const SCENARIOS = [
  { key: 's1-legacy-prefix', title: '공유·X 일정',
    events: [{ id: 'e-s1', title: '공유·X 일정', date: '2026-12-14', start: '09:00', end: '10:00', allDay: false, timezone: '서울', repeat: '없음', reminder: '없음', calendar: '공유·가족' }],
    expect: ['공유·X 일정', '시작 시간 오전 09:00', '종료 시간 오전 10:00', '캘린더 가족 캘린더'] },
  { key: 's2-legacy-fullname', title: '풀네임 일정',
    events: [{ id: 'e-s2', title: '풀네임 일정', date: '2026-12-14', start: '11:00', end: '12:00', allDay: false, timezone: '서울', repeat: '없음', reminder: '없음', calendar: '가족 캘린더' }],
    expect: ['풀네임 일정', '시작 시간 오전 11:00', '종료 시간 오후 12:00', '캘린더 가족 캘린더'] },
  { key: 's3-legacy-unique', title: '회사 일정',
    events: [{ id: 'e-s3', title: '회사 일정', date: '2026-12-14', start: '14:00', end: '15:00', allDay: false, timezone: '서울', repeat: '없음', reminder: '없음', calendar: '회사 캘린더' }],
    expect: ['회사 일정', '시작 시간 오후 02:00', '종료 시간 오후 03:00', '캘린더 회사 캘린더'] },
  { key: 's4-legacy-unknown', title: '사라진 캘 일정',
    events: [{ id: 'e-s4', title: '사라진 캘 일정', date: '2026-12-14', start: '16:00', end: '17:00', allDay: false, timezone: '서울', repeat: '없음', reminder: '없음', calendar: '공유·없는캘' }],
    expect: ['사라진 캘 일정', '시작 시간 오후 04:00', '종료 시간 오후 05:00', '캘린더 개인'] },
  { key: 's5-legacy-personal', title: '종일 개인 일정',
    events: [{ id: 'e-s5', title: '종일 개인 일정', date: '2026-12-14', start: '09:00', end: '10:00', allDay: true, timezone: '서울', repeat: '없음', reminder: '없음', calendar: '개인' }],
    expect: ['종일 개인 일정', '종일 켜짐', '캘린더 개인'] },
  { key: 's6-corrupt-discarded', title: '정상 일정 (손상 옆)',
    events: [
      { id: 'e-s6', title: '정상 일정 (손상 옆)', date: '2026-12-14', start: '13:00', end: '14:00', allDay: false, timezone: '서울', repeat: '없음', reminder: '없음', calendar: '개인' },
      { id: '', title: '손상 항목', date: '2026-12-14' },
    ],
    expect: ['정상 일정 (손상 옆)', '시작 시간 오후 01:00', '종료 시간 오후 02:00'],
    listMustNotContain: '손상 항목' },
  { key: 's7-same-name-cals', title: 'A캘 일정',
    events: [
      { id: 'e-s7a', title: 'A캘 일정', date: '2026-12-14', start: '10:00', end: '11:00', allDay: false, timezone: '서울', repeat: '없음', reminder: '없음', calendar: '공유·가족' },
      { id: 'e-s7b', title: 'B캘 일정', date: '2026-12-14', start: '18:00', end: '19:00', allDay: false, timezone: '서울', repeat: '없음', reminder: '없음', calendarId: 'cal-team-gajung' },
    ],
    expect: ['A캘 일정', '시작 시간 오전 10:00', '종료 시간 오전 11:00', '캘린더 가족 캘린더'],
    second: { title: 'B캘 일정', expect: ['B캘 일정', '시작 시간 오후 06:00', '종료 시간 오후 07:00', '캘린더 가족 캘린더'] } },
];

const seedExpr = (sc) =>
  '(() => {' +
  "localStorage.setItem('tintol:shared-calendars:v1', " + JSON.stringify(CALS) + ');' +
  "localStorage.setItem('tintol:events:v1', " + JSON.stringify(JSON.stringify(sc.events)) + ');' +
  "return 'SEEDED'; })()";

const clickExpr = (title) =>
  '(() => { const title = ' + JSON.stringify(title) + ';' +
  "const els = [...document.querySelectorAll('div,span')];" +
  'const leaf = els.filter(e => e.textContent.trim() === title && e.children.length === 0);' +
  "if (!leaf.length) return 'ROW_NOT_FOUND';" +
  'leaf[leaf.length - 1].click();' +
  "return 'CLICKED'; })()";

const LIST_EXPR = "(() => document.body.innerText.replace(/\\n+/g, ' | '))()";

// 수정 창에 채워진 값 — 제목, 시작·종료, 종일, 고른 캘린더
const FORM_EXPR = `(() => {
  const labels = [...document.querySelectorAll('[aria-label]')];
  const out = [...document.querySelectorAll('input')].map((e) => e.value);
  for (const e of labels) {
    const l = e.getAttribute('aria-label');
    if (/^(시작|종료) (날짜|시간)/.test(l)) out.push(l);
    if (l === '종일') out.push(e.getAttribute('aria-checked') === 'true' ? '종일 켜짐' : '종일 꺼짐');
    if (/^캘린더 /.test(l) && e.getAttribute('aria-selected') === 'true') out.push(l);
  }
  return out.join(' | ');
})()`;

async function enterDetail(page, title) {
  const clicked = await page.evaluate(clickExpr(title));
  if (clicked !== 'CLICKED') return { click: clicked, entered: false };
  let entered = true;
  try {
    await page.waitForSelector('text=약속 수정', { timeout: 8000 }); // 수정 창 제목 = 진입 판정
    await page.waitForTimeout(600);
  } catch {
    entered = false; // 타임아웃 = 미진입
  }
  const text = entered ? await page.evaluate(FORM_EXPR) : null;
  return { click: clicked, entered, text };
}

async function runScenario(browser, sc) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: BROWSER_TZ });
  const page = await context.newPage();
  await page.clock.setFixedTime(new Date('2026-12-14T13:00:00Z')); // 앱은 오늘 날짜로 열리므로 시드 날짜에 고정 (서울·뉴욕 모두 14일)
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const out = { key: sc.key, pageErrors: errors };
  try {
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await page.waitForTimeout(1000);
    out.seed = await page.evaluate(seedExpr(sc));
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForTimeout(2500);

    out.listText = (await page.evaluate(LIST_EXPR)).slice(0, 600);
    if (sc.listMustNotContain) out.listAbsent = !out.listText.includes(sc.listMustNotContain);

    const d1 = await enterDetail(page, sc.title);
    out.click = d1.click;
    out.entered = d1.entered;
    out.detailText = d1.text ? d1.text.slice(0, 600) : null;
    out.checks = d1.text ? sc.expect.map((e) => ({ exp: e, ok: d1.text.includes(e) })) : [];
    out.shot = OUT_DIR + '/scn-' + sc.key + '.png';
    await page.screenshot({ path: out.shot });

    if (sc.second && out.entered) {
      // 창을 닫고 두 번째 약속을 연다 (동명 캘린더 두 이벤트 모두 검증)
      await page.getByLabel('창 닫기').last().click();
      await page.waitForTimeout(1200);
      const d2 = await enterDetail(page, sc.second.title);
      out.click2 = d2.click;
      out.entered2 = d2.entered;
      out.detailText2 = d2.text ? d2.text.slice(0, 600) : null;
      out.checks2 = d2.text ? sc.second.expect.map((e) => ({ exp: e, ok: d2.text.includes(e) })) : [];
      out.shot2 = OUT_DIR + '/scn-' + sc.key + '-2.png';
      await page.screenshot({ path: out.shot2 });
    }
  } catch (e) {
    out.error = String(e).slice(0, 200);
  } finally {
    await context.close();
  }
  return out;
}

const firstPass = (r, sc) =>
  r.entered && (r.checks ?? []).every((c) => c.ok) && (sc.listMustNotContain ? !!r.listAbsent : true);
const secondPass = (r) => r.detailText2 !== undefined ? r.entered2 && (r.checks2 ?? []).every((c) => c.ok) : null;

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  const results = [];
  for (const sc of SCENARIOS) {
    const r = await runScenario(browser, sc);
    results.push(r);
    console.log('\n===== ' + sc.key + ' =====');
    console.log('SEED:', r.seed, '| CLICK:', r.click, '| REACHED_DETAIL:', r.entered, '| VERDICT:', firstPass(r, sc) ? 'PASS' : 'FAIL');
    if (sc.listMustNotContain) console.log("LIST_ABSENT('" + sc.listMustNotContain + "'):", r.listAbsent);
    console.log('DETAIL_TEXT(verbatim):', r.detailText ?? r.error ?? '(no detail)');
    console.log('CHECKS:', JSON.stringify(r.checks ?? []));
    if (r.detailText2 !== undefined) {
      console.log('SECOND(' + sc.second.title + '):', r.click2, '| REACHED:', r.entered2, '| VERDICT2:', secondPass(r) ? 'PASS' : 'FAIL');
      console.log('DETAIL_TEXT2(verbatim):', r.detailText2 ?? '(no detail)');
      console.log('CHECKS2:', JSON.stringify(r.checks2 ?? []));
    }
    console.log('PAGE_ERRORS:', r.pageErrors.length ? r.pageErrors.join(' || ') : '(none)');
  }
  await browser.close();
  console.log('\n===== SUMMARY (7 scenarios + 1 re-entry) =====');
  let fail = 0;
  for (const r of results) {
    const sc = SCENARIOS.find((s) => s.key === r.key);
    const p1 = firstPass(r, sc);
    if (!p1) fail++;
    let line = r.key + ': ' + (p1 ? 'PASS' : 'FAIL');
    const p2 = secondPass(r);
    if (p2 !== null) {
      if (!p2) fail++;
      line += ' | second(' + sc.second.title + '): ' + (p2 ? 'PASS' : 'FAIL');
    }
    console.log(line);
  }
  console.log(fail === 0 ? '\nALL_PASS' : '\nHAS_FAIL (' + fail + ')');
  process.exit(fail === 0 ? 0 : 1); // CI용 종료 코드 — FAIL 있으면 1
})();
