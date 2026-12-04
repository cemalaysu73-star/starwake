@echo off
REM ============================================================
REM   STARWAKE - one-click launcher (Windows)
REM   Double-click this file to play.
REM ============================================================
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0launch.ps1"
if %errorlevel% neq 0 (
  echo.
  echo Launcher fell back to direct mode - opening the game in your browser.
  start "" "%~dp0index.html"
)
