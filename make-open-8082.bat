@echo off
chcp 65001 >nul
setlocal

REM ============================================
REM  Open TCP port 8082 for the TinTol web app
REM  (inbound rule for phone access on home Wi-Fi)
REM ============================================

REM --- Check for admin rights; relaunch elevated if needed ---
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
echo [실패] 관리자 권한 승격에 실패했습니다. 방화벽 규칙은 추가되지 않았습니다.
echo   원인: UAC 확인 창에서 '아니오'를 선택했거나 창을 닫았거나,
echo         이 계정에 관리자 권한이 없거나 UAC가 비활성화된 경우입니다.
echo.
echo 조치: 관리자 계정으로 로그인한 뒤 이 파일을 다시 실행하세요.
echo.
pause
exit /b 1

:admin
REM --- Delete any existing rule with the same name (idempotent) ---
netsh advfirewall firewall delete rule name="TinTol Web 8082" >nul 2>&1

REM --- Add the inbound rule: TCP 8082, private profile only ---
netsh advfirewall firewall add rule name="TinTol Web 8082" dir=in action=allow protocol=TCP localport=8082 profile=private

if %errorlevel% equ 0 (
    echo.
    echo [SUCCESS] Inbound rule "TinTol Web 8082" added: TCP 8082, profile=private.
    echo.
    echo NOTE: Phones on your home Wi-Fi can reach this PC only when the
    echo       network is set to PRIVATE. If your Wi-Fi is currently "Public",
    echo       either switch it to Private in Settings, or re-run this script
    echo       after changing "profile=private" to "profile=any".
    echo.
    echo Verify with:
    echo   netsh advfirewall firewall show rule name="TinTol Web 8082"
) else (
    echo.
    echo [FAILED] Could not add the rule. Error code: %errorlevel%
    echo Possible causes: antivirus blocking netsh, or group policy restriction.
)

echo.
pause
