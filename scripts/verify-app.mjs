#!/usr/bin/env node
// 실제 화면 조작 검증 — 일정 추가·저장 유지·10년 보기·반복 수정/삭제·캘린더
// 전제: npx expo export --platform web && npx serve dist -s -l 8099
// 실행: npm run verify:app [-- --url http://127.0.0.1:8099 --out /tmp/shots]
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const arg = (f, d) => (process.argv.includes(f) ? process.argv[process.argv.indexOf(f) + 1] : d);
const BASE = arg('--url', 'http://127.0.0.1:8099');
const OUT = arg('--out', '/tmp/tintol-shots');
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
const ctx = await browser.newContext({ viewport: { width: 360, height: 740 }, timezoneId: 'Asia/Seoul', locale: 'ko-KR' });
const page = await ctx.newPage();
await page.clock.setFixedTime(new Date('2026-12-24T09:00:00+09:00'));
page.setDefaultTimeout(6000);
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));

let fail = 0;
const t = (name, ok) => { console.log((ok ? 'PASS ' : 'FAIL ') + name); if (!ok) fail++; };
const vis = (x) => (typeof x === 'string' ? page.getByText(x, { exact: true }) : page.getByText(x)).filter({ visible: true });
const tap = async (x) => { await vis(x).last().click(); await page.waitForTimeout(500); };
const label = async (x) => { await page.getByLabel(x, { exact: true }).filter({ visible: true }).last().click(); await page.waitForTimeout(500); };
const has = async (x) => (await vis(x).count()) > 0;
const shot = (n) => page.screenshot({ path: `${OUT}/${n}.png` });
const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem('tintol:events:v1') ?? '[]'));
const title = (x) => page.getByPlaceholder('일정 제목을 입력하세요').filter({ visible: true }).fill(x);
const reload = async () => { await page.goto(BASE, { waitUntil: 'networkidle' }); await page.waitForTimeout(800); };

try {
  await reload();
  t('첫 실행: 오늘 날짜, 예시 일정 없음', (await has('24일 목요일')) && (await has('12월 24일에 등록된 일정이 없어요')));
  await shot('01-empty');

  await label('새 일정 추가');
  await title('치과 예약');
  await tap('시작');
  t('시작을 누르면 날짜·시간 선택이 열림', await has('날짜와 시간을 선택해 주세요.'));
  await label('14시'); await label('25분');
  await shot('02-time');
  await tap('적용');
  t('시작을 옮기면 종료도 1시간 뒤로', await has('2026.12.24 (목) 15:25'));
  await tap('알림'); await tap('30분 전'); await tap('1시간 전'); await tap('적용');
  await tap('장소'); await page.getByPlaceholder('장소 입력 (예: 강남 사무실)').fill('시청역'); await tap('적용');
  await tap('메모'); await page.getByPlaceholder('메모 입력').fill('보험 서류 챙기기'); await tap('적용');
  await shot('03-form');
  await tap('저장');
  t('저장 후 목록에 표시', await has('치과 예약'));
  await reload();
  const [e] = await stored();
  t('앱을 다시 열어도 모든 항목 유지', (await has('치과 예약')) && e.start === '14:25' && e.end === '15:25' && e.reminder === '30분 전, 1시간 전' && e.location === '시청역' && e.memo === '보험 서류 챙기기');

  // 10년 탭에서 지난 해 일정 추가
  await tap('10년');
  t('10년 보기에 2026~2016년', (await has(/^2026년/)) && (await has(/^2016년/)));
  for (const y of [2025, 2020]) { await label(`${y}년에 일정 추가`); await title(`${y} 크리스마스 이브`); await tap('저장'); await reload(); await tap('10년'); }
  t('지난 해 일정이 10년 보기에 모임', (await has('2025 크리스마스 이브')) && (await has('2020 크리스마스 이브')) && (await has('지난 10년 동안 일정 2개')));
  await shot('04-decade');
  await tap('앞으로 10년');
  t('앞으로 10년은 2027~2036년', (await has(/^2027년/)) && (await has(/^2036년/)));
  await tap('오늘');
  t('오늘 화면의 지난 10년에도 표시', await has('2020 크리스마스 이브'));
  await shot('05-today');

  // 반복: 매주 → 이번 이후 수정 → 이번만 삭제
  await label('새 일정 추가'); await title('주간 회의');
  await tap('반복'); await tap('매주 (요일 선택)'); await tap('적용');
  t('매주 반복 기본 요일은 시작 날짜의 요일', await has('매주 목요일'));
  await tap('저장');
  await tap('›'); // 다음 주 12/31
  await tap('주간 회의');
  t('회차 상세는 그 회차 날짜', await has('2026년 12월 31일 목요일'));
  await tap('수정');
  t('회차 편집도 그 회차 날짜', await has('2026.12.31 (목) 09:00'));
  await title('주간 회의 v2'); await tap('저장');
  await shot('06-scope');
  await tap('이번 이후'); await tap('선택');
  t('이번 이후: 12/31은 새 제목', await has('주간 회의 v2'));
  await tap('‹');
  t('이번 이후: 12/24는 원래 제목', (await has('주간 회의')) && !(await has('주간 회의 v2')));
  await tap('›'); await tap('›');
  await tap('주간 회의 v2'); await tap('삭제'); await tap('선택'); await tap('삭제');
  t('이번만 삭제: 1/7만 사라짐', !(await has('주간 회의 v2')) && (await stored()).some((x) => x.exDates?.join() === '2027-01-07'));
  await tap('실행취소');
  t('실행취소로 복원', await has('주간 회의 v2'));
  await tap('›');
  t('다음 회차 1/14 유지', await has('주간 회의 v2'));
  await tap('오늘로');

  // 여러 날 + 취소 확인
  await label('새 일정 추가'); await title('겨울 여행'); await page.waitForTimeout(100);
  await tap('종료'); await tap('26'); await tap('적용'); await tap('저장');
  await tap('캘린더');
  await shot('07-calendar');
  await label('26일 일정 1개');
  t('여러 날 일정이 달력 26일에도 보임', await has('겨울 여행'));
  await label('연도 보기 전환');
  t('연도 보기에 앞뒤 10년', (await has('2016')) && (await has('2036')));
  await shot('08-years');
  await tap('2020'); await tap('12월');
  t('2020년 12월로 이동', await has(/^2020년 12월/));

  // 캘린더 만들기 → 일정에 지정
  await tap('설정'); await shot('09-settings');
  t('서버 없는 빌드에는 가입 화면이 없음', !(await has('가입하기')));
  await tap(/내 캘린더 관리/); await tap('＋ 새 캘린더'); await page.getByPlaceholder('예: 가족').fill('가족'); await tap('만들기');
  await shot('10-calendars');
  await page.goBack(); await tap('오늘'); await tap('오늘로').catch(() => {});
  await label('새 일정 추가'); await title('외식'); await tap('캘린더'); await tap('가족'); await tap('저장');
  t('만든 캘린더에 저장', (await stored()).some((x) => x.title === '외식' && x.calendarId.startsWith('cal-')));
  await label('새 일정 추가'); await title('버릴 일정'); await tap('취소');
  t('작성 중 취소하면 확인', await has('작성 중인 일정을 버릴까요?'));
  await shot('11-discard');
  await tap('변경사항 버리기');

  // 전부 지워도 예시 일정이 되살아나지 않음
  await page.evaluate(() => localStorage.setItem('tintol:events:v1', '[]'));
  await reload();
  t('모두 삭제 후 다시 열어도 비어 있음', await has('12월 24일에 등록된 일정이 없어요'));
  t('가로 넘침 없음', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
} catch (e) {
  t('중단: ' + String(e).split('\n').slice(0, 3).join(' '), false);
  await shot('99-fail');
}
t('화면 오류 없음 ' + errors.join(' | '), errors.length === 0);
await browser.close();
console.log(fail === 0 ? '\nALL_PASS' : `\nHAS_FAIL (${fail})`);
process.exit(fail === 0 ? 0 : 1);
