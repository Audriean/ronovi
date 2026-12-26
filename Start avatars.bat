@echo off
title Rovix avatars on this computer
cd /d "%~dp0"
if not exist "renderer\settings.json" (
  echo Open "Start Rovix.bat" first and leave it running.
  pause
  exit /b 1
)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0renderer\RovixRenderer.ps1" -Site http://localhost:5080
pause
