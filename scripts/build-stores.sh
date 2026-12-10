#!/usr/bin/env bash
# 오늘결 스토어 바이너리 빌드 스크립트 — EAS Build 사용
# 사전 조건 (샌드박스에서 불가 — 사용자 실행 필요):
#   1) eas-cli 설치:          npm i -g eas-cli
#   2) Expo 계정 로그인:      eas login
#   3) 프로젝트 소유자 확인:  eas.json의 owner 필드 또는 eas init
# 사용:
#   ./scripts/build-stores.sh android   # Android AAB (Play Store 제출용)
#   ./scripts/build-stores.sh ios       # iOS IPA (App Store 제출용, Apple 서명 필요)
#   ./scripts/build-stores.sh all       # 둘 다 순차 실행
set -euo pipefail

PROFILE="${1:-all}"

if ! command -v eas >/dev/null 2>&1; then
  echo "eas-cli가 필요합니다: npm i -g eas-cli" >&2
  exit 1
fi

build() {
  local platform="$1"
  echo "=== EAS Build ($platform) 시작 — 프로필: production ==="
  # 비대화형 제출 준비: --non-interactive (서명 자격은 eas.json 참조)
  # Android: 자격 자동 관리(eas credentials), iOS: Apple Developer 계정 필요
  eas build --platform "$platform" --profile production --non-interactive
  echo "=== EAS Build ($platform) 완료 — 빌드 상세는 eas build:list로 확인 ==="
}

case "$PROFILE" in
  android) build android ;;
  ios) build ios ;;
  all) build android; build ios ;;
  *) echo "사용법: $0 {android|ios|all}" >&2; exit 1 ;;
esac
