@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is required to launch this local web app.
  echo Install Node.js, then run this launcher again.
  pause
  exit /b 1
)
start /b node server.mjs
for /l %%i in (1,1,20) do (
  powershell -NoProfile -Command "try { (Invoke-WebRequest -UseBasicParsing 'http://127.0.0.1:4173/' -TimeoutSec 1).StatusCode } catch { }" 2>nul | findstr "200" >nul && goto ready
  timeout /t 1 /nobreak >nul
)
echo The Vibora server did not start. Check whether port 4173 is already in use.
pause
exit /b 1
:ready
start "" "http://127.0.0.1:4173/"
echo Vibora is open at http://127.0.0.1:4173/
echo Keep this window open while using the app. Press Ctrl+C to stop the server.
pause >nul
