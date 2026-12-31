#!/usr/bin/env node
// 실제 화면 조작 검증 — 월·주·일 보기, 약속 추가·저장 유지, 10년 보기, 책장 넘기기, 곤충, 양력·음력 반복 수정/삭제, 설정
// 전제: npx expo export --platform web && npx serve dist -s -l 8099
// 실행: npm run verify:app [-- --url http://127.0.0.1:8099 --out /tmp/shots]
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const arg = (f, d) => (process.argv.includes(f) ? process.argv[process.argv.indexOf(f) + 1] : d);
const BASE = arg('--url', 'http://127.0.0.1:8099');
const OUT = arg('--out', '/tmp/tintol-shots');
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
const ctx = await browser.newContext({ viewport: { width: 360, height: 740 }, hasTouch: true, timezoneId: 'Asia/Seoul', locale: 'ko-KR' });
const page = await ctx.newPage();
await page.clock.install({ time: new Date('2026-12-24T09:41:00+09:00') });
page.setDefaultTimeout(6000);
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));

let fail = 0;
const t = (name, ok) => { console.log((ok ? 'PASS ' : 'FAIL ') + name); if (!ok) fail++; };
const vis = (x) => (typeof x === 'string' ? page.getByText(x, { exact: true }) : page.getByText(x)).filter({ visible: true });
const tap = async (x) => { await vis(x).last().click(); await page.waitForTimeout(500); };
const label = async (x) => { await page.getByLabel(x, { exact: true }).filter({ visible: true }).last().click(); await page.waitForTimeout(/^(이전|다음)$/.test(x) ? 1000 : 650); }; // 책장이 다 넘어갈 때까지
const block = async (x) => (await page.getByLabel(`${x} 수정`, { exact: true }).filter({ visible: true }).count()) > 0; // 시간표·목록의 약속
const has = async (x) => (await vis(x).count()) > 0;
const goToday = async () => { await vis('오늘').first().click(); await page.waitForTimeout(500); }; // 안내 문장이 아니라 오른쪽 위 버튼
const shot = (n) => page.screenshot({ path: `${OUT}/${n}.png` });
const cdp = await ctx.newCDPSession(page);
const swipe = async (dx, dy = 0) => { // 손가락으로 밀기
  const at = (k) => ({ x: 180 - dx / 2 + dx * k, y: 330 - dy / 2 + dy * k });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at(0)] });
  for (let i = 1; i <= 10; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [at(i / 10)] }); await page.waitForTimeout(30); }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(700);
};
const spin = async (which, rows) => { // 시간 칸을 rows줄만큼 굴리기
  await page.getByLabel(which, { exact: true }).filter({ visible: true }).evaluate((el, by) => { const box = [el, ...el.querySelectorAll('*')].find((x) => x.scrollHeight > x.clientHeight + 40 && getComputedStyle(x).overflowY !== 'visible'); box.scrollTop += by * 46; }, rows);
  await page.waitForTimeout(450);
};
const color = (x) => vis(x).first().evaluate((el) => getComputedStyle(el).color);
const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem('tintol:events:v1') ?? '[]'));
const title = (x) => page.getByPlaceholder('예: 민지랑 저녁').filter({ visible: true }).fill(x);
const reload = async () => { await page.goto(BASE, { waitUntil: 'networkidle' }); await page.waitForTimeout(800); };

try {
  await reload();
  t('첫 실행: 이번 달 달력, 오늘의 10년 기록은 비어 있음', (await has('12월')) && (await has('10년간의 12월 24일')) && (await has('2017–2026 · 0개 해에 약속 0개')) && (await vis('약속 없음').count()) === 10);
  t('음력은 1·10·20일에만 표시', (await has('11.1')) && (await has('11.10')) && (await has('11.20')));
  t('아래 탭이 없고 설정은 오른쪽 위에', !(await has('캘린더')) && (await page.getByLabel('설정', { exact: true }).boundingBox()).x > 290);
  t('토요일은 파랑, 일요일은 주황, 평일은 그대로', (await color('토')) === 'rgb(61, 116, 214)' && (await color('26')) === 'rgb(61, 116, 214)' && (await color('27')) === 'rgb(208, 95, 67)' && (await color('25')) === 'rgb(29, 28, 26)');
  await shot('01-month');

  // 책장 넘기기
  t('아침에 처음 열면 인사', await has('좋은 아침'));
  await swipe(-200);
  t('월 보기: 왼쪽으로 밀면 다음 달', (await has('1월')) && (await has('2027')));
  await swipe(200);
  t('월 보기: 오른쪽으로 밀면 이전 달', (await has('12월')) && (await has('2026')));
  await swipe(-40);
  t('조금만 밀면 제자리로 돌아옴', await has('12월'));
  await swipe(-30, -200);
  t('위아래로 밀 때는 넘어가지 않음', await has('12월'));
  await page.evaluate(() => document.querySelectorAll('*').forEach((el) => el.scrollTop && (el.scrollTop = 0)));
  const next = page.getByLabel('다음', { exact: true });
  await next.click(); await next.click(); await next.click(); await page.waitForTimeout(700);
  t('버튼을 빠르게 세 번 누르면 세 달', (await has('3월')) && (await has('2027')));
  await goToday();
  await label('주 보기'); await swipe(-200);
  t('주 보기: 밀어서 다음 주', await has('12월 5주'));
  await swipe(200); await label('일 보기'); await swipe(200);
  t('일 보기: 밀어서 이전 날', await has('12월 23일 수요일'));
  await swipe(-200); await label('월 보기');

  // 곤충
  t('인사는 스크롤 뒤 사라지고 다시 나오지 않음', !(await has('좋은 아침')));
  await label('꿀벌, 오늘 약속 듣기');
  t('곤충을 누르면 오늘 약속이 없다고 알려줌', await has('오늘은 약속이 없어요'));
  await label('닫기');
  t('바깥을 누르면 말풍선이 닫힘', !(await has('오늘은 약속이 없어요')));

  await label('약속 추가');
  t('새 약속 창: 고른 날짜, 오전 8~9시', (await page.getByLabel('시작 날짜 2026. 12. 24.').count()) === 1 && (await page.getByLabel('종료 시간 오전 09:00').count()) === 1);
  await tap('저장');
  t('제목 없이는 저장되지 않음', (await has('제목을 입력해 주세요')) && (await stored()).length === 0);
  await title('치과 예약');
  await page.getByLabel(/^시작 시간/).click(); await page.waitForTimeout(300); await spin('시작 시', 6); await spin('시작 분', 5);
  await shot('02-time');
  t('시작을 옮기면 종료도 1시간 뒤로', (await page.getByLabel('종료 시간 오후 03:25').count()) === 1);
  await spin('시작 시', 10);
  t('11시를 지나 굴리면 오전으로 바뀜', (await page.getByLabel('시작 시간 오전 12:25').count()) === 1);
  await spin('시작 시', -10); await spin('시작 분', -1); await spin('시작 분', 1);
  t('반대로 굴리면 오후로 돌아옴', (await page.getByLabel('시작 시간 오후 02:25').count()) === 1);
  await page.getByLabel(/^종료 시간/).click(); await page.waitForTimeout(300);
  t('종료를 누르면 종료 시간 칸이 열림', (await page.getByLabel('종료 시', { exact: true }).count()) === 1 && (await page.getByLabel('시작 시', { exact: true }).count()) === 0);
  await page.getByLabel(/^종료 시간/).click();
  await page.getByLabel(/^알림/).click(); await tap('30분 전'); await tap('1시간 전'); await tap('적용');
  await page.getByPlaceholder('선택').fill('시청역');
  await page.getByPlaceholder(/^준비물/).fill('보험 서류 챙기기');
  await label('색상 파랑');
  await shot('03-form');
  await tap('저장');
  t('저장 후 10년 기록에 표시', (await has('치과 예약')) && (await has('2017–2026 · 1개 해에 약속 1개')));
  await reload();
  const [e] = await stored();
  await page.clock.setSystemTime(new Date('2026-12-24T12:40:00+09:00')); await reload();
  t('점심에 처음 열면 인사', await has('맛점 하세요.'));
  await shot('02-greeting');
  await swipe(0, -60);
  t('스크롤하면 인사가 오늘 일정으로 바뀜', !(await has('맛점 하세요.')) && (await has('1시간 45분 뒤 치과 예약')));
  await shot('02-line');
  await reload();
  t('같은 점심에 다시 열면 인사하지 않음', !(await has('맛점 하세요.')));
  await label('나비, 오늘 약속 듣기');
  t('나비가 곧 시작할 약속을 알려줌', (await has('오늘 약속이 1개 있어요')) && (await has('1시간 45분 뒤')));
  await label('1시간 45분 뒤 치과 예약');
  t('말풍선의 약속을 누르면 열림', (await page.getByLabel('시작 날짜 2026. 12. 24.').count()) === 1);
  await page.clock.setSystemTime(new Date('2026-12-24T09:41:00+09:00')); await reload();
  t('앱을 다시 열어도 모든 항목 유지', (await has('치과 예약')) && e.start === '14:25' && e.end === '15:25' && e.reminder === '30분 전, 1시간 전' && e.location === '시청역' && e.memo === '보험 서류 챙기기' && e.color === 2);

  // 지난 해 같은 날에 추가 → 10년 기록
  const jump = async (years) => { await page.getByLabel(/날짜로 이동$/).click(); for (let i = 0; i < Math.abs(years); i++) await label(years < 0 ? '이전 해' : '다음 해'); await label('12월 24일 선택'); await tap('적용'); };
  await jump(-6);
  t('제목을 눌러 2020년으로 이동', (await has('2020')) && (await has('10년간의 12월 24일')) && (await has('목요일 · 음력 11월 10일')));
  await label('약속 추가'); await title('2020 크리스마스 이브'); await tap('저장');
  t('지난 해에 추가하면 알려줌', await has('10년간의 오늘에 추가됐어요'));
  await goToday();
  t('오늘을 누르면 지난 해 약속이 모임', (await has('2020 크리스마스 이브')) && (await has('2017–2026 · 2개 해에 약속 2개')));
  await page.waitForTimeout(900);
  await shot('04-decade');

  // 다른 날짜의 10년치
  await label('12월 25일 금요일 약속 0개');
  t('다른 날짜를 골라도 10년치가 아래에', (await has('10년간의 12월 25일')) && (await has('2017–2026 · 0개 해에 약속 0개')) && !(await has('TODAY')));
  await goToday();

  // 전체 일정 검색
  await label('전체 일정 검색');
  t("'10년간의'를 누르면 검색창이 열리고 전체가 보임", (await has('전체 일정 2개')) && (await has('2020년')) && (await page.getByLabel('일정 검색', { exact: true }).evaluate((el) => el === document.activeElement)));
  await page.getByLabel('일정 검색', { exact: true }).fill('시청'); await page.waitForTimeout(200);
  t('장소로 찾음', (await has('찾은 일정 1개')) && (await page.getByLabel('치과 예약 열기').count()) === 1 && (await page.getByLabel('2020 크리스마스 이브 열기').count()) === 0);
  await shot('04-search');
  await label('치과 예약 열기');
  t('검색 결과를 누르면 약속이 열림', (await page.getByLabel('시작 날짜 2026. 12. 24.').count()) === 1);
  await tap('취소');
  t('닫으면 검색 결과로 돌아옴', await has('찾은 일정 1개'));
  await page.getByLabel('일정 검색', { exact: true }).fill('없는말'); await page.waitForTimeout(200);
  t('없으면 안내', await has('찾는 일정이 없어요'));
  await label('검색어 지우기'); t('지우면 다시 전체', await has('전체 일정 2개'));
  await tap('‹ 달력');

  // 임의선택: 36개월마다
  await label('약속 추가'); await title('정기 검진'); await label('반복 임의선택');
  await page.getByLabel('반복 개월 수').fill('36');
  t('임의선택 안내', (await has(/36개월마다/)) && (await page.getByLabel('반복 개월 수').inputValue()) === '36');
  await shot('05-every');
  await page.getByLabel('반복 개월 수').fill('99'); await label('한 달 늘리기');
  t('99개월을 넘지 않음', (await page.getByLabel('반복 개월 수').inputValue()) === '99');
  await page.getByLabel('반복 개월 수').fill('36'); await tap('저장');
  t('36개월마다로 저장', (await stored()).some((x) => x.title === '정기 검진' && x.repeat === '매월' && x.repeatEvery === 36));
  await jump(3);
  t('3년 뒤 같은 날에 표시', (await page.getByLabel('정기 검진 수정').count()) >= 2 && (await has('2020–2029 · 3개 해에 약속 4개')));
  await label('이전');
  t('사이의 달에는 없음', (await page.getByLabel('11월 24일 토요일 약속 0개').count()) === 1);
  await goToday();

  // 폭죽
  await page.getByLabel('TinTol, 폭죽 터뜨리기').click(); await page.waitForTimeout(1500);
  t('로고를 누르면 폭죽', (await page.getByTestId('fireworks').count()) === 1);
  await shot('05-fireworks');
  await page.waitForTimeout(3600);
  t('폭죽이 끝나면 사라짐', (await page.getByTestId('fireworks').count()) === 0);

  // 음력 매년 반복
  await label('약속 추가'); await title('할머니 기일');
  await label('반복 매년'); await tap('음력 반복');
  t('음력 반복 설명과 다음 날짜', (await has(/음력 11월 16일/)) && (await has(/2027\. 12\. 13\./)));
  await shot('05-lunar');
  await tap('저장');
  t('음력 반복으로 저장', (await has('매년 · 음력 반복으로 저장했어요')) && (await stored()).some((x) => x.repeat === '매년' && x.repeatCal === 'lunar'));
  await label('다음'); for (let i = 0; i < 11; i++) await label('다음');
  t('다음 해에는 12월 13일에 표시', (await has('2027')) && (await page.getByLabel('12월 13일 월요일 약속 1개').count()) === 1 && (await page.getByLabel('12월 24일 금요일 약속 0개').count()) === 1);
  await goToday();

  // 매주 반복: 이번 이후 수정 → 이번만 삭제
  await label('약속 추가'); await title('주간 회의'); await label('반복 매주');
  await label('반복 종료 횟수'); await page.getByLabel('반복 횟수').fill('5');
  t('횟수로 끝나는 날 안내', await has(/5회째인/));
  await tap('저장');
  t('5회면 1월 21일까지', (await stored()).find((x) => x.title === '주간 회의').repeatUntil === '2027-01-21');
  await label('주 보기'); await label('다음');
  t('주 보기 제목과 다음 주 회차', (await has('12월 5주')) && (await page.getByLabel('주간 회의 수정').count()) > 0);
  await shot('06-week');
  await label('주간 회의 수정');
  t('회차를 열면 그 회차 날짜', (await page.getByLabel('시작 날짜 2026. 12. 31.').count()) === 1);
  await title('주간 회의 v2'); await tap('저장');
  await shot('07-scope');
  await tap('이번 이후'); await tap('선택');
  t('이번 이후: 12/31은 새 제목', await block('주간 회의 v2'));
  await label('이전');
  t('이번 이후: 12/24는 원래 제목', (await block('주간 회의')) && !(await block('주간 회의 v2')));
  await label('다음'); await label('다음');
  await label('주간 회의 v2 수정'); await tap('이 약속 삭제'); await tap('선택'); await tap('삭제');
  t('이번만 삭제: 1/7만 사라짐', !(await block('주간 회의 v2')) && (await stored()).some((x) => x.exDates?.join() === '2027-01-07'));
  await tap('실행취소');
  t('실행취소로 복원', await block('주간 회의 v2'));

  // 일 보기 + 여러 날
  await label('일 보기'); await goToday();
  await label('약속 추가'); await title('겨울 여행');
  await page.getByLabel('종일', { exact: true }).click();
  await page.getByLabel(/^종료 날짜/).click(); await label('12월 26일 선택'); await tap('적용'); await tap('저장');
  await label('다음'); await label('다음');
  t('일 보기: 여러 날 약속이 26일 종일 줄에', (await has('12월 26일 토요일')) && (await has('겨울 여행')) && (await has('음력 11월 18일')));
  await shot('08-day');
  await reload();
  t('마지막으로 본 보기를 기억', await has('12월 24일 목요일'));
  await label('월 보기');

  // 가끔 건네는 한마디
  const words = ['안녕', '반가워', '좋은일 있을거야', '행복해', '사랑해', '잘 될거야', '내꿈꿔', '잘자', '널 사랑해'];
  const said = async () => { for (const w of words) if (await has(w)) return w; return null; };
  const heard = async () => { for (let i = 0; i < 28; i++) { await page.clock.runFor(1000); const w = await said(); if (w) return w; } return null; };
  await reload();
  t('가끔 한마디를 건넴', words.slice(0, 6).includes(await heard()));
  await shot('08-whisper');
  await page.clock.runFor(5000);
  t('잠시 뒤 사라짐', (await said()) === null);
  await page.clock.setSystemTime(new Date('2026-12-24T21:30:00+09:00')); await reload();
  t('밤 9시 이후에는 잠자리 인사', words.slice(6).includes(await heard()));
  await page.clock.setSystemTime(new Date('2026-12-24T09:41:00+09:00')); await reload();

  // 중복 합치기
  await page.evaluate(() => { const k = 'tintol:events:v1'; const all = JSON.parse(localStorage.getItem(k)); const e = all.find((x) => x.title === '치과 예약'); localStorage.setItem(k, JSON.stringify([...all, { ...e, id: 'copy1', sourceId: 'g1', memo: '구글 메모' }])); });
  await reload(); const before = (await stored()).length;
  await label('설정');
  t('설정에서 겹친 일정 수를 알려줌', await has('겹쳐 등록된 일정이 1개 있어요.'));
  await tap(/중복 일정 합치기/); await shot('09-duplicates'); await tap('겹친 일정 1개 합치기');
  const joined = await stored();
  t('합치면 하나만 남고 메모를 모음', joined.length === before - 1 && joined.filter((x) => x.title === '치과 예약').length === 1 && joined.find((x) => x.title === '치과 예약').memo === '보험 서류 챙기기\n구글 메모');
  await tap('되돌리기');
  t('되돌리면 두 개 그대로', (await stored()).length === before);
  await tap('겹친 일정 1개 합치기'); await tap('‹ 설정');

  // 배경 스킨
  for (const [name, bg] of [['라벤더', 'rgb(244, 240, 251)'], ['벚꽃', 'rgb(253, 241, 244)'], ['블랙', 'rgb(18, 18, 19)']]) {
    await label(`${name} 스킨`); await tap('‹ 달력');
    t(`${name} 스킨이 달력에 적용`, await page.getByTestId('calendar').evaluate((el, c) => getComputedStyle(el).backgroundColor === c, bg));
    await shot(`skin-${name}`);
    await label('설정');
  }
  await reload();
  t('다시 열어도 고른 스킨 유지', await page.getByTestId('calendar').evaluate((el) => getComputedStyle(el).backgroundColor === 'rgb(18, 18, 19)'));
  await label('설정'); await shot('skin-settings'); await label('기본 스킨'); await tap('‹ 달력');

  // 설정
  await label('설정'); await shot('09-settings');
  await label('곤충 보이기'); await tap('‹ 달력');
  t('설정에서 곤충을 끄면 사라짐', (await page.getByLabel(/오늘 약속 듣기$/).count()) === 0);
  await label('설정'); await label('곤충 보이기');
  t('설정 맨 아래 문구', ((await page.getByText(/^TinTol\(/).last().textContent()) ?? '').replace(/\s+/g, ' ').trim() === 'TinTol(www.ErnoAI.com) 1.3.0');
  t('서버 없는 빌드에는 가입 화면이 없음', !(await has('가입하기')));
  await tap(/내 캘린더 관리/); await tap('＋ 새 캘린더'); await page.getByPlaceholder('예: 가족').fill('가족'); await tap('만들기');
  await shot('10-calendars');
  await tap('‹ 설정'); await tap('‹ 달력');
  await label('약속 추가'); await title('외식'); await label('캘린더 가족'); await tap('저장');
  t('만든 캘린더에 저장', (await stored()).some((x) => x.title === '외식' && x.calendarId.startsWith('cal-')));
  await label('약속 추가'); await tap('취소');
  t('입력이 없으면 바로 닫힘', !(await has('새 약속')));
  await label('약속 추가'); await title('버릴 약속'); await tap('취소');
  t('작성 중 취소하면 확인', await has('작성 중인 약속을 버릴까요?'));
  await shot('11-discard');
  await tap('변경사항 버리기');
  t('버리면 저장되지 않음', !(await stored()).some((x) => x.title === '버릴 약속'));

  // 전부 지워도 예시 일정이 되살아나지 않음
  await page.evaluate(() => localStorage.setItem('tintol:events:v1', '[]'));
  await reload();
  t('모두 삭제 후 다시 열어도 비어 있음', await has('2017–2026 · 0개 해에 약속 0개'));
  t('가로 넘침 없음', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  // 구글 일정 가져오기 (내보낸 파일) — 두 번 가져와도 겹치지 않음
  await reload();
  const mine = await stored();
  const ics = ['BEGIN:VCALENDAR', 'X-WR-CALNAME:내 구글', 'BEGIN:VEVENT', 'DTSTART;TZID=Asia/Seoul:20261228T140000', 'DTEND;TZID=Asia/Seoul:20261228T150000', 'UID:g1@google.com', 'SUMMARY:구글 검진', 'END:VEVENT',
    'BEGIN:VEVENT', 'DTSTART;VALUE=DATE:20181224', 'DTEND;VALUE=DATE:20181225', 'UID:g2@google.com', 'SUMMARY:옛날 여행', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  const pick = async () => {
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), vis('내보낸 파일 고르기').click()]);
    await chooser.setFiles({ name: '내 구글.ics', mimeType: 'text/calendar', buffer: Buffer.from(ics) });
    await page.waitForTimeout(500);
  };
  await label('설정');
  await tap('구글 일정 가져오기 ›');
  await shot('12-google');
  await pick();
  t('가져오기 전에 캘린더와 개수를 보여줌', (await has('내 구글')) && (await has('일정 2개')) && (await has('2개 가져오기')) && (await stored()).length === mine.length);
  await shot('13-google-pick');
  await tap('2개 가져오기');
  const merged = await stored();
  t('원래 일정은 그대로 두고 2개 추가', (await has('일정 2개를 가져왔어요')) && merged.length === mine.length + 2 && mine.every((m) => merged.some((x) => JSON.stringify(x) === JSON.stringify(m))));
  await shot('14-google-done');
  await pick();
  t('다시 가져오면 모두 건너뜀', (await has('새 일정 0개 · 이미 있어서 건너뛸 일정 2개')) && (await stored()).length === merged.length);
  await reload();
  t('가져온 옛 일정이 10년간의 오늘에 보임', await has('옛날 여행'));
} catch (e) {
  t('중단: ' + String(e).split('\n').slice(0, 3).join(' '), false);
  await shot('99-fail');
}
t('화면 오류 없음 ' + errors.join(' | '), errors.length === 0);
await browser.close();
console.log(fail === 0 ? '\nALL_PASS' : `\nHAS_FAIL (${fail})`);
process.exit(fail === 0 ? 0 : 1);
