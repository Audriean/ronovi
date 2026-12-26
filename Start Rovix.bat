@echo off
title Rovix on this computer
cd /d "%~dp0"
if not exist "dev\local.mjs" (
  echo Extract the whole zip first, then open this file from the extracted folder.
  pause
  exit /b 1
)
node -e "const [a,b]=process.versions.node.split('.').map(Number);process.exit(a>22||(a===22&&b>=13)?0:1)" 2>nul
if errorlevel 1 (
  echo Rovix needs Node.js 22.13 or newer. Get it from https://nodejs.org, then open this file again.
  pause
  exit /b 1
)
node --disable-warning=ExperimentalWarning --disable-warning=MODULE_TYPELESS_PACKAGE_JSON dev\local.mjs
pause
