@echo off
chcp 65001 >nul
setlocal

REM ============================================
REM  TinTol all-in-one: 방화벽 규칙 + 웹 서버 시작
REM  1) TCP 8082 인바운드 규칙 추가 (private)
REM  2) spa-server.py 로 dist/ 서빙 시작
REM ============================================

net session >nul 2>&1
if %errorlevel% equ 0 goto :admin

echo [INFO] Administrator rights required. Requesting elevation...
powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs" >nul 2>&1

if %errorlevel% neq 0 goto :elevate-failed

echo [INFO] 관리자 권한으로 새 창이 열렸습니다. 이 창은 닫아도 됩니다.
pause
exit /b

:elevate-failed
echo.
echo [실패] 관리자 권한 승격에 실패했습니다. 설정이 완료되지 않았습니다.
echo   원인: UAC 확인 창에서 '아니오'를 선택했거나 창을 닫았거나,
echo         이 계정에 관리자 권한이 없거나 UAC가 비활성화된 경우입니다.
echo.
echo 조치: 관리자 계정으로 로그인한 뒤 이 파일을 다시 실행하세요.
echo.
pause
exit /b 1

:admin
echo === 1/3 방화벽 규칙 (TCP 8082 인바운드) ===
netsh advfirewall firewall delete rule name="TinTol Web 8082" >nul 2>&1
netsh advfirewall firewall add rule name="TinTol Web 8082" dir=in action=allow protocol=TCP localport=8082 profile=private
if %errorlevel% equ 0 (
    echo [성공] 방화벽 규칙 "TinTol Web 8082" 추가 완료
) else (
    echo [실패] 방화벽 규칙 추가 실패 (오류 코드 %errorlevel%) — 백신 방화벽/그룹정책 확인
)

echo.
echo === 2/3 Python 및 파일 확인 ===
where python >nul 2>&1
if %errorlevel% neq 0 (
    echo [실패] Python이 설치되어 있지 않습니다. "winget install Python.Python.3.12" 후 다시 실행하세요.
    pause
    exit /b 1
)
if not exist "%~dp0spa-server.py" (
    echo [실패] spa-server.py가 이 배치 파일과 같은 폴더에 없습니다.
    pause
    exit /b 1
)
if not exist "%~dp0dist\index.html" (
    echo [INFO] dist가 없어 웹 빌드를 먼저 실행합니다... (몇 분 걸릴 수 있음)
    pushd "%~dp0"
    call npx expo export --platform web
    popd
)
if not exist "%~dp0dist\index.html" (
    echo [실패] 웹 빌드에 실패했습니다. dist\index.html이 없습니다.
    pause
    exit /b 1
)
echo [성공] Python·spa-server.py·dist 확인 완료

echo.
echo === 3/3 웹 서버 시작 ===
echo.
echo [PC에서 접속]  http://127.0.0.1:8082
echo [폰에서 접속]  아래 IPv4 주소를 확인해 http://<그 주소>:8082
ipconfig | findstr /i "IPv4"
echo.
echo [안내] 서버 종료는 Ctrl+C 또는 이 창을 닫으세요.
echo.
cd /d "%~dp0"
python spa-server.py
pause
