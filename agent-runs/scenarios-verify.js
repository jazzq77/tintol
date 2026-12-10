// 7개 시나리오 상세 화면 진입 자동화 — 각 시나리오별로:
// 1) 시드 → 새로고침(마이그레이션 체인) 2) 목록 행 클릭 3) 상세 전용 셀렉터 대기
// 4) 렌더된 DOM 텍스트 캡처 → 기대값 비교 5) 스크린샷 저장 6) 상세 진입 여부 기록
// 실패 기준: 행 없음 / 시간초과 / 상세 미진입 / 기대 문자열 불일치
const { chromium } = require('playwright');
const BASE = 'http://127.0.0.1:8099';
const BROWSER_TZ = 'America/New_York'; // 라벨이 앱 데이터 기반임을 증명하는 통제 조건

const CALS = JSON.stringify([
  { name: '가족 캘린더', members: 3, role: '소유자' },
  { id: 'cal-team-gajung', name: '가족 캘린더', members: 2, role: '편집자' },
  { id: 'cal-work', name: '회사 캘린더', members: 6, role: '편집자' },
]);

// ── 7개 시나리오: 각각 독립 시드 + 클릭할 행 + 상세에서 기대하는 텍스트 ──
const SCENARIOS = [
  {
    key: 'legacy-prefix-name', // 시나리오 1
    title: '공유·X 일정',
    events: [
      { id: 'e-s1', title: '공유·X 일정', date: '2026-12-14', start: '09:00', end: '10:00', allDay: false, timezone: '서울', repeat: '없음', reminder: '없음', calendar: '공유·가족' },
    ],
    expect: ['공유·X 일정', '2026년 12월 14일 월요일', '09:00–10:00', '서울 시간', '개인'], // 캘린더 라벨은 아래 동적으로 교체
    calLabel: '가족 캘린더',
  },
  {
    key: 'legacy-full-name', // 시나리오 2
    title: '풀네임 일정',
    events: [
      { id: 'e-s2', title: '풀네임 일정', date: '2026-12-14', start: '11:00', end: '12:00', allDay: false, timezone: '서울', repeat: '없음', reminder: '없음', calendar: '가족 캘린더' },
    ],
    expect: ['풀네임 일정', '11:00–12:00', '서울 시간', '가족 캘린더'],
  },
  {
    key: 'legacy-unique-name', // 시나리오 3
    title: '회사 일정',
    events: [
      { id: 'e-s3', title: '회사 일정', date: '2026-12-14', start: '14:00', end: '15:00', allDay: false, timezone: '서울', repeat: '없음', reminder: '없음', calendar: '회사 캘린더' },
    ],
    expect: ['회사 일정', '14:00–15:00', '서울 시간', '회사 캘린더'],
  },
  {
    key: 'legacy-unknown-name', // 시나리오 4
    title: '사라진 캘 일정',
    events: [
      { id: 'e-s4', title: '사라진 캘 일정', date: '2026-12-14', start: '16:00', end: '17:00', allDay: false, timezone: '서울', repeat: '없음', reminder: '없음', calendar: '공유·없는캘' },
    ],
    expect: ['사라진 캘 일정', '16:00–17:00', '서울 시간', '개인'],
  },
  {
    key: 'legacy-personal', // 시나리오 5
    title: '종일 개인 일정',
    events: [
      { id: 'e-s5', title: '종일 개인 일정', date: '2026-12-14', start: '09:00', end: '10:00', allDay: true, timezone: '서울', repeat: '없음', reminder: '없음', calendar: '개인' },
    ],
    expect: ['종일 개인 일정', '종일', '서울 시간', '개인'],
  },
  {
    key: 'corrupt-item-discarded', // 시나리오 6 — 목록에서 손상 항목 부재 + 정상 항목 상세 진입
    title: '정상 일정 (손상 옆)',
    events: [
      { id: 'e-s6', title: '정상 일정 (손상 옆)', date: '2026-12-14', start: '13:00', end: '14:00', allDay: false, timezone: '서울', repeat: '없음', reminder: '없음', calendar: '개인' },
      { id: '', title: '손상 항목', date: '2026-12-14' },
    ],
    expect: ['정상 일정 (손상 옆)', '13:00–14:00', '서울 시간'],
    // 목록에서 '손상 항목'이 렌더되지 않는지도 추가 확인
    listMustNotContain: '손상 항목',
  },
  {
    key: 'same-name-calendars', // 시나리오 7 — 동명 캘린더 2개: 두 이벤트 모두 '가족 캘린더' 라벨 표시
    title: 'A캘 일정',
    events: [
      { id: 'e-s7a', title: 'A캘 일정', date: '2026-12-14', start: '10:00', end: '11:00', allDay: false, timezone: '서울', repeat: '없음', reminder: '없음', calendar: '공유·가족' },
      { id: 'e-s7b', title: 'B캘 일정', date: '2026-12-14', start: '18:00', end: '19:00', allDay: false, timezone: '서울', repeat: '없음', reminder: '없음', calendarId: 'cal-team-gajung' },
    ],
    expect: ['A캘 일정', '10:00–11:00', '서울 시간', '가족 캘린더'],
    secondEvent: { title: 'B캘 일정', expect: ['B캘 일정', '18:00–19:00', '서울 시간', '가족 캘린더'] },
  },
];

function seedScript(sc) {
  return `
localStorage.setItem('oneaday:shared-calendars:v1', '${CALS.replaceAll("'", "\\'")}');
localStorage.setItem('oneaday:events:v1', JSON.stringify(${JSON.stringify(sc.events)}));
'seeded';
`;
}

async function runScenario(browser, sc) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    timezoneId: BROWSER_TZ,
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));

  const result = { key: sc.key, rows: [], reached: false, pageErrors: errors };

  try {
    // 1) 앱 열기 → 시드 → 새로고침
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await page.waitForTimeout(1000);
    await page.evaluate(seedScript(sc));
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForTimeout(2500);

    // 목록 상태 캡처 (손상 항목 부재 검증용)
    const listText = await page.evaluate(`document.body.innerText.replace(/\\n+/g, ' | ')`);
    result.listText = listText.slice(0, 700);
    if (sc.listMustNotContain) {
      result.listAbsent = !listText.includes(sc.listMustNotContain);
    }

    // 2) 대상 행 클릭 — 리프 텍스트 정확 매칭
    const clicked = await page.evaluate(`(title) => {
      const els = [...document.querySelectorAll('div,span')];
      const leaf = els.filter(e => e.textContent.trim() === title && e.children.length === 0);
      if (!leaf.length) return 'ROW_NOT_FOUND';
      leaf[leaf.length - 1].click();
      return 'CLICKED';
    }`, sc.title);
    result.click = clicked;
    if (clicked !== 'CLICKED') return result;

    // 3) 상세 전용 셀렉터 대기 — 상세 화면에만 있는 '삭제'+'수정' 버튼 쌍
    await page.waitForSelector('text=수정', { timeout: 8000 });
    await page.waitForTimeout(600);
    result.reached = true;

    // 4) 렌더된 DOM 텍스트 캡처 → 기대값 비교 (list-row 텍스트 아닌 상세 화면 텍스트)
    const detailText = await page.evaluate(`document.body.innerText.replace(/\\n+/g, ' | ')`);
    result.detailText = detailText.slice(0, 700);
    let expected = [...sc.expect];
    if (sc.calLabel) {
      // '개인' 자리에 실제 매핑 라벨이 올 수 있어 동적 교체 (시나리오 1)
      expected = expected.map((e) => (e === '개인' ? sc.calLabel : e));
    }
    result.checks = expected.map((exp) => ({ exp, ok: detailText.includes(exp) }));

    // 5) 스크린샷
    result.shot = `/home/user/oneaday/agent-runs/scn-${sc.key}.png`;
    await page.screenshot({ path: result.shot });

    // 6) 시나리오 7: 두 번째 이벤트도 상세 진입 재검증
    if (sc.secondEvent) {
      await page.evaluate(`(() => {
        const els = [...document.querySelectorAll('div,span')];
        const back = els.filter(e => e.textContent.includes('14일 목록') && e.children.length === 0);
        back[back.length - 1]?.click();
      })();`);
      await page.waitForTimeout(1200);
      const c2 = await page.evaluate(`(title) => {
        const els = [...document.querySelectorAll('div,span')];
        const leaf = els.filter(e => e.textContent.trim() === title && e.children.length === 0);
        if (!leaf.length) return 'ROW_NOT_FOUND';
        leaf[leaf.length - 1].click();
        return 'CLICKED';
      }`, sc.secondEvent.title);
      result.click2 = c2;
      if (c2 === 'CLICKED') {
        await page.waitForSelector('text=수정', { timeout: 8000 });
        await page.waitForTimeout(600);
        const t2 = await page.evaluate(`document.body.innerText.replace(/\\n+/g, ' | ')`);
        result.detailText2 = t2.slice(0, 700);
        result.checks2 = sc.secondEvent.expect.map((exp) => ({ exp, ok: t2.includes(exp) }));
        result.shot2 = `/home/user/oneaday/agent-runs/scn-${sc.key}-2.png`;
        await page.screenshot({ path: result.shot2 });
      }
    }
  } catch (e) {
    result.error = String(e).slice(0, 200);
  } finally {
    await context.close();
  }
  return result;
}

(async () => {
  const browser = await chromium.launch();
  const all = [];
  for (const sc of SCENARIOS) {
    const r = await runScenario(browser, sc);
    all.push(r);
    const pass =
      r.reached && (r.checks ?? []).every((c) => c.ok) && (!sc.listMustNotContain || r.listAbsent);
    console.log(`\n===== ${sc.key} =====`);
    console.log('CLICK:', r.click ?? '(none)', '| REACHED_DETAIL:', r.reached, '| VERDICT:', pass ? 'PASS' : 'FAIL');
    if (sc.listMustNotContain) console.log(`LIST_ABSENT('${sc.listMustNotContain}'):`, r.listAbsent);
    console.log('DETAIL_TEXT:', r.detailText ?? r.error ?? '(no detail)');
    console.log('CHECKS:', JSON.stringify(r.checks ?? []));
    if (r.detailText2) {
      const pass2 = (r.checks2 ?? []).every((c) => c.ok);
      console.log('SECOND_EVENT:', r.click2, '| VERDICT2:', pass2 ? 'PASS' : 'FAIL');
      console.log('DETAIL_TEXT2:', r.detailText2);
      console.log('CHECKS2:', JSON.stringify(r.checks2 ?? []));
    }
    console.log('PAGE_ERRORS:', r.pageErrors.length ? r.pageErrors.join(' || ') : '(none)');
  }
  await browser.close();
  console.log('\n===== SUMMARY =====');
  for (const r of all) {
    const pass = r.reached && (r.checks ?? []).every((c) => c.ok) && (!SCENARIOS.find((s) => s.key === r.key).listMustNotContain || r.listAbsent);
    console.log(`${r.key}: ${pass ? 'PASS' : 'FAIL'} (reached=${r.reached}, shots=${r.shot ? 1 : 0}${r.shot2 ? '+1' : ''})`);
  }
})();
