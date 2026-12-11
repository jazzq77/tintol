# 원격 연결·푸시 후 실행 절차 (④번) — 명령·기대 결과·확인 포인트

> 이 문서는 저장소 실측값(2026-12-11 확인)을 기준으로 작성되었습니다.
> - 브랜치: `master` · HEAD: `7826e97d9f344e1241eb00ece477d15f5bc86452` (단축 `7826e97`)
> - 커밋 제목: `actionlint 설치 단계 강화: curl -fsSL --retry 3 파일 다운로드·실행 분리, test -x 존재 검증, timeout-minutes 5, set -euo pipefail — 프로세스 치환의 조용한 통과(네트워크 실패가 step 실패로 표시되지 않는 문제) 제거`
> - 워크플로 파일: `.github/workflows/shellcheck.yml` 1개 — 워크플로 이름 **`ShellCheck`**, 트리거 push·PR(`paths: scripts/*.sh`, `.github/workflows/**`), 잡 2개: **`shellcheck`**(`Run shellcheck` 스텝), **`actionlint`**(`Install actionlint (pinned 1.7.12)` → `Run actionlint` 스텝)
> - `<USER>`, `<REPO>`는 사용자 값으로 치환할 것

## 0. 전제 (이미 완료된 상태)

- 커밋 `7826e97`이 로컬 `master`의 HEAD이고 작업 트리가 클린함(확인 완료).
- 아직 원격(`origin`)이 없고 GitHub 인증(gh/토큰/SSH)이 없는 상태 — 1단계부터 실행.

---

## 1단계 — 원격 연결 (`origin` 등록)

```bash
git remote add origin git@github.com:<USER>/<REPO>.git
```

- **기대 결과**: 출력 없음, `git remote -v` 실행 시 아래 두 줄이 보임:
  ```
  origin  git@github.com:<USER>/<REPO>.git (fetch)
  origin  git@github.com:<USER>/<REPO>.git (push)
  ```
- **확인 포인트**:
  - `<USER>/<REPO>`는 GitHub에서 미리 만든 **빈 저장소** 이름과 정확히 일치해야 함 (README 자동 생성 없이 만든 저장소 권장 — README 커밋이 있으면 이후 push가 거부됨)
  - SSH 키 미등록 상태면 `git@github.com: Permission denied (publickey)`가 푸시 시점에 발생 → 트러블슈팅 §5-1 참고

## 2단계 — 푸시

```bash
git push -u origin master
```

- **기대 결과**:
  ```
  Enumerating objects: ..., Counting objects: ...
  Writing objects: 100% (...), done.
  To github.com:<USER>/<REPO>.git
   * [new branch]      master -> master
  branch 'master' set up to track 'origin/master'.
  ```
- **확인 포인트**:
  - 푸시된 마지막 커밋이 `7826e97`인지 — 출력의 마지막 줄 또는 직후 `git log -1 --oneline`으로 확인
  - 거부 메시지(`! [rejected] ... fetch first`)가 보이면 원격에 이미 커밋이 있다는 뜻 → 트러블슈팅 §5-2

## 3단계 — 푸시 검증 (원격 SHA 일치 확인)

```bash
git ls-remote origin master
```

- **기대 결과**:
  ```
  7826e97d9f344e1241eb00ece477d15f5bc86452	refs/heads/master
  ```
- **확인 포인트**:
  - **40자 해시가 로컬 HEAD(`7826e97d9f344e1241eb00ece477d15f5bc86452`)와 완전히 같아야 함** — 다르면 푸시가 실패했거나 다른 커밋이 올라간 것
  - 단축형 비교: `git ls-remote origin master | cut -c1-7` → `7826e97`

## 4단계 — GitHub Actions 실행 확인

커밋 `7826e97`에는 `.github/workflows/shellcheck.yml`이 포함되어 있고, 이 파일의 push 트리거 `paths`에 `.github/workflows/**`가 있어 **이 푸시 자체가 ShellCheck 워크플로를 실행합니다.**

### 4-A. 실행 목록 확인 (`gh run list`)

```bash
gh run list --repo <USER>/<REPO> --workflow shellcheck.yml --limit 5
```

- **기대 결과** (STATUS 열이 첫 라운드에서는 진행 중일 수 있음):
  ```
  completed  success     ShellCheck  <BRANCH>  push  <RUN_ID>
  ```
  또는 진행 중:
  ```
  in_progress  —        ShellCheck  <BRANCH>  push  <RUN_ID>
  ```
- **확인 포인트**:
  - 워크플로 이름이 **`ShellCheck`**로 표시되는지 (`shellcheck.yml`의 `name:` 값)
  - event가 `push`, head SHA가 `7826e97`인지:
    ```bash
    gh run list --repo <USER>/<REPO> --workflow shellcheck.yml --limit 1 --json headSha,displayTitle,event,status
    ```
    기대 출력에 `"headSha": "7826e97d9f344e1241eb00ece477d15f5bc86452"` 포함

### 4-B. 진행 상황 실시간 확인 (`gh run watch`)

```bash
gh run watch <RUN_ID> --repo <USER>/<REPO>   # <RUN_ID>는 4-A에서 확인한 값
```

- **기대 결과**: 두 잡이 **병렬**로 실행되는 모습이 표시됨:
  ```
  ✓ master · ShellCheck
  Total steps: ...
  JOBS
  ✓ shellcheck    Run shellcheck                  <완료 시간>
  ✓ actionlint    Install actionlint (pinned 1.7.12)
  ✓ actionlint    Run actionlint
  ```
- **확인 포인트**:
  - 잡 이름 2개(`shellcheck`, `actionlint`)가 워크플로 파일의 `jobs:` 키와 정확히 일치하는지
  - actionlint 잡은 스텝이 `Install actionlint (pinned 1.7.12)` → `Run actionlint` 순서로 실행되는지

### 4-C. 결과 상세 확인 (`gh run view --log-failed`)

```bash
gh run view <RUN_ID> --repo <USER>/<REPO>
gh run view <RUN_ID> --repo <USER>/<REPO> --log-failed   # 실패한 스텝의 로그만 출력 (성공 시 출력 없음)
```

- **기대 결과**: `gh run view`는 모든 잡이 `success`로 요약되고, `--log-failed`는 **아무것도 출력하지 않음**(실패한 스텝이 없으므로).
- **확인 포인트**:
  - actionlint 잡 성공 로그에 `Install actionlint (pinned 1.7.12)` 스텝이 포함되어 있고, 그 안에서 다운로드 스크립트가 actionlint **1.7.12**를 설치한 흔적이 있는지 — 실패 시 원인 파악은 트러블슈팅 §5-3

### 4-D. 웹 UI에서 확인 (gh 없이)

- URL: `https://github.com/<USER>/<REPO>/actions` → 좌측 워크플로 목록에서 **ShellCheck** → 해당 run 클릭
- **확인 포인트**: run 상세 화면에서 `head_sha`가 `7826e97`인지, 두 잡(`shellcheck`, `actionlint`)이 모두 초록(check) 아이콘인지

## 5. 트러블슈팅

### 5-1. 푸시 시 `Permission denied (publickey)`

- **원인**: SSH 키 미등록 (현재 샌드박스에서 확인된 것과 동일한 증상).
- **해결**: `ssh-keygen` → `cat ~/.ssh/id_ed25519.pub`를 GitHub Settings → SSH and GPG keys에 등록, 또는 HTTPS 원격 + `gh auth login` 사용:
  ```bash
  git remote set-url origin https://github.com/<USER>/<REPO>.git
  gh auth login
  ```

### 5-2. 푸시 거부 (`! [rejected] ... fetch first`)

- **원인**: 원격 저장소 생성 시 README 등이 자동 커밋되어 원격이 비어 있지 않음.
- **해결**: 원격 내용이 불필요하면 강제 푸시(주의: 원격 커밋 소멸):
  ```bash
  git push -u origin master --force
  ```
  또는 원격 내용을 병합: `git pull origin master --rebase` 후 재푸시.

### 5-3. actionlint 잡 실패 시

| 실패 스텝 | 원인 | 확인·조치 |
|---|---|---|
| `Install actionlint (pinned 1.7.12)` | 네트워크 오류, 버전 태그 오류, 스크립트 변경 | 로그에서 `curl: (n)` 또는 `Done: <버전>` 확인 — 1.7.12가 유효한지 https://github.com/rhysd/actionlint/releases 에서 대조; 이 강화 단계는 네트워크 실패 시 반드시 이 스텝에서 실패하도록 설계됨(`curl -fsSL`, `test -x`) — **`Run actionlint` 스텝이 실패하고 Install이 성공이면 설치 경로 문제** |
| `Run shellcheck` | 셸 스크립트의 스타일 위반(SC 코드) | 로그의 `scripts/...:line:col: SCxxxx` 메시지 확인 후 해당 파일 수정 — 로컬 재현: `shellcheck -x -S style scripts/*.sh` |
| `Run actionlint` | 워크플로 YAML의 문법·식 오류 | 로그의 `file:line:col: message` 확인 — 로컬 재현: `actionlint -no-color .github/workflows/*.y*ml` |

### 5-4. `gh`가 인증되지 않음 (`gh auth status` 실패)

- `gh auth login`을 먼저 실행하거나, `GH_TOKEN` 환경변수에 PAT를 설정:
  ```bash
  gh auth login          # 대화형
  # 또는
  export GH_TOKEN=<PAT>  # read:actions 권한 포함
  ```

## 6. 성공 기준 요약 (전부 충족해야 함)

| # | 확인 항목 | 기대 값 |
|---|---|---|
| 1 | `git ls-remote origin master` 해시 | `7826e97d9f344e1241eb00ece477d15f5bc86452` (로컬 HEAD와 동일) |
| 2 | `gh run list`의 워크플로·이벤트·SHA | `ShellCheck` · `push` · `7826e97…` |
| 3 | 잡 구성 | `shellcheck` + `actionlint` 2개, 병렬 실행 |
| 4 | 최종 상태 | 두 잡 모두 `success`, `--log-failed` 출력 없음 |
