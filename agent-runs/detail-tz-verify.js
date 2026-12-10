// 상세 화면 진입 자동화 — '사라진 캘 일정' 행 클릭 → 상세 DOM에서 '서울 시간' 검증
// 시간대 통제: browserTZ를 America/New_York로 설정 → 라벨이 앱 데이터 기반임을 증명 (브라우저 로케일 아님)
// 2차 런: Asia/Seoul로 반복해 동일 결과 확인
const { chromium } = require('playwright');
const BASE = 'http://127.0.0.1:8099';

const SEED = `
localStorage.setItem('oneaday:shared-calendars:v1', JSON.stringify([
  { name: '가족 캘린더', members: 3, role: '소유자' },
  { id: 'cal-team-gajung', name: '가족 캘린더', members: 2, role: '편집자' },
  { id: 'cal-work', name: '회사 캘린더', members: 6, role: '편집자' },
]));
localStorage.setItem('oneaday:events:v1', JSON.stringify([
  { id: 'e-legacy-1', title: '공유·X 일정', date: '2026-12-14', start: '09:00', end: '10:00', allDay: false, timezone: '서울', repeat: '없음', reminder: '없음', calendar: '공유·가족' },
  { id: 'e-legacy-4', title: '사라진 캘 일정', date: '2026-12-14', start: '16:00', end: '17:00', allDay: false, timezone: '서울', repeat: '없음', reminder: '없음', calendar: '공유·없는캘' },
]));
'seeded';
`;

async function run(browserTZLabel, browserTZ) {
  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    timezoneId: browserTZ, // 브라우저 시간대 통제
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));

  // 1) 앱 열기 → Method A 시드 → 새로고침 (마이그레이션 체인 실행)
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1200);
  await page.evaluate(SEED);
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(2500);

  // 브라우저 시간대 확인 (페이지 컨텍스트)
  const tzInfo = await page.evaluate(`Intl.DateTimeFormat().resolvedOptions().timeZone`);

  // 2) '사라진 캘 일정' 행을 보이는 텍스트로 찾아 클릭 — URL 추측 없음
  const clickResult = await page.evaluate(`(() => {
    const els = [...document.querySelectorAll('div,span')];
    // 리프 노드 중 정확히 '사라진 캘 일정' 텍스트인 요소
    const leaf = els.filter(e => e.textContent.trim() === '사라진 캘 일정' && e.children.length === 0);
    if (!leaf.length) return 'NOT_FOUND';
    // 리프에서 클릭 가능한 조상(행)까지 전파 — 리프 자체 클릭 시도
    leaf[leaf.length - 1].click();
    return 'CLICKED';
  })();`);
  await page.waitForTimeout(1500);

  // 상세 진입 판정: URL에 detail 경로가 있거나, 화면에 '일정 상세' 라벨이 있으면 성공
  const afterClick = await page.evaluate(`(() => {
    const url = location.pathname + location.hash;
    const text = document.body.innerText.replace(/\\n+/g, ' | ');
    return JSON.stringify({ url, hasDetailLabel: text.includes('일정 상세'), text: text.slice(0, 900) });
  })();`);
  const ac = JSON.parse(afterClick);

  // 3) 상세 DOM에서 시간 필드·전체 텍스트 캡처, '서울 시간' 정확 문자열 검색
  const detailCheck = await page.evaluate(`(() => {
    const text = document.body.innerText;
    return JSON.stringify({
      hasSeoulTime: text.includes('서울 시간'),
      timeLines: text.split('\\n').filter(l => l.includes('시간') || /\\d{2}:\\d{2}–\\d{2}:\\d{2}/.test(l)),
    });
  })();`);
  const dc = JSON.parse(detailCheck);

  // 4) 상태 스크린샷
  const shot = `/home/user/oneaday/agent-runs/detail-${browserTZLabel}.png`;
  await page.screenshot({ path: shot });

  console.log(`===RUN[${browserTZLabel}] browserTZ=${tzInfo}===`);
  console.log('CLICK_RESULT:', clickResult);
  console.log('URL:', ac.url, '| hasDetailLabel:', ac.hasDetailLabel);
  console.log('HAS_서울_시간:', dc.hasSeoulTime);
  console.log('TIME_LINES:', JSON.stringify(dc.timeLines));
  console.log('PAGE_ERRORS:', errors.length ? errors.join(' || ') : '(none)');
  console.log('--- FULL DETAIL TEXT (verbatim) ---');
  console.log(ac.text);

  await browser.close();
  return { hasSeoulTime: dc.hasSeoulTime, reached: ac.hasDetailLabel || /detail/.test(ac.url) };
}

(async () => {
  const r1 = await run('newyork', 'America/New_York'); // 1차: 브라우저 TZ 뉴욕
  const r2 = await run('seoul', 'Asia/Seoul');         // 2차: 브라우저 TZ 서울
  console.log('===VERDICT===');
  console.log('reached_detail:', r1.reached && r2.reached);
  console.log('seoul_time_label_shown (NY browser):', r1.hasSeoulTime);
  console.log('seoul_time_label_shown (Seoul browser):', r2.hasSeoulTime);
})();
