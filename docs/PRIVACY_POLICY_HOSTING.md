# 개인정보 처리방침 GitHub Pages 호스팅 절차

> 대상 파일: `stores/privacy-policy.html` (한국어+영어 병기, 외부 리소스 없는 단일 HTML — 그대로 업로드 가능)
> 목적: 스토어 제출에 필요한 **개인정보 처리방침 페이지 URL** 확보 (`STORE_CHECKLIST.md` ③의 미체크 항목)
> 근거: GitHub Pages 공식 문서 확인 (2026-12-11) — 아래 인용은 전부 해당 문서 기준

## 0. 시작 전 확인 사항

- **Free 플랜 제한**: GitHub Pages는 GitHub Free에서는 **공개(public) 저장소**에서만 사용할 수 있습니다. 비공개 저장소도 Pro/Team/Enterprise Cloud 플랜에서는 사용 가능하지만, **페이지 자체는 저장소를 비공개로 둬도 인터넷에 공개적으로 노출됩니다** — 민감한 파일을 같은 저장소에 두지 마세요.
- **이 프로젝트 저장소에는 앱 소스 전체가 들어 있어** 공개 저장소로 바꾸길 꺼릴 수 있습니다. 그래서 아래 **절차 A(권장): 별도 소규모 공개 저장소**를 기본으로 하고, 절차 B(같은 저장소의 `gh-pages` 브랜치)는 저장소를 public으로 전환해도 괜찮을 때의 대안으로 정리했습니다.
- 발행 지연: 푸시 후 사이트가 반영되기까지 **최대 10분**이 걸릴 수 있습니다.
- 기본 URL 형식: `https://<사용자명>.github.io/<저장소명>/...` (커스텀 도메인 없이도 사용 가능)

## 1. 절차 A (권장) — 별도 소규모 공개 저장소로 호스팅

앱 소스를 공개하지 않고 처리방침 페이지만 발행하는 방법입니다. 2~3단계(파일 복사·진입 파일·`.nojekyll`)는 한 번에 자동 생성할 수 있습니다: `bash scripts/prepare-privacy-pages.sh [출력_디렉터리]` (기본 `dist-privacy`, git을 만지지 않음).

1. **새 공개 저장소 생성** — GitHub 우상단 `+` → **New repository** → 이름 지정(예: `tintol-privacy`) → Visibility를 **Public**으로 선택 → **Create repository**.
2. **파일 복사** — 이 저장소의 `stores/privacy-policy.html`을 새 저장소에 그대로 올립니다(웹 UI에서 "Add file → Upload files" 또는 로컬 복사).
3. **진입 파일 추가** — GitHub Pages는 발행 소스 폴더의 최상위에서 `index.html`, `index.md`, `README.md`를 진입 파일로 찾습니다. `privacy-policy.html`은 진입 파일이 아니므로, 아래 내용의 `index.html`을 하나 만들어 같이 올립니다(루트 URL을 처리방침으로 자동 이동):
   ```html
   <!DOCTYPE html>
   <html lang="ko"><head><meta charset="utf-8">
   <meta http-equiv="refresh" content="0; url=privacy-policy.html">
   <title>틴톨 개인정보 처리방침</title></head>
   <body><p><a href="privacy-policy.html">개인정보 처리방침</a> · <a href="privacy-policy.html">Privacy Policy</a></p></body></html>
   ```
4. **Pages 활성화** — 새 저장소의 **Settings → 좌측 사이드바 Pages** → "Build and deployment"의 Source를 **Deploy from a branch**로 선택 → Branch에서 사용할 브랜치(예: `main`)와 폴더 **`/(root)`** 선택 → **Save**.
5. **발행 대기·확인** — 최대 10분 후 아래 URL로 접속해 확인합니다:
   - `https://<사용자명>.github.io/tintol-privacy/` (진입 파일 자동 이동)
   - `https://<사용자명>.github.io/tintol-privacy/privacy-policy.html` (직접 링크)
6. **응답 검증** — 터미널에서 200 응답 확인:
   ```bash
   curl -I https://<사용자명>.github.io/tintol-privacy/privacy-policy.html
   # 기대값: HTTP/2 200, content-type: text/html
   ```
7. **스토어에 입력할 최종 URL** — 위 `privacy-policy.html` 직접 링크(6번에서 200 확인된 것)를 Play Console·App Store Connect에 입력합니다.

## 2. 절차 B (대안) — 같은 저장소의 `gh-pages` 브랜치

이 저장소(tintol 소스)를 **public으로 전환해도 괜찮은 경우**에만 사용하세요.

1. 저장소를 **public**으로 전환(Settings → General → Danger Zone → Change visibility) — Free 플랜 요건.
2. `gh-pages` 브랜치 생성 후 `stores/privacy-policy.html`을 **브랜치 루트**에 복사:
   ```bash
   git checkout --orphan gh-pages
   git rm -rf .
   cp stores/privacy-policy.html index.html   # 진입 파일 요건을 맞추기 위해 index.html로 복사
   git add index.html && git commit -m "개인정보 처리방침 페이지 발행"
   git push origin gh-pages
   ```
3. **Settings → Pages → Source: Deploy from a branch** → Branch: `gh-pages`, Folder: **`/(root)`** → Save.
4. 발행 지연 최대 10분 후 확인: `https://<사용자명>.github.io/tintol/` → `curl -I`로 200 확인.
5. 이 URL을 Play Console·App Store Connect에 입력합니다.

> 절차 B의 주의점: `docs/`(운영 가이드), `stores/`(메타데이터) 등 운영 문서가 저장소에 같이 공개됩니다. 공개가 부담되면 절차 A를 사용하세요.

## 3. `.nojekyll` — 필요한가?

- GitHub Pages는 기본적으로 Jekyll로 사이트를 빌드합니다. 순수 정적 HTML 사이트는 Jekyll이 없어도 되고, 문서 권고에 따라 **발행 소스 루트에 빈 `.nojekyll` 파일을 추가해 Jekyll 빌드를 비활성화**할 수 있습니다.
- 단일 HTML 파일(이 프로젝트의 처리방침)은 `_`로 시작하는 경로도 없어 Jekyll 빌드 문제 가능성이 낮지만, 확실하게 하려면 `.nojekyll`(빈 파일)을 발행 소스 루트에 함께 올리면 됩니다. GitHub Pages는 `.nojekyll`이 있으면 빌드를 건너뛰고 파일을 그대로 서빙합니다.

## 4. 스토어 입력 값 정리

| 스토어 | 입력 위치 | 입력할 URL |
|---|---|---|
| Google Play Console | App content → Privacy policy | 절차 A/B에서 확인된 `https://<사용자명>.github.io/<저장소>/privacy-policy.html` |
| App Store Connect | App Privacy 관련 개인정보 처리방침 URL 필드 | 동일 URL |

입력 전 `curl -I`로 **HTTP 200**을 확인하고, 브라우저에서 한국어·영어 두 섹션이 모두 보이는지 확인하세요.

## 5. 완료 후 체크리스트 반영

- [ ] 발행된 URL을 `STORE_CHECKLIST.md` ③의 "개인정보 처리방침 페이지 URL" 항목 옆에 기입하고 체크
- [ ] `stores/metadata-ko.md` 등 각 언어 메타데이터의 "처리방침 페이지 URL (미준비)" 문구를 실제 URL로 교체

## 참고

- GitHub Pages 사이트 생성 (진입 파일·발행 소스·10분 지연·Free 플랜 공개 저장소 요건): https://docs.github.com/en/pages/getting-started-with-github-pages/creating-a-github-pages-site
- Jekyll 우회(`.nojekyll`) 관련: 같은 문서의 "Static site generators" 절
- 이 저장소의 처리방침 원본: `stores/privacy-policy.html` (커밋 `094e4c8`)
