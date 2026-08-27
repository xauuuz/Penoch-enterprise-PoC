@echo off
setlocal
title ORSYN / PENOCH Visual Lab — launcher
cd /d "%~dp0"

where npm >nul 2>nul
if errorlevel 1 (
  echo.
  echo npm was not found on PATH. Install Node.js from https://nodejs.org and try again.
  echo.
  pause
  exit /b 1
)

echo Starting ORSYN / PENOCH Visual Lab...
echo A separate window will open with the server log. Close that window to stop the lab.
echo.

start "ORSYN / PENOCH Visual Lab — server" cmd /k npm run lab

timeout /t 4 /nobreak >nul
start "" http://127.0.0.1:4173/

exit /b 0
