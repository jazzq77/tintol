// 기기 시간대와 무관하게 저장된 시각(16:00–17:00)이 그대로 보이는지 검증 — 뉴욕·서울 기기
// 실행: npm run verify:detail-tz   (앞의 verify-scenarios.mjs와 같은 전제조건)
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const argv = process.argv.slice(2);
const argOf = (flag, short, fallback) => {
  const i = argv.indexOf(flag), j = argv.indexOf(short);
  if (i >= 0 && argv[i + 1]) return argv[i + 1];
  if (j >= 0 && argv[j + 1]) return argv[j + 1];
  return fallback;
};
const BASE = argOf('--url', '-u', process.env.BASE_URL || 'http://127.0.0.1:8099');
const OUT_DIR = resolve(argOf('--out', '-o', process.env.SHOT_DIR || 'agent-runs'));
mkdirSync(OUT_DIR, { recursive: true });

const SEED = `
localStorage.setItem('tintol:shared-calendars:v1', JSON.stringify([
  { name: '가족 캘린더', members: 3, role: '소유자' },
  { id: 'cal-team-gajung', name: '가족 캘린더', members: 2, role: '편집자' },
  { id: 'cal-work', name: '회사 캘린더', members: 6, role: '편집자' },
]));
localStorage.setItem('tintol:events:v1', JSON.stringify([
  { id: 'e-legacy-1', title: '공유·X 일정', date: '2026-12-14', start: '09:00', end: '10:00', allDay: false, timezone: '서울', repeat: '없음', reminder: '없음', calendar: '공유·가족' },
  { id: 'e-legacy-4', title: '사라진 캘 일정', date: '2026-12-14', start: '16:00', end: '17:00', allDay: false, timezone: '서울', repeat: '없음', reminder: '없음', calendar: '공유·없는캘' },
]));
'seeded';
`;

async function run(browserTZLabel, browserTZ) {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: browserTZ });
  const page = await context.newPage();
  await page.clock.setFixedTime(new Date('2026-12-14T13:00:00Z')); // 앱은 오늘 날짜로 열리므로 시드 날짜에 고정 (서울·뉴욕 모두 14일)
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));

  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1200);
  await page.evaluate(SEED);
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(2500);

  const tzInfo = await page.evaluate(`Intl.DateTimeFormat().resolvedOptions().timeZone`);

  // 행 클릭 — 리프 텍스트 정확 매칭 (URL 추측 없음)
  const clickResult = await page.evaluate(`(() => {
    const els = [...document.querySelectorAll('div,span')];
    const leaf = els.filter(e => e.textContent.trim() === '사라진 캘 일정' && e.children.length === 0);
    if (!leaf.length) return 'NOT_FOUND';
    leaf[leaf.length - 1].click();
    return 'CLICKED';
  })();`);
  await page.waitForTimeout(1500);

  const afterClick = await page.evaluate(`(() => {
    const url = location.pathname + location.hash;
    const text = document.body.innerText.replace(/\\n+/g, ' | ');
    return JSON.stringify({ url, text: text.slice(0, 900) });
  })();`);
  const ac = JSON.parse(afterClick);

  const detailCheck = await page.evaluate(`(() => {
    const times = [...document.querySelectorAll('[aria-label]')].map(e => e.getAttribute('aria-label')).filter(l => /^(시작|종료) 시간/.test(l));
    return JSON.stringify({
      timeKept: times.includes('시작 시간 오후 04:00') && times.includes('종료 시간 오후 05:00'),
      timeLines: times,
    });
  })();`);
  const dc = JSON.parse(detailCheck);

  await page.screenshot({ path: OUT_DIR + '/detail-' + browserTZLabel + '.png' });

  console.log(`===RUN[${browserTZLabel}] browserTZ=${tzInfo}===`);
  console.log('CLICK_RESULT:', clickResult);
  console.log('URL:', ac.url);
  console.log('TIME_KEPT:', dc.timeKept);
  console.log('TIME_LINES:', JSON.stringify(dc.timeLines));
  console.log('PAGE_ERRORS:', errors.length ? errors.join(' || ') : '(none)');
  console.log('--- FULL DETAIL TEXT (verbatim) ---');
  console.log(ac.text);
  await browser.close();
  return { timeKept: dc.timeKept, reached: /edit/.test(ac.url) };
}

(async () => {
  const r1 = await run('newyork', 'America/New_York'); // 브라우저 TZ 뉴욕
  const r2 = await run('seoul', 'Asia/Seoul');          // 브라우저 TZ 서울
  const ok = r1.reached && r2.reached && r1.timeKept && r2.timeKept;
  console.log('===VERDICT===');
  console.log('reached_detail:', r1.reached && r2.reached);
  console.log('time_kept (NY browser):', r1.timeKept);
  console.log('time_kept (Seoul browser):', r2.timeKept);
  console.log(ok ? 'ALL_PASS' : 'HAS_FAIL');
  process.exit(ok ? 0 : 1);
})();
