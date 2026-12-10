// 틴톨 스토어 스크린샷 캡처 — 웹 빌드(dist)를 390x844@3x(iPhone 6.7" 규격 1170x2532)로 캡처
// 시드는 scripts/verify-scenarios.mjs의 검증된 방식(레거시 이름 → 마이그레이션)과 동일
// 실행: 서버 기동 후 `node scripts/make-screenshots.mjs`
import { chromium } from 'playwright';
import fs from 'fs';

const BASE = process.env.BASE_URL || 'http://127.0.0.1:8099';
// 뷰포트 환경변수 오버라이드: VIEW=430x932 → @3x 1290x2796 (iPhone 6.7" 규격)
const [VW, VH] = (process.env.VIEW || '390x844').split('x').map(Number);
const TAG = process.env.TAG || '';
const OUT = 'stores/screenshots';
fs.mkdirSync(OUT, { recursive: true });

// 12/14 데모 일정 + 공유 캘린더 + 히스토리 시드 (레거시 calendar 이름 문자열 → 앱이 마이그레이션)
const CALS = JSON.stringify([{ name: '가족 캘린더', members: 3, role: '소유자' }]);
const EVENTS = JSON.stringify([
  { id: 'e-shot-1', title: '프로젝트 최종 마감(확정)', date: '2026-12-14', start: '09:00', end: '10:00', allDay: false, timezone: '서울', repeat: '없음', reminder: '없음', calendar: '개인', location: '강남 사무실 4층 회의실', memo: '' },
  { id: 'e-shot-2', title: '가족 저녁 식사', date: '2026-12-15', start: '19:00', end: '20:30', allDay: false, timezone: '서울', repeat: '없음', reminder: '없음', calendar: '공유·가족' },
]);
const HISTS = JSON.stringify({
  '2026-12-14': [
    { year: 2025, label: '1년 전', time: '14:00', title: '연말 전시 관람', calendar: '개인' },
    { year: 2022, label: '4년 전', time: '종일', title: '겨울 여행', calendar: '개인' },
  ],
});

const clickLeaf = (page, text) =>
  page.evaluate(`(() => {
    const els = [...document.querySelectorAll('div,span,p')];
    const leaf = els.filter(e => e.textContent.trim() === ${JSON.stringify(text)} && e.children.length === 0);
    if (!leaf.length) return 'NOT_FOUND';
    leaf[leaf.length - 1].click();
    return 'CLICKED';
  })()`);

const browser = await chromium.launch();
const ctx = await browser.newContext({
  viewport: { width: VW, height: VH },
  deviceScaleFactor: 3,
  locale: 'ko-KR',
  timezoneId: 'Asia/Seoul',
});
const page = await ctx.newPage();
const pageErrors = [];
page.on('pageerror', (e) => pageErrors.push(String(e)));

await page.goto(BASE, { waitUntil: 'networkidle' });
await page.evaluate(`((c, e, h) => {
  localStorage.setItem('tintol:shared-calendars:v1', c);
  localStorage.setItem('tintol:events:v1', e);
  localStorage.setItem('tintol:histories:v1', h);
})(${JSON.stringify(CALS)}, ${JSON.stringify(EVENTS)}, ${JSON.stringify(HISTS)})`);
await page.reload({ waitUntil: 'networkidle' });
await page.waitForTimeout(2500);
await page.screenshot({ path: `${OUT}/${TAG}01-today-list.png` });

console.log('detail:', await clickLeaf(page, '프로젝트 최종 마감(확정)'));
await page.waitForTimeout(1200);
await page.screenshot({ path: `${OUT}/${TAG}02-detail.png` });

console.log('edit:', await clickLeaf(page, '수정'));
await page.waitForTimeout(1200);
await page.screenshot({ path: `${OUT}/${TAG}03-edit.png` });

console.log('cancel:', await clickLeaf(page, '취소'));
await page.waitForTimeout(1000);
console.log('shared-tab:', await clickLeaf(page, '공유'));
await page.waitForTimeout(1500);
await page.screenshot({ path: `${OUT}/${TAG}04-shared.png` });

console.log('PAGE_ERRORS:', pageErrors.length ? pageErrors : '(none)');
await browser.close();
console.log('SHOTS_OK');
