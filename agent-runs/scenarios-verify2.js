// 7개 시나리오 상세 화면 진입 자동화 (v2 — 이전 런의 클릭 실패 수정판)
// 원인: page.evaluate(문자열함수, 인자) 전달 방식이 undefined를 반환해 조기 리턴 → 클릭/진입 모두 미실행
// 수정: 이전 턴에서 실제 동작했던 IIFE + JSON.stringify 보간 방식으로 통일
// 검증 기준: 렌더된 상세 DOM 텍스트만 사용(시드·목록 행 텍스트 아님). 행 없음/타임아웃/미진입 = FAIL
const { chromium } = require('playwright');
const BASE = 'http://127.0.0.1:8099';
const BROWSER_TZ = 'America/New_York'; // 라벨이 앱 데이터 기반임을 증명하는 통제 조건

const CALS = JSON.stringify([
  { name: '가족 캘린더', members: 3, role: '소유자' },
  { id: 'cal-team-gajung', name: '가족 캘린더', members: 2, role: '편집자' },
  { id: 'cal-work', name: '회사 캘린더', members: 6, role: '편집자' },
]);

// 남은 7개 시나리오 (시나리오 8 '서울 시간'은 직전 턴에서 PASS 확인済이라 제외)
const SCENARIOS = [
  { key: 's1-legacy-prefix', title: '공유·X 일정',
    events: [{ id: 'e-s1', title: '공유·X 일정', date: '2026-12-14', start: '09:00', end: '10:00', allDay: false, timezone: '서울', repeat: '없음', reminder: '없음', calendar: '공유·가족' }],
    expect: ['공유·X 일정', '09:00–10:00', '서울 시간', '가족 캘린더'] },
  { key: 's2-legacy-fullname', title: '풀네임 일정',
    events: [{ id: 'e-s2', title: '풀네임 일정', date: '2026-12-14', start: '11:00', end: '12:00', allDay: false, timezone: '서울', repeat: '없음', reminder: '없음', calendar: '가족 캘린더' }],
    expect: ['풀네임 일정', '11:00–12:00', '서울 시간', '가족 캘린더'] },
  { key: 's3-legacy-unique', title: '회사 일정',
    events: [{ id: 'e-s3', title: '회사 일정', date: '2026-12-14', start: '14:00', end: '15:00', allDay: false, timezone: '서울', repeat: '없음', reminder: '없음', calendar: '회사 캘린더' }],
    expect: ['회사 일정', '14:00–15:00', '서울 시간', '회사 캘린더'] },
  { key: 's4-legacy-unknown', title: '사라진 캘 일정',
    events: [{ id: 'e-s4', title: '사라진 캘 일정', date: '2026-12-14', start: '16:00', end: '17:00', allDay: false, timezone: '서울', repeat: '없음', reminder: '없음', calendar: '공유·없는캘' }],
    expect: ['사라진 캘 일정', '16:00–17:00', '서울 시간', '개인'] },
  { key: 's5-legacy-personal', title: '종일 개인 일정',
    events: [{ id: 'e-s5', title: '종일 개인 일정', date: '2026-12-14', start: '09:00', end: '10:00', allDay: true, timezone: '서울', repeat: '없음', reminder: '없음', calendar: '개인' }],
    expect: ['종일 개인 일정', '종일', '서울 시간', '개인'] },
  { key: 's6-corrupt-discarded', title: '정상 일정 (손상 옆)',
    events: [
      { id: 'e-s6', title: '정상 일정 (손상 옆)', date: '2026-12-14', start: '13:00', end: '14:00', allDay: false, timezone: '서울', repeat: '없음', reminder: '없음', calendar: '개인' },
      { id: '', title: '손상 항목', date: '2026-12-14' },
    ],
    expect: ['정상 일정 (손상 옆)', '13:00–14:00', '서울 시간'],
    listMustNotContain: '손상 항목' },
  { key: 's7-same-name-cals', title: 'A캘 일정',
    events: [
      { id: 'e-s7a', title: 'A캘 일정', date: '2026-12-14', start: '10:00', end: '11:00', allDay: false, timezone: '서울', repeat: '없음', reminder: '없음', calendar: '공유·가족' },
      { id: 'e-s7b', title: 'B캘 일정', date: '2026-12-14', start: '18:00', end: '19:00', allDay: false, timezone: '서울', repeat: '없음', reminder: '없음', calendarId: 'cal-team-gajung' },
    ],
    expect: ['A캘 일정', '10:00–11:00', '서울 시간', '가족 캘린더'],
    second: { title: 'B캘 일정', expect: ['B캘 일정', '18:00–19:00', '서울 시간', '가족 캘린더'] } },
];

const seedExpr = (sc) =>
  '(() => {' +
  "localStorage.setItem('oneaday:shared-calendars:v1', " + JSON.stringify(CALS) + ');' +
  "localStorage.setItem('oneaday:events:v1', " + JSON.stringify(JSON.stringify(sc.events)) + ');' +
  "return 'SEEDED'; })()";

const clickExpr = (title) =>
  '(() => { const title = ' + JSON.stringify(title) + ';' +
  "const els = [...document.querySelectorAll('div,span')];" +
  'const leaf = els.filter(e => e.textContent.trim() === title && e.children.length === 0);' +
  "if (!leaf.length) return 'ROW_NOT_FOUND';" +
  'leaf[leaf.length - 1].click();' +
  "return 'CLICKED'; })()";

const LIST_EXPR = "(() => document.body.innerText.replace(/\\n+/g, ' | '))()";
const isDetail = (t) => t.includes('수정') && t.includes('삭제') && t.includes('‹ 14일 목록');

async function enterDetail(page, title) {
  const clicked = await page.evaluate(clickExpr(title));
  if (clicked !== 'CLICKED') return { click: clicked, entered: false };
  let entered = true;
  try {
    await page.waitForSelector('text=수정', { timeout: 8000 });
    await page.waitForTimeout(600);
  } catch {
    entered = false; // 타임아웃 = 미진입
  }
  const text = entered ? await page.evaluate(LIST_EXPR) : null;
  return { click: clicked, entered, text };
}

async function runScenario(browser, sc) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: BROWSER_TZ });
  const page = await context.newPage();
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
    out.shot = '/home/user/oneaday/agent-runs/scn-' + sc.key + '.png';
    await page.screenshot({ path: out.shot });

    if (sc.second && out.entered) {
      // ‹ 14일 목록으로 복귀 후 두 번째 일정 상세 진입
      await page.evaluate("(() => { const els = [...document.querySelectorAll('div,span')]; const back = els.filter(e => e.textContent.includes('14일 목록') && e.children.length === 0); back[back.length - 1]?.click(); })()");
      await page.waitForTimeout(1200);
      const d2 = await enterDetail(page, sc.second.title);
      out.click2 = d2.click;
      out.entered2 = d2.entered;
      out.detailText2 = d2.text ? d2.text.slice(0, 600) : null;
      out.checks2 = d2.text ? sc.second.expect.map((e) => ({ exp: e, ok: d2.text.includes(e) })) : [];
      out.shot2 = '/home/user/oneaday/agent-runs/scn-' + sc.key + '-2.png';
      await page.screenshot({ path: out.shot2 });
    }
  } catch (e) {
    out.error = String(e).slice(0, 200);
  } finally {
    await context.close();
  }
  return out;
}

(async () => {
  const browser = await chromium.launch();
  const results = [];
  for (const sc of SCENARIOS) {
    const r = await runScenario(browser, sc);
    results.push(r);
    const p1 = r.entered && (r.checks ?? []).every((c) => c.ok) && (sc.listMustNotContain ? !!r.listAbsent : true);
    console.log('\n===== ' + sc.key + ' =====');
    console.log('SEED:', r.seed, '| CLICK:', r.click, '| REACHED_DETAIL:', r.entered, '| VERDICT:', p1 ? 'PASS' : 'FAIL');
    if (sc.listMustNotContain) console.log("LIST_ABSENT('" + sc.listMustNotContain + "'):", r.listAbsent);
    console.log('DETAIL_TEXT(verbatim):', r.detailText ?? r.error ?? '(no detail)');
    console.log('CHECKS:', JSON.stringify(r.checks ?? []));
    if (r.detailText2 !== undefined) {
      const p2 = r.entered2 && (r.checks2 ?? []).every((c) => c.ok);
      console.log('SECOND(' + sc.second.title + '):', r.click2, '| REACHED:', r.entered2, '| VERDICT2:', p2 ? 'PASS' : 'FAIL');
      console.log('DETAIL_TEXT2(verbatim):', r.detailText2 ?? '(no detail)');
      console.log('CHECKS2:', JSON.stringify(r.checks2 ?? []));
    }
    console.log('PAGE_ERRORS:', r.pageErrors.length ? r.pageErrors.join(' || ') : '(none)');
  }
  await browser.close();
  console.log('\n===== SUMMARY (7 scenarios + 1 re-entry) =====');
  for (const r of results) {
    const sc = SCENARIOS.find((s) => s.key === r.key);
    const p1 = r.entered && (r.checks ?? []).every((c) => c.ok) && (sc.listMustNotContain ? !!r.listAbsent : true);
    let line = r.key + ': ' + (p1 ? 'PASS' : 'FAIL');
    if (r.detailText2 !== undefined) {
      const p2 = r.entered2 && (r.checks2 ?? []).every((c) => c.ok);
      line += ' | second(' + sc.second.title + '): ' + (p2 ? 'PASS' : 'FAIL');
    }
    console.log(line);
  }
})();
