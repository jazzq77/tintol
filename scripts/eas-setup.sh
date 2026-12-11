#!/usr/bin/env bash
# 틴톨 EAS Update 활성화 — 사용자 실행 스크립트
# 기본(인터랙티브): 대화형 로그인 → update:configure → 게이트 → 빌드 명령 안내
# CI 모드(CI=true 또는 --ci): EXPO_TOKEN 필수, 로그인 없이 비대화형으로 끝까지 실행
# 앞선 커밋(e274c5b)에서 updates·runtimeVersion·channel은 이미 app.json/eas.json에 반영됨.
set -euo pipefail
cd "$(dirname "$0")/.."

# ── 모드 판정: --ci 플래그 또는 CI 환경변수 ──
CI_MODE=false
for arg in "$@"; do
  case "$arg" in
    --ci) CI_MODE=true ;;
  esac
done
[ "${CI:-false}" = "true" ] && CI_MODE=true

if [ "$CI_MODE" = true ]; then
  eas() { npx --yes eas-cli "$@"; }

  # ── CI 게이트: 토큰 없으면 즉시 실패 ──
  if [ -z "${EXPO_TOKEN:-}" ]; then
    echo "FAIL: CI 모드는 EXPO_TOKEN이 필요합니다. 저장소 시크릿(또는 환경변수)에 설정하세요." >&2
    exit 1
  fi

  echo "== CI/0 인증 확인 (whoami, 로그인 생략) =="
  # 토큰이 자격을 대신하므로 login은 생략, whoami로만 검증
  eas whoami --non-interactive

  # ── init: projectId가 이미 있으면 스킵(멱등) ──
  HAS_PROJECT_ID=$(node -e "console.log(require('./app.json').expo.extra?.eas?.projectId ? 'yes' : 'no')")
  if [ "$HAS_PROJECT_ID" = "yes" ]; then
    echo "== init 스킵 (extra.eas.projectId 이미 존재) =="
  else
    echo "== CI/1 init (비대화형) =="
    eas init --non-interactive
  fi

  echo "== CI/2 eas update:configure (비대화형) =="
  # app.json의 updates.url(https://u.expo.dev/<PROJECT_ID>)과 extra.eas.projectId를 자동 기입한다.
  eas update:configure --non-interactive

  echo "== CI/3 설정 게이트 (strict: configure 누락 시 실패) =="
  node scripts/verify-eas-config.mjs --strict

  echo "== CI/4 첫 네이티브 빌드 제출 (OTA 활성화) =="
  # 업데이트 URL은 빌드의 네이티브 설정에 새겨진다 — 이 빌드부터 OTA 수신이 시작된다.
  eas build --platform all --profile production --non-interactive
  echo "빌드 제출 완료. 이후 JS 변경은 'npx eas-cli update --branch production'으로 배포한다."
else
  echo "== 1/3 eas login =="
  # 대화형 로그인. 브라우저/비밀번호 프롬프트가 뜨므로 터미널에서 직접 실행할 것.
  # CI에서는 EXPO_TOKEN 환경변수로 대체: https://docs.expo.dev/eas-update/internal-distribution/
  npx eas-cli login

  echo "== 2/3 eas update:configure =="
  # app.json의 updates.url(https://u.expo.dev/<PROJECT_ID>)과 extra.eas.projectId를 자동 기입한다.
  npx eas-cli update:configure

  echo "== 2.5/3 설정 확인 =="
  node scripts/verify-eas-config.mjs

  echo "== 3/3 첫 네이티브 빌드 =="
  # 업데이트 URL은 빌드의 네이티브 설정에 새겨진다 — 이 빌드부터 OTA 수신이 시작된다.
  # 프로덕션:  npx eas-cli build --platform all --profile production
  # 내부 테스트: npx eas-cli build --platform android --profile preview
  echo "위 명령으로 빌드 후, JS 변경은 'npx eas-cli update --branch production'으로 배포한다."
fi
