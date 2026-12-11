#!/usr/bin/env bash
# 틴톨 개인정보 처리방침 GitHub Pages 발행 패키지 생성 — docs/PRIVACY_POLICY_HOSTING.md 절차 A 자동화
# 사용법: bash scripts/prepare-privacy-pages.sh [출력_디렉터리]  (기본: dist-privacy)
# 생성물: index.html(자동 이동) · .nojekyll · privacy-policy.html — 그대로 새 저장소 루트에 올리면 됨
# git을 만지지 않고(커밋·푸시 없음), 같은 출력 디렉터리를 다시 실행해도 결과가 동일(멱등).
set -euo pipefail
cd "$(dirname "$0")/.."

SRC="stores/privacy-policy.html"   # docs/PRIVACY_POLICY_HOSTING.md 절차 A 2단계의 복사 원본
OUT="${1:-dist-privacy}"

[ -f "$SRC" ] || { echo "FAIL: 원본 파일이 없습니다: $SRC" >&2; exit 1; }
mkdir -p "$OUT"

# 절차 A 3단계 — 진입 파일 index.html: 메타 리프레시 + canonical + JS location.replace + 폴백 링크
# 이동 대상은 항상 상대 경로(privacy-policy.html) — github.io 하위 경로에서도 그대로 동작.
cat > "$OUT/index.html" <<'EOF'
<!DOCTYPE html>
<html lang="ko"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="canonical" href="privacy-policy.html">
<meta http-equiv="refresh" content="0; url=privacy-policy.html">
<title>틴톨 개인정보 처리방침 | TinTol Privacy Policy</title>
<script>location.replace('privacy-policy.html');</script>
</head>
<body><p><a href="privacy-policy.html">개인정보 처리방침</a> · <a href="privacy-policy.html">Privacy Policy</a></p></body></html>
EOF

# 절차 A 보강(docs §3) — 빈 .nojekyll: GitHub Pages가 Jekyll 빌드를 건너뛰고 파일을 그대로 서빙
: > "$OUT/.nojekyll"

# 절차 A 2단계 — 처리방침 원본을 그대로 복사
cp "$SRC" "$OUT/privacy-policy.html"

echo "PACKAGED: $OUT (index.html · .nojekyll · privacy-policy.html)"
