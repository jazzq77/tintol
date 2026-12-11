# 틴톨 (TinTol) 윈도우 퀵스타트 — 한 장

> 기준: 커밋 `de9d3f9` · 검증 환경 Node v22.23.5 / npm 10.9.9 · 확인일 2026-12-11

## 준비물

| 항목 | 내용 |
|---|---|
| **tintol-source.zip** | 소스 전체 (권장 — 검증 스크립트 포함). 대안: **tintol-web-8082.zip**은 빌드 생략 즉시 실행용 |
| Node.js 20 이상 | 검증은 v22 LTS. 미설치면 아래 설치 방법 |
| 압축 해제 경로 | **한글·공백 없는 짧은 경로** 권장 (한글 경로는 도구마다 오동작 소지) |

## Node.js 미설치 시 설치

**방법 A — winget (PowerShell):**

```powershell
winget install -e --id OpenJS.NodeJS.LTS
```

**방법 B — 직접 설치:**

- https://nodejs.org/ko 에서 **LTS** Windows Installer (.msi) 내려받아 실행
- 기본값으로 전부 "다음" — npm이 함께 설치됨

> **주의:** 설치 직후 실행 중인 터미널은 PATH가 갱신되지 않아 `node`를 못 찾습니다 — **새 터미널을 다시 열고** 확인하세요.

```powershell
node -v   # v22.x.x 등 출력 확인
npm -v    # 10.x 등 출력 확인
```

## 설치 → 검증 → 실행

```powershell
# 1. 압축 해제한 폴더로 이동
cd 압축 해제한 폴더

# 2. 의존성 설치 (package-lock 고정 설치)
npm ci

# 3. 통합 검증 20건 (시나리오 8 + 치명적 12)
npm run verify:all

# 4. 웹 빌드
npx expo export --platform web

# 5. 로컬 서빙 (SPA fallback 지원)
npx serve dist -l 8082
```

**실행 확인:** 브라우저에서 `http://localhost:8082` 열기 — 틴톨 화면이 뜨면 완료

> 검증됨 (db6bcaf): 설치 섹션 명령·경로 표기('압축 해제한 폴더') 확정 — 새 worktree 클린 설치에서 5단계 순서대로 실측 통과(npm ci 582 패키지 → verify:all 20/20 → expo export 성공 → serve 8082 기동, SPA 라우트 200)

## 폰(아이폰·안드로이드)에서 접속

| 단계 | 내용 |
|---|---|
| 1. 같은 Wi-Fi | PC와 폰을 **같은 공유기·같은 SSID**에 연결 (게스트망·모바일 데이터 X) |
| 2. PC 내부 IP 확인 | PowerShell: `ipconfig` → 무선 LAN 어댑터의 **IPv4 주소** (예: 192.168.0.14) |
| 3. 폰 브라우저 접속 | `http://192.168.0.14:8082` (본인 IP로 대체) — 홈 화면 추가하면 앱처럼 사용 가능 |
| 4. 안 될 때 | 아래 트러블슈팅 표의 위→아래 순서로 점검 |

## 서버 동기화까지 테스트 (선택)

```powershell
# 별도 터미널에서 동기화 서버 기동 (세션: 재시작 후에도 유지, 비활성 30일 만료·슬라이딩 연장)
node server/index.mjs
# → [tintol-server] listening on :8790
```

- 앱 설정 탭 → 이메일·비밀번호(6자 이상)로 **가입하기** → 일정 추가 시 1.5초 후 자동 백업
- 다른 기기(폰)에서 **같은 계정으로 로그인** → 앱 시작 때 자동 복원 (충돌은 항목별 타임스탬프 병합 — 서버 도착 순서 승)

## 트러블슈팅

| 증상 | 조치 (위→아래 순서) |
|---|---|
| PowerShell에서 `npm.ps1 cannot be loaded` (실행 정책 차단) | 관리자 PowerShell에서: `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` — 또는 PowerShell 대신 **cmd**에서 실행 |
| `'node' is not recognized` | 터미널 재오픈(갱신된 PATH 적용) → `node -v` 재확인 |
| `npm ci` 실패 (lock 불일치) | `npm install`로 대체 가능 |
| 8082 포트 충돌 | `npx serve dist -l 8083` 등 다른 포트 사용 |
| 폰에서 접속 안 됨 (PC는 됨) | ① PC에서 `http://내IP:8082` 자가 접속 확인 ② Wi-Fi를 **개인 네트워크**로 변경 후 방화벽 규칙 추가: `setup-all-8082.bat` 관리자 실행 ③ 공유기 AP 격리 해제 |
| verify:all 실패 | `npm run verify:critical` 단독 실행으로 치명적 12건만 재확인 — 실패 항목명으로 원인 특정 |

---

틴톨 윈도우 퀵스타트 · 기준 커밋 `de9d3f9` (verify:all = 시나리오 8 + critical 12 = 20건, `VERIFY_ALL_EXIT=0` 실측) · 2026-12-11 · 검증 환경: Node v22.23.5 / npm 10.9.9
