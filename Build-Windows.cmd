@echo off
setlocal
cd /d "%~dp0"
where.exe node.exe >nul 2>nul
if errorlevel 1 (
  echo Node.js 26.x x64 is needed to build. See https://nodejs.org/
  pause
  exit /b 1
)
node.exe scripts\build.cjs
if errorlevel 1 (
  echo Build failed. Please check your Node.js version.
  pause
  exit /b 1
)
echo Ready. Start dist\Wavecue.exe
pause
