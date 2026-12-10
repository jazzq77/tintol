// 한국어 조사 유틸 — 삭제 확인 시트 제목용 (예: "…(확정)을 삭제할까요?")
// 마지막 글자가 한글 받침이면 '을', 아니면 '를'. 한글이 아니면 기본 '을'(스펙 SCR-15 문자열 기준).
export function eulReul(word: string): '을' | '를' {
  const m = word.match(/[가-힣]$/);
  if (!m) return '을';
  const code = m[0].charCodeAt(0) - 0xac00;
  return code % 28 === 0 ? '를' : '을';
}
