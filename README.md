# 틴톨 (TinTol) — 폰 접속 문제 해결 체크리스트

## 설치·실행 (윈도우 퀵스타트)

> 한 장 전체는 [`TINTOL_QUICKSTART_WIN.md`](TINTOL_QUICKSTART_WIN.md) · 인쇄용 [`TINTOL_QUICKSTART_WIN.html`](TINTOL_QUICKSTART_WIN.html) 참고 — 아래는 그 설치·실행 부분입니다. 폰 접속 문제는 아래 체크리스트와 진단 요약표로, 세션 상수는 다음 섹션에서 다룹니다.

### 준비물

| 항목 | 내용 |
|---|---|
| **tintol-source.zip** | 소스 전체 (권장 — 검증 스크립트 포함). 대안: **tintol-web-8082.zip**은 빌드 생략 즉시 실행용 |
| Node.js 20 이상 | 검증은 v22 LTS. 미설치면 아래 설치 방법 |
| 압축 해제 경로 | **한글·공백 없는 짧은 경로** 권장 (한글 경로는 도구마다 오동작 소지) |

### Node.js 미설치 시 설치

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

### 설치 → 검증 → 실행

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

**방화벽 규칙**(폰 접속용)은 `make-open-8082.bat`(추가) / `remove-8082.bat`(삭제)로 처리하고, **서버 동기화 테스트**(`node server/index.mjs` 별도 기동 후 설정 탭에서 가입·로그인 → 일정 추가 시 1.5초 후 자동 백업, 다른 기기 같은 계정 로그인 시 시작 때 자동 복원)은 퀵스타트 문서의 "서버 동기화까지 테스트" 절차를 따릅니다.

## 세션 상수 (.env 설정 — `server/index.mjs`)

동기화 서버(`node server/index.mjs`)의 세션 만료 규칙은 프로젝트 루트의 `.env` 파일에서 설정할 수 있습니다. `.env.example`을 복사해 `.env`를 만들고 값을 바꾸세요(`.env`는 커밋되지 않음). 단위는 모두 밀리초(ms) 정수입니다.

| 상수 | 의미 | 기본값 | 예시 (ms) |
|---|---|---|---|
| `SESSION_TTL_MS` | **비활성 만료 창** — 인증 요청(앱 실행 포함)마다 만료가 이 값으로 연장됨(슬라이딩). 앱을 가끔이라도 쓰면 로그인이 유지됨 | 30일 (2592000000) | `2592000000` |
| `SESSION_SLIDE_MIN_MS` | **디스크 쓰기 스로틀** — 세션 연장 시 남은 수명이 이 값 이상 늘어날 때만 data.json 재작성 | 1일 (86400000) | `86400000` |
| `SESSION_ABSOLUTE_MS` | **절대 상한** — 로그인 후 이 시간이 지나면 계속 사용해도 재로그인 필요 (무한 연장 방지) | 1년 (31536000000) | `31536000000` |

**상수 간 상호작용**:

- **슬라이딩 vs 절대 상한**: `SESSION_TTL_MS`는 "마지막 사용에서 얼마나 놀면 만료되는가"의 창이고, `SESSION_ABSOLUTE_MS`는 "로그인 시각으로부터 최대 얼마나 쓸 수 있는가"의 상한입니다. 아무리 자주 써도 `SESSION_ABSOLUTE_MS`가 지나면 재로그인이 필요하고, 반대로 30일간 안 쓰면 `SESSION_TTL_MS`가 지나 재로그인됩니다.
- **파싱 규칙**: 정수·양수만 허용 — 빈 값(0이 되는 함정)·NaN·음수·소수는 전부 기본값으로 폴백되고 서버 기동 시 경고가 출력됩니다.
- **관계 검증**: `SESSION_SLIDE_MIN_MS ≤ SESSION_TTL_MS ≤ SESSION_ABSOLUTE_MS`를 위반하면 3개 모두 기본값으로 폴백됩니다(부분 적용으로 만료 로직이 깨지는 것 방지).
- **적용 시점**: 값을 바꾸면 **서버 재시작이 필요합니다** — 상수는 서버 기동 시 한 번 읽힙니다. `.env` 파일이 없으면 위 표의 기본값으로 동작합니다.

**`.env` 설정 예시** (프로젝트 루트에 `.env` 파일로 저장 — 아래는 비활성 만료 7일로 줄인 예):

```env
SESSION_TTL_MS=604800000
SESSION_SLIDE_MIN_MS=86400000
SESSION_ABSOLUTE_MS=31536000000
```

> 웹 빌드(`npx expo export --platform web`)로 만든 `dist/`를 `spa-server.py`(포트 8082)로 띄우고 폰에서 접속할 때 사용하는 점검 목록입니다.
> 방화벽 규칙은 `make-open-8082.bat`(추가) / `remove-8082.bat`(삭제)로 처리하세요.

PC(Windows)에서 틴톨 웹 서버(`spa-server.py`, 포트 8082)를 띄우고 폰에서 접속할 때, 서버에서부터 바깥쪽으로 순서대로 점검하는 체크리스트입니다. 규칙 이름·포트·파일명은 이 프로젝트 실제 값 그대로입니다.

## 폰 접속 안 될 때 체크리스트 (서버 → 바깥 순서)

### 1. 서버 프로세스가 살아 있는가

```cmd
tasklist | findstr python
```

**통과**: `python.exe ... Console` 행이 보임.
**실패 시**: 프로젝트 루트에서 `python spa-server.py` 다시 실행. 콘솔 창이 닫히면 서버도 꺼지므로, 창을 최소화만 하고 닫지 마세요. 다시 띄울 때 "Address already in use"가 뜨면 이전 프로세스가 남은 것 — `taskkill /f /im python.exe` 후 재실행(주의: 파이썬 프로세스 전체가 죽습니다).

### 2. 포트가 리스닝 중이고, 0.0.0.0으로 바인딩됐는가 (가장 흔한 원인)

```cmd
netstat -ano | findstr :8082
```

또는 PowerShell:

```powershell
Get-NetTCPConnection -LocalPort 8082 | Format-Table LocalAddress,LocalPort,State,OwningProcess
```

**통과**: `TCP    0.0.0.0:8082    ...    LISTENING` — **0.0.0.0**이어야 함.
**실패 시**:
- `127.0.0.1:8082`만 보임 → `spa-server.py` 마지막 줄이 `S(('127.0.0.1', 8082), H)` 상태. 폰 접속용으론 `S(('', 8082), H)`로 고쳐야 합니다(프로젝트 사본에는 이미 `''`로 반영돼 있음). 고친 뒤 서버 재시작.
- 아무것도 안 보임 → 서버가 안 떠 있는 것. 1번으로.

### 3. PC 자신에서 로컬 접속이 되는가

```cmd
curl -o NUL -w "%{http_code}" http://127.0.0.1:8082/
```

**통과**: `200` 출력.
**실패 시**: 2번으로 돌아가 리스닝 상태 확인. curl이 없는 구버전 Windows라면 브라우저에서 `http://127.0.0.1:8082`로 확인해도 동일합니다.

### 4. PC 자신의 내부 IP로도 접속되는가 (방화벽 통과 여부의 분기점)

1단계에서 확인한 본인 IP로:

```cmd
curl -o NUL -w "%{http_code}" http://192.168.x.x:8082/
```

**통과**: `200` → 서버·방화벽 모두 정상. 폰만 문제 → 6번부터.
**실패 시**: 방화벽 문제 가능성 높음 → 5번으로.

### 5. 방화벽 규칙과 네트워크 프로필 확인

규칙 존재 확인(이미 `make-open-8082.bat`로 추가했을 것):

```cmd
netsh advfirewall firewall show rule name="TinTol Web 8082"
```

**통과**: `Enabled: Yes` · `Direction: In` · `Protocol: TCP` · `LocalPort: 8082` · `Profiles: 개인(Private)`.
**실패 시**: 규칙이 없으면 `make-open-8082.bat` 재실행(관리자 승격 자동).

네트워크 프로필이 Private인지 확인(PowerShell):

```powershell
Get-NetConnectionProfile
```

**통과**: 현재 Wi-Fi의 `NetworkCategory: Private`.
**실패 시**(Public): 설정 → 네트워크 및 인터넷 → Wi-Fi → 연결된 네트워크 → **개인 네트워크**로 변경. 공용으로 쓰고 싶다면 규칙을 `profile=any`로 재생성:

```cmd
netsh advfirewall firewall delete rule name="TinTol Web 8082"
netsh advfirewall firewall add rule name="TinTol Web 8082" dir=in action=allow protocol=TCP localport=8082 profile=any
```

백신(카스퍼스키·AVG 등)이 자체 방화벽을 끼워 넣는 경우도 있습니다 — 그런 백신이 설치돼 있으면 그 프로그램의 방화벽 설정에서 8082 허용을 확인하세요.

### 6. PC와 폰이 같은 서브넷인지

```cmd
ipconfig
```

**통과**: "무선 LAN 어댑터 Wi-Fi"의 IPv4(예: `192.168.0.14`)와 폰 설정의 Wi-Fi IP가 **앞 3자리까지 같음**(예: 폰 `192.168.0.23`). 서브넷 마스크가 `255.255.255.0` 기준.
**실패 시**:
- 폰이 모바일 데이터나 다른 Wi-Fi에 붙어 있음 → 같은 SSID에 연결.
- PC가 이더넷+Wi-Fi 둘 다면 여러 IPv4가 나오는데, 폰과 같은 대역의 **공유기가 준 주소**를 써야 합니다.
- `127.0.0.1`, VPN 가상 어댑터 주소는 제외 → VPN 켜져 있으면 끄고 재시도(아래 8번).

### 7. 폰 브라우저에서 접속

폰 Wi-Fi 설정에서 본인 IP 확인 후, 폰 브라우저에서:

```
http://192.168.x.x:8082
```

**통과**: 틴톨 화면이 뜸 → 완료. 딥 라우트(`/settings`)도 열어보세요.
**실패 시**: 아래 8·9번으로. 폰 브라우저가 `http://`를 차단하고 자동으로 `https://`로 바꾸는 경우가 있어요(주소창에 전부 직접 입력, HSTS 캐시 의심 시 시크릿 모드).

### 8. 공유기 문제 (AP 격리·게스트·대역 분리)

같은 Wi-Fi인데 4번(PC 본인 IP)은 되고 7번(폰)만 안 되면 공유기가 의심입니다.

- **AP(클라이언트) 격리**: 공유기 관리 페이지(보통 `192.168.0.1`·`192.168.1.1`) → 무선 설정에서 "AP 격리", "클라이언트 격리", "Wireless Isolation", "게스트 네트워크 격리" 항목 확인 → **해제**.
- **게스트 Wi-Fi**: PC와 폰이 같은 SSID인지 다시 확인 — 게스트는 본 네트워크와 격리된 경우가 많습니다.
- **2.4/5GHz 분리**: 공유기에서 `SSID_5G`처럼 이름을 나눠 둔 경우 같은 공유기라도 못 볼 수 있습니다. 가능하면 둘 중 하나에 맞추거나 밴드를 통일.

### 9. VPN·보안 소프트웨어

- VPN 클라이언트(회사 VPN 포함)가 켜져 있으면 끄고 `ipconfig`를 다시 확인 — 가상 어댑터 주소가 추가돼 접속이 꼬입니다.
- 백신·보안 소프트의 "네트워크 보호" 기능이 외부 기기 접근을 막는 경우가 있습니다(5번과 연결).

### 10. IP가 바뀌었는지 (DHCP)

공유기 재부팅·기기 재접속 후 내부 IP는 언제든 바뀔 수 있습니다.

```cmd
ipconfig
```

이전에 접속됐던 주소가 안 되면 이 명령 출력의 현재 IPv4로 다시 접속하세요. 자주 바뀌면 공유기에서 "DHCP 고정 할당(주소 예약)"으로 PC IP를 고정하는 방법도 있습니다.

## 진단 요약표

| 순서 | 확인 | 명령 | 통과 기준 | 실패 시 조치 |
|---|---|---|---|---|
| 1 | 프로세스 | `tasklist \| findstr python` | python.exe 존재 | `python spa-server.py` 재실행 |
| 2 | 리스닝·바인딩 | `netstat -ano \| findstr :8082` | `0.0.0.0:8082 LISTENING` | `spa-server.py`의 `S(('', 8082), H)` 확인 후 재시작 |
| 3 | 로컬 접속 | `curl -o NUL -w "%{http_code}" http://127.0.0.1:8082/` | `200` | 2번으로 |
| 4 | 내부 IP 접속 | `curl http://<내IP>:8082/` | `200` | 5번(방화벽)으로 |
| 5 | 방화벽·프로필 | `netsh ...show rule name="TinTol Web 8082"` / `Get-NetConnectionProfile` | 규칙 Yes + Private | bat 재실행 / 프로필 Private 변경 |
| 6 | 같은 서브넷 | `ipconfig` ↔ 폰 IP 비교 | 앞 3자리 동일 | 같은 SSID 연결, 데이터 끔 |
| 7 | 폰 접속 | 폰 브라우저 `http://<내IP>:8082` | 앱 화면 | 8·9번으로 |
| 8 | 공유기 | 관리 페이지 | AP 격리 해제, 같은 SSID | 격리 해제·대역 통일 |
| 9 | VPN·백신 | VPN 종료 | 끄고 재시도 | 백신 방화벽에서 8082 허용 |
| 10 | IP 변경 | `ipconfig` 재실행 | 현재 IP로 접속 | 공유기 DHCP 고정 할당 |

대부분의 실패는 2번(127.0.0.1 바인딩)과 5번(방화벽·공용 프로필)에서 발생합니다 — 폰까지 갈 필요 없이 4번에서 걸러지므로, 순서대로만 따라가면 어디가 문제인지 바로 좁혀집니다.
