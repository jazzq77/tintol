@echo off
chcp 65001 >nul
setlocal

REM ============================================
REM  Remove the "TinTol Web 8082" inbound rule
REM ============================================

net session >nul 2>&1
if %errorlevel% neq 0 (
    echo [INFO] Administrator rights required. Requesting elevation...
    powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
    exit /b
)

netsh advfirewall firewall delete rule name="TinTol Web 8082"

if %errorlevel% equ 0 (
    echo.
    echo [SUCCESS] Rule "TinTol Web 8082" removed.
) else (
    echo.
    echo [FAILED] Could not remove the rule. Error code: %errorlevel%
)

echo.
pause
