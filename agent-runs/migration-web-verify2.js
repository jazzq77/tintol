// 보강 확인: 공유 탭(동명 캘린더 별도 카드) + 일정 상세(매핑된 캘린더·시간대) 캡처
const { chromium } = require('playwright');
const BASE = 'http://127.0.0.1:8099';

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));

  // 1) 구형 데이터 다시 주입 (독립 실행 보장) + 새로고침
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1200);
  await page.evaluate(`localStorage.setItem('oneaday:shared-calendars:v1', JSON.stringify([
    { name: '가족 캘린더', members: 3, role: '소유자' },
    { id: 'cal-team-gajung', name: '가족 캘린더', members: 2, role: '편집자' },
    { id: 'cal-work', name: '회사 캘린더', members: 6, role: '편집자' },
  ]));
  localStorage.setItem('oneaday:events:v1', JSON.stringify([
    { id: 'e-legacy-1', title: '공유·X 일정', date: '2026-12-14', start: '09:00', end: '10:00', allDay: false, timezone: '서울', repeat: '없음', reminder: '없음', calendar: '공유·가족' },
    { id: 'e-legacy-5', title: '종일 개인 일정', date: '2026-12-14', start: '09:00', end: '10:00', allDay: true, timezone: '서울', repeat: '없음', reminder: '없음', calendar: '개인' },
  ])); location.reload(); 'ok';`);
  await page.waitForTimeout(2500);

  // 2) 오늘 화면: 상세 진입 확인용 텍스트
  const todayText = await page.evaluate(`document.body.innerText.replace(/\\n+/g, ' | ')`);

  // 3) 공유 탭 클릭 → 동명 캘린더 카드 확인
  await page.evaluate(`(() => {
    const els = [...document.querySelectorAll('div,span')];
    const t = els.filter(e => e.textContent.trim() === '공유' && e.children.length === 0);
    t[t.length - 1]?.click();
    return 'clicked';
  })();`);
  await page.waitForTimeout(1500);
  const sharedText = await page.evaluate(`document.body.innerText.replace(/\\n+/g, ' | ').slice(0, 900)`);
  await page.screenshot({ path: '/home/user/oneaday/agent-runs/migration-web-shared.png' });

  // 4) 오늘 탭 복귀 → 첫 일정 행 클릭 → 상세(캘린더·시간대 표시) 확인
  await page.evaluate(`(() => {
    const els = [...document.querySelectorAll('div,span')];
    const t = els.filter(e => e.textContent.trim() === '오늘' && e.children.length === 0);
    t[t.length - 1]?.click();
    return 'back';
  })();`);
  await page.waitForTimeout(1200);
  await page.evaluate(`(() => {
    const els = [...document.querySelectorAll('div')];
    const row = els.find(e => e.textContent.includes('공유·X 일정') && e.textContent.includes('09:00–10:00'));
    row?.click();
    return 'row';
  })();`);
  await page.waitForTimeout(1200);
  const detailText = await page.evaluate(`document.body.innerText.replace(/\\n+/g, ' | ').slice(0, 900)`);
  await page.screenshot({ path: '/home/user/oneaday/agent-runs/migration-web-detail.png' });

  console.log('===PAGE_ERRORS===', errors.length ? errors.join(' || ') : '(none)');
  console.log('===SHARED_TAB_TEXT==='); console.log(sharedText);
  console.log('===DETAIL_TEXT==='); console.log(detailText);
  await browser.close();
})();
