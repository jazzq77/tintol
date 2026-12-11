# EAS Update 운영 가이드 (틴톨)

> 이 문서는 저장소의 실제 설정(`app.json`, `eas.json`, `package.json`, `scripts/verify-eas-config.mjs`, `scripts/eas-setup.sh`)을 기준으로 작성되었습니다.
> 마지막 확인: 2026-12-11 · SDK 58 (`expo ~58.1.2`, `expo-updates ~58.0.23`)

## 0. 현재 상태

설정은 이미 저장소에 반영되어 있습니다 (커밋 `e274c5b`).

| 파일 | 반영된 값 |
|---|---|
| `app.json` | `updates: { fallbackToCacheTimeout: 0 }`, `runtimeVersion: { policy: "appVersion" }` |
| `eas.json` | 3개 프로필 채널: `development`→`channel: "development"`, `preview`→`channel: "preview"`, `production`→`channel: "production"` (production은 `autoIncrement: true`) |
| `package.json` | `verify:eas-config` / `verify:eas-config:strict` 스크립트 |

아직 비어 있는 값 2개 — **로그인 후 `eas update:configure`가 자동 기입**하며, 손으로 넣지 않습니다:

- `app.json` → `updates.url` (형식: `https://u.expo.dev/<PROJECT_ID>`)
- `app.json` → `extra.eas.projectId`

## 1. 수동 단계 (로그인 → 빌드까지, 순서대로)

### 1단계 — `eas login`

```bash
npx eas-cli login
```

- **무엇을 바꾸나**: 파일 변경 없음. 로컬에 Expo 계정 세션만 생성.
- **예상 출력**: 로그인된 계정명. 확인은 `npx eas-cli whoami`.
- CI에서는 대화형 로그인 대신 `EXPO_TOKEN` 환경변수를 설정합니다.

### 2단계 — `eas init`

```bash
npx eas-cli init
```

- **무엇을 바꾸나**: Expo 서버에 프로젝트를 등록하고 `PROJECT_ID`를 발급, `app.json`의 `extra.eas.projectId`를 채웁니다.
- **예상 출력**: `📝 Project created` + Project ID, `eas.json`·`app.json` 변경 안내.

### 3단계 — `eas update:configure`

```bash
npx eas-cli update:configure
```

- **무엇을 바꾸나**: `app.json`에 `updates.url`(`https://u.expo.dev/<PROJECT_ID>`)을 채웁니다. 이미 채워진 `runtimeVersion` 정책은 건드리지 않습니다.
- **예상 출력**: `💡 The following changes will be made...` 후 `updates.url`, `extra.eas.projectId` 항목.

### 4단계 — 설정 게이트 (strict)

```bash
npm run verify:eas-config:strict
```

- **무엇을 하나**: `scripts/verify-eas-config.mjs --strict` 실행.
  - 로컬 필수 항목 확인: `updates` 존재, `fallbackToCacheTimeout: 0`, `runtimeVersion`이 `appVersion` 정책, `eas.json` 3개 프로필 채널
  - TODO 2개(`updates.url`, `extra.eas.projectId`)가 하나라도 남으면 **exit 1**
- **예상 출력**: 완료 전 `SUMMARY: local=OK pending=2 mode=strict` + `EXIT=1` → configure 후 TODO 소멸 시 `EXIT=0`.
- 기본 모드(`npm run verify:eas-config`)는 TODO가 있어도 exit 0이므로, CI 게이트에는 strict를 사용합니다.

### 5단계 — 첫 네이티브 빌드

```bash
npx eas-cli build --platform all --profile production
```

- **무엇을 바꾸나**: 업데이트 URL은 빌드 안의 네이티브 설정(AndroidManifest의 `EXPO_UPDATE_URL` 등)에 새겨집니다. **이 빌드부터 OTA 수신이 활성화**됩니다.
- **예상 출력**: 빌드 대기열 등록 → 완료 시 .aab/.ipa 아티팩트 링크.
- 내부 테스트만 먼저 하려면: `npx eas-cli build --platform android --profile preview` (채널 `preview`).
- 관리형(CNG) 워크플로이므로 로컬에 `android/`·`ios/` 디렉터리를 만들 필요 없습니다(커밋 `a818265`에서 gitignore 처리). 로컬 검증이 필요하면 `npx expo prebuild --no-install`로 임시 생성 후 삭제합니다.

전 과정을 한 번에 돌리려면: `bash scripts/eas-setup.sh` (인터랙티브는 1→4단계 순차 실행·빌드 명령 안내, CI 모드는 끝까지 비대화형 실행 — 아래 CI 모드 참고).

### CI 모드 (`EXPO_TOKEN`만으로 비대화형 실행)

`CI=true` 환경변수 또는 `--ci` 플래그와 `EXPO_TOKEN` 시크릿이 있으면, 스크립트가 로그인 없이 인증 확인 → init → update:configure → strict 게이트 → 빌드 제출까지 끝까지 실행합니다:

```yaml
- run: bash scripts/eas-setup.sh
  env:
    EXPO_TOKEN: ${{ secrets.EXPO_TOKEN }}   # 절대 저장소에 커밋하지 말 것
```

- **토큰 게이트**: `EXPO_TOKEN` 미설정 시 즉시 실패(exit 1)와 안내 메시지 출력
- **로그인 생략**: 토큰이 자격을 대신하며, `eas whoami --non-interactive`로 인증만 확인
- **비대화형 플래그**: `init`·`update:configure`·`build`에 `--non-interactive` 전달 (각 명령 `--help`에서 확인된 실제 플래그)
- **멱등성**: `app.json`에 `extra.eas.projectId`가 이미 있으면 `init`을 스킵 — 재실행해도 안전
- **strict 게이트**: `verify-eas-config.mjs --strict`로 configure 누락 시 CI 실패 처리
- **빌드**: `eas build --platform all --profile production --non-interactive`로 즉시 제출

## 2. runtimeVersion 규칙

### 현재 정책: `appVersion`

```json
"runtimeVersion": { "policy": "appVersion" }
```

`app.json`의 `expo.version`(현재 `1.0.0`)이 오르면 runtimeVersion이 자동으로 따라 오릅니다. runtimeVersion은 `updates` 아래가 아니라 `expo` 최상위(플랫폼별 오버라이드는 `ios.runtimeVersion`/`android.runtimeVersion`)에 위치합니다.

### 네이티브 변경 vs OTA 경계

| 변경 내용 | 배포 방법 | 버전 처리 |
|---|---|---|
| JS/TS 코드, UI 문구, 에셋만 변경 | **OTA** — `npx eas-cli update --branch production` | 네이티브 재빌드 불필요, `expo.version` 유지 |
| 네이티브 모듈 추가/제거, SDK 업그레이드, 권한·플러그인 변경, `app.json` 네이티브 설정 변경 | **스토어 빌드 필수** — `eas build` 후 심사 제출 | `expo.version`을 bump (예: `1.0.0`→`1.0.1`) — 그래야 runtimeVersion이 올라가 기존 빌드와 구분됨 |

- **핵심 규칙**: 네이티브에 영향을 주는 변경을 하면서 `expo.version`을 올리는 것을 잊으면, 새 네이티브와 구버전 런타임의 OTA가 뒤섞일 수 있습니다. 네이티브 변경 = 버전 bump를 세트로 진행하세요.
- **정책 전환 기준**: 네이티브 모듈 추가가 잦아 `appVersion` 관리가 번거로워지면 `runtimeVersion`을 `{ "policy": "fingerprint" }`로 교체합니다. fingerprint는 네이티브 영향 요소 변경 시마다 자동 재계산되어 불일치 가능성이 사라지는 대신, 네이티브 변경마다 빌드가 강제됩니다.
- 수동 문자열(예: `"runtimeVersion": "1.0.0"`)도 가능하지만 형식 제한(`^[a-zA-Z\d][a-zA-Z\d._+()-]{0,254}$`)과 수동 관리 실수 위험 때문에 권장하지 않습니다.

### OTA 배포 흐름 (활성화 후)

```bash
# JS 수정 → 검증 → 배포
npm run verify:eas-config:strict && npx tsc --noEmit
npx eas-cli update --branch production        # production 채널로 OTA
npx eas-cli update --branch preview           # 내부 테스트 채널로 먼저 검증
```

- `fallbackToCacheTimeout: 0`이므로 앱은 캐시된 상태로 즉시 시작하고, 새 업데이트는 다음 실행부터 적용됩니다.
- 채널-프로필 대응: `development` 빌드는 `development` 채널, `preview` 빌드는 `preview` 채널, 스토어용 `production` 빌드는 `production` 채널의 업데이트만 받습니다.

## 3. 관련 스크립트·문서

| 항목 | 위치 |
|---|---|
| 설정 게이트 (`--strict` 포함) | `scripts/verify-eas-config.mjs` |
| 1~4단계 자동 실행 스크립트 (CI 모드 포함) | `scripts/eas-setup.sh` |
| 스토어 제출 체크리스트 | `STORE_CHECKLIST.md` |
| 참고 커밋 | `e274c5b`(사전 설정) → `53600a1`(스크립트·게이트) → `a818265`(CNG 확정) → `3c5f210`(--strict) |

참고 문서: [Runtime versions](https://docs.expo.dev/eas-update/runtime-versions/) · [EAS Update getting started](https://docs.expo.dev/eas-update/getting-started/) · [App config](https://docs.expo.dev/versions/latest/config/app/)
