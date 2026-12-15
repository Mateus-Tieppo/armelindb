@echo off
rem Drag a recording onto this file. The timeline is saved next to the video.
chcp 65001 >nul
if "%~1"=="" (
  echo Arraste o video da partida para cima deste arquivo.
  pause
  exit /b 2
)
node "%~dp0read-replay.mjs" "%~1" --json "%~dpn1.timeline.json"
pause
