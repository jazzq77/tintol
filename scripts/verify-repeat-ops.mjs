#!/usr/bin/env node
// 반복 회차 연산(SCR-22 실제 로직) 단위 검증 — lib/repeat-ops.ts 순수 함수를 실제로 실행해 확인
// 실행: npm run verify:repeat-ops   (tsc로 임시 컴파일 후 node 실행, 저장소·브라우저 불필요)
// 종료 코드: 전 PASS = 0, 하나라도 FAIL = 1
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');

// 1) repeat-ops.ts + 의존(types/tokens) 임시 컴파일
const tmp = mkdtempSync(join(tmpdir(), 'oneaday-repeat-ops-'));
const c = spawnSync('npx', ['tsc', 'lib/repeat-ops.ts', 'lib/types.ts', 'lib/tokens.ts',
  '--outDir', tmp, '--module', 'commonjs', '--target', 'es2020',
  '--esModuleInterop', '--skipLibCheck', '--ignoreConfig'],
  { cwd: ROOT, encoding: 'utf8' });
if (c.status !== 0) {
  console.error('컴파일 실패:', c.stderr || c.stdout);
  process.exit(1);
}

// 2) 실행 — 하나의 IIFE 안에서 전건 검사, FAIL이면 즉시 표시
const require = createRequire(import.meta.url);
const { applyUpdate, applyDelete, applyUndo, isOccurrenceOn, nextOccurrence } = require(join(tmp, 'repeat-ops.js'));

const series = {
  id: 'e-weekly', title: '주간 회의', date: '2026-12-21', start: '10:00', end: '11:00',
  allDay: false, timezone: 'Asia/Seoul', repeat: '매주', weekday: 1, reminder: '없음', calendarId: 'personal',
}; // 12/21 = 월요일

let fail = 0;
const t = (name, cond) => {
  console.log((cond ? 'PASS ' : 'FAIL ') + name);
  if (!cond) fail++;
};

// 회차 전개 — isOccurrenceOn
t('시리즈 시작일(12/21 월)은 회차', isOccurrenceOn(series, '2026-12-21'));
t('다음 주 월요일(12/28)은 회차', isOccurrenceOn(series, '2026-12-28'));
t('화요일(12/22)은 회차 아님', !isOccurrenceOn(series, '2026-12-22'));
t('시작일 이전은 회차 아님', !isOccurrenceOn(series, '2026-12-14'));
const withEx = { ...series, exDates: ['2026-12-28'] };
t('exDate(이번만 삭제된 12/28)는 회차에서 제외', !isOccurrenceOn(withEx, '2026-12-28'));
const bounded = { ...series, repeatUntil: '2027-01-25' };
t('repeatUntil 이후(02/01)는 회차 아님', !isOccurrenceOn(bounded, '2026-02-01') && !isOccurrenceOn(bounded, '2027-02-01'));

// nextOccurrence
t('다음 회차 = 12/28', nextOccurrence(series, '2026-12-21') === '2026-12-28');
t('종료 조건 지나면 다음 회차 없음', nextOccurrence(bounded, '2027-01-25') === null);

// 이번만 수정 — 회차 분리
const up = applyUpdate(series, { title: '회의(변경)' }, 'THIS_ONLY', 'e-one', '2026-12-28');
t('이번만 수정: 시리즈 유지 + 12/28 exDate 추가', up.series.exDates.includes('2026-12-28'));
t('이번만 수정: 분리된 단일 일정 생성(반복 없음, 해당 날짜)', up.splitSingle && up.splitSingle.repeat === '없음' && up.splitSingle.date === '2026-12-28' && up.splitSingle.title === '회의(변경)');
t('이번만 수정: 시리즈는 원래 제목 유지', up.series.title === '주간 회의');

// 이번만 삭제 — exDate만 추가, 시리즈 유지
const del1 = applyDelete(series, 'THIS_ONLY', '2026-12-28');
t('이번만 삭제: excludedDate = 해당 회차', del1.excludedDate === '2026-12-28' && del1.series === series);

// 이번 이후 삭제 — repeatUntil 종료
const del2 = applyDelete(series, 'THIS_AND_AFTER', '2026-12-28');
t('이번 이후 삭제: 시리즈 종료일 = 회차 전날(12/27)', del2.series && del2.series.repeatUntil === '2026-12-27' && !del2.excludedDate);

// 전체 삭제 — 레코드 제거
const del3 = applyDelete(series, 'ALL');
t('전체 삭제: 시리즈 제거', del3.series === null && !del3.excludedDate);

// 실행취소 — 이번만 삭제 복원 = exDate 제거
const afterDel1 = [{ ...series, exDates: ['2026-12-28'] }];
const undone = applyUndo(afterDel1, { event: series, excludedDate: '2026-12-28' });
t('실행취소(이번만 삭제): exDate 제거로 회차 복원', undone[0].exDates.length === 0);
// 실행취소 — 레코드 삭제 복원 = 재삽입
const undone2 = applyUndo([], { event: series });
t('실행취소(전체 삭제): 시리즈 재삽입', undone2.length === 1 && undone2[0].id === 'e-weekly');

rmSync(tmp, { recursive: true, force: true });
console.log(fail === 0 ? '\nALL_PASS' : `\nHAS_FAIL (${fail})`);
process.exit(fail === 0 ? 0 : 1);
