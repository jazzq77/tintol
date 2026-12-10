# 오늘결 — 스토어 제출 체크리스트

> 코드·설정은 프로젝트에 포함 완료. **샌드박스에서 불가한 항목(④⑤)은 사용자 실행 필요.**
> 완료 기준: 각 항목의 "확인 방법"을 통과하면 체크.

## ① 앱 자격·계정 (사용자 준비 필요)

- [ ] **Apple Developer Program** 가입 ($99/년) — https://developer.apple.com
- [ ] **Google Play Console** 계정 + 개발자 등록 ($25 1회) — https://play.google.com/console
- [ ] Expo 계정 + `eas login` 완료, `eas init`으로 프로젝트 연결
- [ ] `eas.json`의 `submit.production.ios.appleId`·`ascAppId`에 실제 값 입력
- [ ] Google Play 서비스 계정 키 발급 후 `secrets/play-service-account.json` 저장 (`.gitignore`에 secrets/ 추가 완료)

## ② 프로젝트 설정 (프로젝트에 포함 — 확인만)

- [x] 앱 이름: 오늘결 (`app.json` name)
- [x] 번들 ID: `com.oneaday.app` (iOS bundleIdentifier / Android package)
- [x] 알림 권한 설정: `expo-notifications` 플러그인 + Android `POST_NOTIFICATIONS`
- [x] EAS 빌드 프로필: `eas.json` (production, autoIncrement)
- [x] 빌드 스크립트: `scripts/build-stores.sh`

## ③ 스토어 메타데이터 (stores/ — 제출 전 값 확정 필요)

- [ ] 스크린샷: iPhone 6.7"·iPad 12.9"·Android 폰/태블릿 각 최소 2장 (현재 와이어프레임 아닌 **실기기 캡처** 필요)
- [ ] 앱 아이콘 1024×1024 (`assets/icon.png` — 실제 출시용 디자인으로 교체)
- [ ] 스토어 설명·개인정보 처리방침 URL (`stores/metadata-ko.md` 초안 있음 — 문구 확정)
- [ ] **개인정보 처리방침 페이지 URL** (웹 호스팅 필요 — 스토어 공통 필수)
- [ ] iOS: 개인정보 라벨(App Privacy) 응답 — 수집 항목: 이메일(계정), 일정 데이터(백업) → "App에서 수집" 체크
- [ ] Android: Data safety 폼 — 수집·저장 항목과 삭제 URL(`DELETE /account` 대응) 명시

## ④ 심사 전 자체 확인 (자동 검증 스크립트로 통과해야 함)

- [ ] `npx tsc --noEmit` — 오류 0
- [ ] `npm run verify:repeat-ops` — 16/16 PASS
- [ ] `npm run verify:server` — 11/11 PASS (가입·백업·복원·**계정삭제** 포함)
- [ ] `npm run verify:all` — 8/8 PASS
- [ ] 실기기에서 Expo Go 실행 → 알림 권한 팝업 수락 → 일정 알림 수신 확인
- [ ] 계정 삭제 플로우 실기기 확인 (설정 탭 → 계정 삭제 → 서버 데이터 제거) — **Apple 5.1.1(v), Play User Data 정책 대응**

## ⑤ 제출 (사용자 실행)

- [ ] `./scripts/build-stores.sh all` → 바이너리 생성 (iOS는 Apple 서명 필요)
- [ ] `eas submit --platform android` / `eas submit --platform ios` (eas.json submit 프로필 사용)
- [ ] Android: 내부 테스트 트랙 → 심사 → 정식 트랙 순차 진행
- [ ] iOS: App Store Connect에서 심사 제출 (계정 삭제·개인정보 라벨 사전 확인)

## 참고 — 스토어 정책 대응 상태

| 요건 | 상태 |
|---|---|
| 계정 삭제 기능 (Apple 5.1.1(v) / Play 계정 삭제) | ✅ 구현 — 설정 탭 `계정 삭제` + 서버 `DELETE /account` (계정+데이터 즉시 삭제, 토큰 무효화) — e2e PASS |
| 계정 삭제 후 데이터 처리 안내 | ✅ 설정 화면 안내 문구 포함 |
| 개인정보 처리방침 URL | ⬜ 사용자가 호스팅해야 함 |
| 알림 권한 거부 시에도 저장 가능 | ✅ 구현 — 알림 예약만 생략, 저장은 정상 |
