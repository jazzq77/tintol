// 방법 A 콘솔 스니펫을 실제 웹 빌드에서 실행 — Playwright 헤드리스
// 1) 앱 열기 2) 스니펫 실행(page.evaluate) 3) 새로고침 → 마이그레이션 부팅 실행
// 4) before/after localStorage 덤프 + 콘솔 로그 캡처 5) 스크린샷
const { chromium } = require('playwright');

const BASE = 'http://127.0.0.1:8099';

// ── 가이드의 방법 A 스니펫 (그대로) ──
const SNIPPET = `
localStorage.setItem('oneaday:shared-calendars:v1', JSON.stringify([
  { name: '가족 캘린더', members: 3, role: '소유자' },
  { id: 'cal-team-gajung', name: '가족 캘린더', members: 2, role: '편집자' },
  { id: 'cal-work', name: '회사 캘린더', members: 6, role: '편집자' },
]));
localStorage.setItem('oneaday:events:v1', JSON.stringify([
  { id: 'e-legacy-1', title: '공유·X 일정', date: '2026-12-14', start: '09:00', end: '10:00', allDay: false, timezone: '서울', repeat: '없음', reminder: '없음', calendar: '공유·가족' },
  { id: 'e-legacy-2', title: '풀네임 일정', date: '2026-12-14', start: '11:00', end: '12:00', allDay: false, timezone: '서울', repeat: '없음', reminder: '없음', calendar: '가족 캘린더' },
  { id: 'e-legacy-3', title: '회사 일정', date: '2026-12-14', start: '14:00', end: '15:00', allDay: false, timezone: '서울', repeat: '없음', reminder: '없음', calendar: '회사 캘린더' },
  { id: 'e-legacy-4', title: '사라진 캘 일정', date: '2026-12-14', start: '16:00', end: '17:00', allDay: false, timezone: '서울', repeat: '없음', reminder: '없음', calendar: '공유·없는캘' },
  { id: 'e-legacy-5', title: '종일 개인 일정', date: '2026-12-14', start: '09:00', end: '10:00', allDay: true, timezone: '서울', repeat: '없음', reminder: '없음', calendar: '개인' },
  { id: '', title: '손상 항목', date: '2026-12-14' },
]));
'inserted';
`;

// 키 전체 덤프 함수 (페이지 컨텍스트에서 실행)
const DUMP = `
(() => {
  const keys = ['oneaday:events:v1', 'oneaday:shared-calendars:v1', 'oneaday:histories:v1', 'oneaday:recent-locations:v1'];
  const out = {};
  for (const k of keys) {
    const raw = localStorage.getItem(k);
    out[k] = raw ? JSON.parse(raw) : null;
  }
  return JSON.stringify(out);
})();
`;

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const consoleLogs = [];
  page.on('console', (m) => consoleLogs.push(`[${m.type()}] ${m.text()}`));
  page.on('pageerror', (e) => consoleLogs.push(`[PAGEERROR] ${e.message}`));

  // 1) 앱 열기 (첫 방문 — 시드 상태)
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);

  // before 덤프
  const before = JSON.parse(await page.evaluate(DUMP));

  // 2) 방법 A 스니펫 실행
  const insertResult = await page.evaluate(SNIPPET);

  // 스니펫 실행 직후(마이그레이션 전) 원시값 — 구형 데이터 그대로인지 확인
  const rawAfterInsert = await page.evaluate(`(() => {
    const ev = localStorage.getItem('oneaday:events:v1');
    const cal = localStorage.getItem('oneaday:shared-calendars:v1');
    const evParsed = JSON.parse(ev);
    const calParsed = JSON.parse(cal);
    return JSON.stringify({
      eventCalendarIds: evParsed.filter(e => e.id).map(e => ({ id: e.id, hasCalendarId: 'calendarId' in e, calendar: e.calendar ?? null })),
      calendarIds: calParsed.map(c => c.id ?? null),
    });
  })();`);

  // 3) 새로고침 → 마이그레이션 부팅 실행
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(2500);

  const after = JSON.parse(await page.evaluate(DUMP));

  // 화면 텍스트 캡처 (마이그레이션된 이름이 UI에 보이는지)
  const screenText = await page.evaluate(`document.body.innerText.replace(/\\n+/g, ' | ').slice(0, 1200)`);

  // 4) 스크린샷
  await page.screenshot({ path: '/home/user/oneaday/agent-runs/migration-web-after.png', fullPage: false });

  console.log('===INSERT_RESULT===');
  console.log(insertResult);
  console.log('===RAW_AFTER_INSERT(마이그레이션 전 원시값)===');
  console.log(rawAfterInsert);
  console.log('===BEFORE_DUMP===');
  console.log(JSON.stringify(before, null, 1));
  console.log('===AFTER_DUMP===');
  console.log(JSON.stringify(after, null, 1));
  console.log('===SCREEN_TEXT===');
  console.log(screenText);
  console.log('===CONSOLE_LOGS===');
  console.log(consoleLogs.slice(0, 25).join('\n'));

  await browser.close();
})();
