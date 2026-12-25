// 음력 ↔ 양력 변환 — 표를 내장해 기기·인터넷과 무관하게 같은 결과를 낸다 (순수 함수)
// 1900~2050년: korean-lunar-calendar(MIT, 한국천문연구원 자료 기반)에서 추출. 2051~2100년: ICU의 한국 음력 계산값.
// 한 해 = 36진수 4글자: 하위 13비트는 달마다 큰달(30일) 여부, 그 위는 윤달 번호(0이면 없음)
const FIRST_YEAR = 1900;
const FIRST_DAY = Date.UTC(1900, 0, 31) / 86400000; // 음력 1900년 1월 1일
const TABLE =
  '1j2q01g202w5100a018r023f0thy012i028p0h8y01g217ad027902170za3023x012i0ew902ax1dn6' +
  '02oi02lh10st01ue00j90tkd01ck02p50ihe02vm14iu010n021j0zau025601ck0lux01ft1cpf0237' +
  '010r13yz01v102960uok02as02890hw302391cff010t023x0zu202pe02p00oqx02mi1jth023a011y' +
  '141h025101ci0s6d02w502tm0lg6023f1cgm012i028p107m01g201et0tor02171i9700j1012j146h' +
  '02p502oi0un902lh1wel021i00ja167h01ck02p511g202vm02li0l06021j1i9i028q01ck0yix01ft' +
  '01ar0tgn010r021n0guy00oa1dn902as028910ur0239010t0l0d023x1p62015e02p111e202mi0239' +
  '0tgt011y02450gx601ci14th02w502tm0y3a02hn01220l3p0295224y01g2027916bv021700x70wnv' +
  '012l02950i1e02oi1e0502lh02190zot00ja014l0lnt02q11keq02vm02li13yu021j00ye0qlx01cl' +
  '02x50lua01ar1cff010r021n0ztm012i028l0tvt02891jtf0239010t14190245014a0rl102p102mi' +
  '0o7p02hh1cfi011y02450zw201ci02w50v9m018q1h1z02i30122142d029501g20s6d0279018r0n13' +
  '00x7';

interface LunarMonth {
  y: number;
  m: number;
  leap: boolean;
  first: number; // 이 달 1일 (1970-01-01부터 센 날수)
  len: number;
}
export interface LunarDate {
  y: number;
  m: number;
  d: number;
  leap: boolean;
  last: boolean; // 그 달의 마지막 날(29일 또는 30일)
}

const MONTHS: LunarMonth[] = [];
for (let i = 0, first = FIRST_DAY; i < TABLE.length / 4; i++) {
  const v = parseInt(TABLE.slice(i * 4, i * 4 + 4), 36);
  const leapMonth = v >> 13;
  for (let k = 0; k < (leapMonth ? 13 : 12); k++) {
    const leap = leapMonth > 0 && k === leapMonth;
    const len = (v >> k) & 1 ? 30 : 29;
    MONTHS.push({ y: FIRST_YEAR + i, m: leapMonth > 0 && k >= leapMonth ? k : k + 1, leap, first, len });
    first += len;
  }
}

const toDay = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 86400000;
const toIso = (day: number) => new Date(day * 86400000).toISOString().slice(0, 10);

const cache = new Map<string, LunarDate | null>();

// 양력 날짜의 음력. 표 범위(1900~2100) 밖이면 null
export function lunarOf(iso: string): LunarDate | null {
  const hit = cache.get(iso);
  if (hit !== undefined) return hit;
  const day = toDay(iso);
  let lo = 0;
  let hi = MONTHS.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (MONTHS[mid].first <= day) lo = mid;
    else hi = mid - 1;
  }
  const mo = MONTHS[lo];
  const d = day - mo.first + 1;
  const out = d < 1 || d > mo.len ? null : { y: mo.y, m: mo.m, d, leap: mo.leap, last: d === mo.len };
  if (cache.size > 5000) cache.clear();
  cache.set(iso, out);
  return out;
}

// 음력(평달) 날짜의 양력. 30일이 없는 작은달이면 그믐(29일)으로 맞춘다
export function solarOf(y: number, m: number, d: number): string | null {
  const mo = MONTHS.find((x) => x.y === y && x.m === m && !x.leap);
  return mo ? toIso(mo.first + Math.min(d, mo.len) - 1) : null;
}

// 달력 칸의 작은 표시 — 음력 1·10·20일에만 (예: 11.10, 윤6.1)
export function lunarTag(iso: string): string {
  const l = lunarOf(iso);
  return l && (l.d === 1 || l.d === 10 || l.d === 20) ? `${l.leap ? '윤' : ''}${l.m}.${l.d}` : '';
}

// 예: 음력 11월 15일
export function lunarFull(iso: string): string {
  const l = lunarOf(iso);
  return l ? `음력 ${l.leap ? '윤' : ''}${l.m}월 ${l.d}일` : '';
}
