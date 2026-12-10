// 시간대 목록 — IANA ID + 한국어 라벨, 현재 시각 미리보기 (Intl 지원: Hermes·웹)
export interface TzOption {
  id: string; // IANA
  label: string; // 한국어
}

export const TZ_OPTIONS: TzOption[] = [
  { id: 'Asia/Seoul', label: '서울' },
  { id: 'Asia/Tokyo', label: '도쿄' },
  { id: 'Asia/Shanghai', label: '상하이' },
  { id: 'Asia/Hong_Kong', label: '홍콩' },
  { id: 'Asia/Taipei', label: '타이베이' },
  { id: 'Asia/Singapore', label: '싱가포르' },
  { id: 'Asia/Bangkok', label: '방콕' },
  { id: 'Asia/Kolkata', label: '델리' },
  { id: 'Asia/Dubai', label: '두바이' },
  { id: 'Europe/Istanbul', label: '이스탄불' },
  { id: 'Europe/Moscow', label: '모스크바' },
  { id: 'Europe/Athens', label: '아테네' },
  { id: 'Europe/Berlin', label: '베를린' },
  { id: 'Europe/Zurich', label: '취리히' },
  { id: 'Europe/Rome', label: '로마' },
  { id: 'Europe/Paris', label: '파리' },
  { id: 'Europe/Amsterdam', label: '암스테르담' },
  { id: 'Europe/Stockholm', label: '스톡홀름' },
  { id: 'Europe/Madrid', label: '마드리드' },
  { id: 'Europe/London', label: '런던' },
  { id: 'America/Sao_Paulo', label: '상파울루' },
  { id: 'America/New_York', label: '뉴욕' },
  { id: 'America/Toronto', label: '토론토' },
  { id: 'America/Chicago', label: '시카고' },
  { id: 'America/Denver', label: '덴버' },
  { id: 'America/Los_Angeles', label: '로스앤젤레스' },
  { id: 'America/Vancouver', label: '밴쿠버' },
  { id: 'America/Mexico_City', label: '멕시코시티' },
  { id: 'America/Anchorage', label: '앵커리지' },
  { id: 'Pacific/Honolulu', label: '하와이' },
  { id: 'Australia/Perth', label: '퍼스' },
  { id: 'Australia/Brisbane', label: '브리즈번' },
  { id: 'Australia/Sydney', label: '시드니' },
  { id: 'Pacific/Auckland', label: '오클랜드' },
];

export function tzLabel(id: string): string {
  return TZ_OPTIONS.find((t) => t.id === id)?.label ?? id.split('/').pop() ?? id;
}

// 선택 시간대의 현재 시각 미리보기 (Intl 실패 시 빈 문자열)
export function tzPreview(id: string): string {
  try {
    return new Intl.DateTimeFormat('ko-KR', {
      timeZone: id,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date());
  } catch {
    return '';
  }
}
