# 원격 연결·푸시 후 실행 절차 (④번) — 명령·기대 결과·확인 포인트

> **범위 원칙**: 문서·CI 추가는 사용자가 요청한 범위 안에서만 진행합니다. 이 문서와 기존 CI 워크플로는 그대로 유지합니다.
>
> 이 문서는 저장소 실측값(2026-12-11 확인)을 기준으로 작성되었습니다.
> - 브랜치: `master` · HEAD 해시는 실행 시점마다 바뀌므로 이 문서에 고정값을 적지 않음 — §0의 `git rev-parse HEAD` 출력이 기대값
> - 커밋 제목: `actionlint 설치 단계 강화: curl -fsSL --retry 3 파일 다운로드·실행 분리, test -x 존재 검증, timeout-minutes 5, set -euo pipefail — 프로세스 치환의 조용한 통과(네트워크 실패가 step 실패로 표시되지 않는 문제) 제거`
> - 워크플로 파일: `.github/workflows/shellcheck.yml` 1개 — 워크플로 이름 **`ShellCheck`**, 트리거 push·PR(`paths: scripts/*.sh`, `.github/workflows/**`), 잡 2개: **`shellcheck`**(`Run shellcheck` 스텝), **`actionlint`**(`Install actionlint (pinned 1.7.12)` → `Run actionlint` 스텝)
> - 이 문서의 `myorg`/`myrepo`는 **예시 값**입니다 — 실제로는 본인의 GitHub 사용자(또는 조직)명과 저장소 이름으로 바꿔야 합니다

## 0. 전제 (이미 완료된 상태)

- 로컬 `master`에 커밋들이 쌓여 있고 작업 트리가 클린함(확인 완료). 기대 해시는 이 문서에 적지 않고, 아래 명령 출력으로 매번 확인합니다.
- 아직 원격(`origin`)이 없고 GitHub 인증(gh/토큰/SSH)이 없는 상태 — §0-1부터 실행.
- **시작 전 기록 (이후 모든 단계의 기대값):**
  ```bash
  git status --short              # 기대: 빈 출력 (작업 트리 클린)
  LOCAL=$(git rev-parse HEAD)     # 푸시할 커밋 해시를 변수로 기록 (40자)
  echo "$LOCAL"                   # ← 이 출력이 기대값. 문서에 하드코딩하지 않습니다.
  ```

---

## 0-1. 원격 등록 전제 조건 (§1 시작 전 확인)

`git remote add origin`이 실패하거나, 등록에는 성공해도 푸시가 막히는 일을 없애기 위한 사전 확인입니다. 아래 세 가지가 준비되어 있어야 §1로 넘어갑니다. 이 섹션의 `myorg`·`myrepo`는 **예시 값**이며, 실제로는 본인의 GitHub 사용자(또는 조직)명과 저장소 이름으로 바꿔야 합니다.

**(1) 저장소 접근·권한**
- GitHub에 `myorg/myrepo` 저장소가 **미리 생성**되어 있어야 합니다 (README 자동 생성 없는 빈 저장소 권장).
- 해당 저장소에 대한 **쓰기 권한**(owner이거나 collaborator로 초대됨)이 필요합니다.

**(2) 인증 수단 (둘 중 하나)**
- **SSH 키**: `ssh-keygen`으로 키 생성 → 공개키(`cat ~/.ssh/id_ed25519.pub`)를 GitHub Settings → SSH and GPG keys에 등록. 확인: `ssh -T git@github.com` → `Hi myorg! You've successfully authenticated.`
- **토큰(HTTPS)**: PAT 발급 후 `gh auth login`으로 저장하거나, 푸시 시 사용자명·토큰 입력. 확인: `gh auth status` → `Logged in to github.com`.

**(3) 원격 URL 형식**
- SSH: `git@github.com:myorg/myrepo.git`
- HTTPS: `https://github.com/myorg/myrepo.git`

**등록 — `git remote add origin <URL>`**

```bash
git remote add origin git@github.com:myorg/myrepo.git   # 또는 https://github.com/myorg/myrepo.git
```

**등록 확인 — `git remote -v`**

```bash
git remote -v
# 기대 출력 (두 줄):
# origin  git@github.com:myorg/myrepo.git (fetch)
# origin  git@github.com:myorg/myrepo.git (push)
```

- 이 문서가 작성된 시점에는 `git remote -v`가 **빈 출력**(리모트 미등록, exit 0)인 상태이므로, 위 등록 단계가 필요합니다.

**origin이 이미 존재할 때 — `git remote set-url origin <URL>`**

`git remote add origin`을 두 번 실행하면 `error: remote origin already exists.`로 실패합니다. URL을 바꿔야 할 때는 `add` 대신:

```bash
git remote set-url origin git@github.com:myorg/myrepo.git
```

바꾼 뒤 `git remote -v`로 새 URL 두 줄(fetch/push)을 다시 확인하세요. 이 확인이 끝나면 §1의 `origin` 등록 단계는 이미 완료된 상태이므로 §2(푸시)로 진행합니다.

---

## 1단계 — 원격 연결 (`origin` 등록)

> §0-1에서 이미 `git remote add origin`을 마쳤다면 이 단계는 생략합니다 (`git remote -v`에 origin 두 줄이 보이면 완료).

```bash
git remote add origin git@github.com:myorg/myrepo.git
```

- **기대 결과**: 출력 없음, `git remote -v` 실행 시 아래 두 줄이 보임:
  ```
  origin  git@github.com:myorg/myrepo.git (fetch)
  origin  git@github.com:myorg/myrepo.git (push)
  ```
- **확인 포인트**:
  - `myorg/myrepo`는 GitHub에서 미리 만든 **빈 저장소** 이름과 정확히 일치해야 함 (README 자동 생성 없이 만든 저장소 권장 — README 커밋이 있으면 이후 push가 거부됨)
  - SSH 키 미등록 상태면 `git@github.com: Permission denied (publickey)`가 푸시 시점에 발생 → 트러블슈팅 §5-1 참고

## 2단계 — 푸시

```bash
git push -u origin master
```

- **기대 결과**:
  ```
  Enumerating objects: ..., Counting objects: ...
  Writing objects: 100% (...), done.
  To github.com:myorg/myrepo.git
   * [new branch]      master -> master
  branch 'master' set up to track 'origin/master'.
  ```
- **확인 포인트**:
  - 푸시된 마지막 커밋이 §0에서 기록한 `$LOCAL`과 같은지 — `git log -1 --format='%H'`의 출력이 `echo "$LOCAL"`과 일치하면 통과
  - 거부 메시지(`! [rejected] ... fetch first`)가 보이면 원격에 이미 커밋이 있다는 뜻 → 트러블슈팅 §5-2

## 3단계 — 푸시 검증 (원격 SHA 일치 확인 · 4개 본분기 + 보조 1개(②-x) 판정 · 종료 코드 포함)

> **실행 방법**: 아래 블록(이미 `tintol_verify` 함수로 정의됨)을 통째로 붙여넣은 뒤, `tintol_verify; echo "exit=$?"` 한 줄로 실행하세요. 함수가 `exit` 대신 `return`을 쓰므로 대화형 셸이 끊기지 않습니다.
> ```bash
> tintol_verify; echo "exit=$?"
> ```
> **종료 코드**: `0`=① PASS(해시 일치) · `10`=②-0 브랜치 미푸시 · `11`=② 해시 불일치 · `12`=②-x 원격 접근 불가 · `13`=③ 원격 미등록 — **① 외에는 모두 비0** (CI 게이트에서 FAIL=비0으로 간주하면 됨)

```bash
tintol_verify() {
  set -u
  LOCAL=$(git rev-parse HEAD)      # 푸시할 커밋 해시를 여기서 다시 기록 (단독 실행 대비)
  echo "LOCAL=$LOCAL"              # 40자 16진수가 출력되는지 먼저 확인
  REMOTE=""
  if git remote get-url origin >/dev/null 2>&1; then   # [전제] origin 등록 여부 — 종료 코드로만 판정
    ls_out=$(git ls-remote --exit-code origin refs/heads/master 2>/dev/null)  # 전체 ref명 사용, 종료 코드: 0=브랜치 존재 / 2=브랜치 없음(미푸시) / 기타=접근 실패
    ls_code=$?
    if [ "$ls_code" -eq 2 ]; then                     # 원격은 있지만 이 브랜치가 한 번도 푸시되지 않은 상태
      echo "판정 ②-0 FAIL(브랜치 미푸시): origin에는 refs/heads/master가 아직 없습니다 — §2의 'git push -u origin master'를 먼저 실행한 뒤 재검사하세요"
      return 10
    elif [ "$ls_code" -ne 0 ]; then                   # 0/2 이외(네트워크 오류·인증 실패 등)는 미푸시로 절대 취급하지 않음
      echo "판정 ②-x FAIL(원격 접근 불가): ls-remote 종료 코드 $ls_code — 네트워크·인증 문제로 원격 상태를 확인할 수 없음 (미푸시 아님) — §5-1/§5-4 참고"
      return 12
    else
      REMOTE=$(echo "$ls_out" | cut -f1)              # 원격이 가리키는 커밋 해시 (40자)
      echo "REMOTE=$REMOTE"
      if [ "$LOCAL" = "$REMOTE" ]; then
        echo "판정 ① PASS(해시 일치): 로컬 HEAD와 원격 SHA 일치"
        return 0
      else
        echo "판정 ② FAIL(해시 불일치): 푸시 실패 또는 원격에 다른 커밋이 올라감"
        return 11
      fi
    fi
  else
    echo "판정 ③ FAIL(원격 미등록): origin이 없어 푸시 자체가 불가 — §0-1의 원격 등록 후 재실행"
    echo "       로컬 근거: LOCAL=$LOCAL, 작업 트리 $( [ -z "$(git status --porcelain)" ] && echo '클린' || echo '변경 있음' ) — 3-1 절차가 PASS면 '원격 연결만 남은' 상태"
    return 13
  fi
}
```

- **판정은 4개 본분기(①, ②-0, ②, ③) + 보조 1개(②-x)이고 서로 배타적입니다** (하나가 반드시 선택되고, 다른 판정으로 넘어가지 않음) — 종료 코드로 CI에 그대로 전달됩니다:

| 분기 | 조건 (판정 근거) | 결과 | 종료 코드 |
|---|---|---|---|
| ① 해시 일치 | origin이 있고, `git ls-remote --exit-code` 종료 코드 **0**(브랜치 존재), `$LOCAL`과 `$REMOTE` 두 40자 문자열이 **완전히 같음** | **PASS** — 푸시 성공 확정 | `0` |
| ②-0 브랜치 미푸시 | origin이 있고, 종료 코드 **2**(refs/heads/master 없음 — 빈 저장소 또는 이 브랜치 미푸시) | **FAIL** — 로컬 커밋은 정상, `git push -u origin master`만 남은 상태 | `10` |
| ② 해시 불일치 | origin이 있고, 종료 코드 **0**, 두 문자열이 **한 글자라도 다름** | **FAIL** — 푸시 실패 또는 원격에 다른 커밋이 올라간 상태 | `11` |
| ③ 원격 미등록 | `git remote get-url origin`이 **실패**(종료 코드 0 아님, stderr `error: No such remote 'origin'`) | **FAIL** — 원격이 없어 푸시 자체가 불가. 로컬 근거(§3-1)가 PASS면 '원격 연결만 남음' 상태로 해석 | `13` |
| (보조) ②-x 접근 불가 | origin이 있으나 종료 코드가 0/2 이외(네트워크 오류·인증 실패 등) | **FAIL** — 원격 상태 확인 자체가 불가. **②-0(미푸시)으로 절대 취급하지 않음** | `12` |
- ②-0과 ②를 나눈 이유: `ls-remote`는 원격에 브랜치가 없을 때 빈 출력만 내놓고 종료 코드만 다르므로, **`--exit-code` 없이는 미푸시와 정상 비교를 구분할 수 없습니다.** ②-0을 별도 분기로 두면 "푸시만 하면 되는 상태"인지, "푸시했는데 내용이 다른 상태"인지가 정확히 갈립니다.
- ②-x를 ②-0에 합치지 않은 이유: 네트워크·인증 실패는 '브랜치가 없다'는 증거가 아니므로, 미푸시 판정을 오류 시 오답이 됩니다.
- ③은 원격이 없는 상태의 FAIL이며, 로컬 근거(§3-1)가 PASS면 '원격 연결만 남음' 상태로 해석됩니다.
- **원칙**: 기대값은 항상 명령 출력(`echo "$LOCAL"`, `echo "REMOTE=$REMOTE"`)에서 나오는 것이고, 이 문서에는 고정 해시로 적지 않습니다.

### 3-1. 대체 확인 절차 (원격이 없을 때 — `git remote -v`가 빈 출력인 상태)

원격 등록 전이라도 로컬 저장소 상태는 아래 4가지로 검증할 수 있습니다. `git remote -v`가 아무것도 출력하지 않는(리모트 미등록) 상태에서 실행하세요. 이 검사만 통과하면 "원격 연결만 남았다"고 결론지을 수 있습니다.

```bash
# (1) 대상 브랜치 확인 — 기대: master (이 저장소의 작업 브랜치)
git branch --show-current

# (2) 커밋 해시 기록 — 기대: 40자 16진수 해시 1줄. 이 값을 §0의 $LOCAL로 쓴다.
git rev-parse HEAD

# (3) 작업 트리 클린 확인 — 기대: 아무것도 출력되지 않고 종료 코드 0
git status --porcelain; echo "porcelain_exit=$?"

# (4) (선택) 커밋 이력 최근 3개 — 해시·제목으로 최신 커밋 식별, history 깨짐 여부 확인
git log --oneline -n 3

# (5) (선택) 객체 저장소 무결성 — 기대: "no valid emails" 등 경고 없이 종료 코드 0
git fsck --no-progress; echo "fsck_exit=$?"
```

- **기대 결과**:
  - (1) `master`
  - (2) `1e494a7996746a6ccdb4e82eed78873ff63e930f` — *이 값은 이 절차를 처음 실행했을 때의 HEAD 예시이며, 실행 시점의 `git rev-parse HEAD` 출력이 기대값입니다(고정값 아님)*
  - (3) 출력 없음 + `porcelain_exit=0` → **클린**. 파일이 하나라도 나오면 커밋 안 된 변경이 있는 상태
  - (4) 최근 커밋 제목이 예상한 작업과 일치
  - (5) 종료 코드 0이면 손상 없음
- **합격 기준**: (1)~(3) 전부 기대대로면 **PASS(원격 연결만 남음)**. (2)의 해시가 §0의 `$LOCAL`과 다르면 커밋이 더 쌓였거나 다른 브랜치에 있는 것이므로 `git log --oneline -n 3`으로 위치를 확인하세요.
- **원격이 생긴 뒤에는**: 이 3-1 대신 위 §3 본문의 `$LOCAL`/`$REMOTE` 비교를 실행합니다 (§3이 최종 판정, 3-1은 보조).

## 4단계 — GitHub Actions 실행 확인

푸시된 HEAD 커밋(`$LOCAL`)에는 `.github/workflows/shellcheck.yml`이 포함되어 있고, 이 파일의 push 트리거 `paths`에 `.github/workflows/**`가 있어 **이 푸시 자체가 ShellCheck 워크플로를 실행합니다.**

### 4-A. 실행 목록 확인 (`gh run list`)

```bash
gh run list --repo myorg/myrepo --workflow shellcheck.yml --limit 5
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
  - event가 `push`, head SHA가 `$LOCAL`과 같은지:
    ```bash
    gh run list --repo myorg/myrepo --workflow shellcheck.yml --limit 1 --json headSha,displayTitle,event,status
    ```
    기대 출력의 `headSha` 값이 `echo "$LOCAL"` 결과와 같으면 통과 (고정 해시 아님)

### 4-B. 진행 상황 실시간 확인 (`gh run watch`)

```bash
gh run watch <RUN_ID> --repo myorg/myrepo   # <RUN_ID>는 4-A에서 확인한 값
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
gh run view <RUN_ID> --repo myorg/myrepo
gh run view <RUN_ID> --repo myorg/myrepo --log-failed   # 실패한 스텝의 로그만 출력 (성공 시 출력 없음)
```

- **기대 결과**: `gh run view`는 모든 잡이 `success`로 요약되고, `--log-failed`는 **아무것도 출력하지 않음**(실패한 스텝이 없으므로).
- **확인 포인트**:
  - actionlint 잡 성공 로그에 `Install actionlint (pinned 1.7.12)` 스텝이 포함되어 있고, 그 안에서 다운로드 스크립트가 actionlint **1.7.12**를 설치한 흔적이 있는지 — 실패 시 원인 파악은 트러블슈팅 §5-3

### 4-D. 웹 UI에서 확인 (gh 없이)

- URL: `https://github.com/myorg/myrepo/actions` → 좌측 워크플로 목록에서 **ShellCheck** → 해당 run 클릭
- **확인 포인트**: run 상세 화면의 `head_sha`가 §0의 `$LOCAL`과 같은지, 두 잡(`shellcheck`, `actionlint`)이 모두 초록(check) 아이콘인지

## 5. 트러블슈팅

### 5-1. 푸시 시 `Permission denied (publickey)`

- **원인**: SSH 키 미등록 (현재 샌드박스에서 확인된 것과 동일한 증상).
- **해결**: `ssh-keygen` → `cat ~/.ssh/id_ed25519.pub`를 GitHub Settings → SSH and GPG keys에 등록, 또는 HTTPS 원격 + `gh auth login` 사용:
  ```bash
  git remote set-url origin https://github.com/myorg/myrepo.git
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
| 1 | `git ls-remote --exit-code origin refs/heads/master` 해시 | `$REMOTE` = `$LOCAL` (§3 판정 ① — 고정값 아님; 브랜치 미푸시면 판정 ②-0) |
| 2 | `gh run list`의 워크플로·이벤트·SHA | `ShellCheck` · `push` · headSha = `$LOCAL` |
| 3 | 잡 구성 | `shellcheck` + `actionlint` 2개, 병렬 실행 |
| 4 | 최종 상태 | 두 잡 모두 `success`, `--log-failed` 출력 없음 |
