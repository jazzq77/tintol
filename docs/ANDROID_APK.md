# 안드로이드 APK 만들기

폰에 직접 설치하는 서명된 APK를 로컬에서 빌드하는 절차입니다. JDK 17 이상과 Android SDK가 필요합니다.

```bash
npm ci
npx expo prebuild --platform android --no-install
cd android
./gradlew assembleRelease \
  -Pandroid.injected.signing.store.file=/경로/tintol-release.jks \
  -Pandroid.injected.signing.store.password=... \
  -Pandroid.injected.signing.key.alias=tintol \
  -Pandroid.injected.signing.key.password=...
# 결과: android/app/build/outputs/apk/release/app-release.apk
```

- **서명 키는 항상 같은 것을 써야 합니다.** 다른 키로 서명한 APK는 기존 앱 위에 업데이트되지 않아, 앱을 지우고 다시 설치해야 하고 그때 폰의 일정도 지워집니다. 키 파일과 비밀번호는 저장소에 올리지 않습니다.
- 새 버전을 낼 때마다 `app.json`의 `version`과 `android.versionCode`를 올립니다.

## 화면 디자인

- 화면은 디자인 원본 `TinTol.html`(design_handoff_tintol_calendar)의 치수·색·문구를 그대로 따릅니다. 색은 `lib/tokens.ts`, 글꼴(Pretendard, JetBrains Mono)은 `assets/fonts`에 있습니다.
- 음력은 `lib/lunar.ts`의 내장 표(1900~2100년)로 계산하므로 인터넷이나 기기 설정의 영향을 받지 않습니다.

## 구글 일정 가져오기

- 구글 로그인(OAuth) 대신 폰에 동기화된 구글 캘린더를 `READ_CALENDAR` 권한으로 읽습니다(`modules/device-calendar`). 구글 클라우드 등록이나 앱 심사가 필요 없습니다.
- 폰에 없는 오래된 일정은 구글 캘린더에서 내보낸 `.zip`/`.ics` 파일로 가져옵니다(`lib/ics.ts`).
- 변환과 중복 판정은 `lib/google-import.ts`에 있습니다. 검사: `npm run verify:google-import`

## 데이터 저장

- 일정은 폰 안의 앱 전용 SQLite 파일에 저장됩니다(`lib/kv.ts`). 업데이트해도 유지되고, 앱을 삭제하면 함께 지워집니다.
- 설정 → 데이터 보관에서 백업 파일(JSON)을 만들고 가져올 수 있습니다. 가져오기는 기존 일정을 지우지 않고 합칩니다.
- 계정·서버 동기화 화면은 `EXPO_PUBLIC_API_URL`을 넣어 빌드했을 때만 나타납니다.

## 검증

```bash
npm run verify:data        # 데이터 로직
npx expo export --platform web && npx serve dist -s -l 8099
npm run verify:app         # 실제 화면 조작
```
