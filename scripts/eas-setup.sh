#!/usr/bin/env bash
# 틴톨 EAS Update 활성화 — 사용자 실행 스크립트 (Expo 계정 로그인 필요, 비대화형 샌드박스에서는 실행 불가)
# 앞선 커밋(e274c5b)에서 updates·runtimeVersion·channel은 이미 app.json/eas.json에 반영됨.
# 이 스크립트는 남은 3단계(로그인 → projectId/url 기입 → 첫 네이티브 빌드)를 순서대로 실행한다.
set -euo pipefail
cd "$(dirname "$0")/.."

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
