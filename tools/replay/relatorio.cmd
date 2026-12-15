@echo off
rem Drag a recording onto this file. The report folder is created next to the video.
chcp 65001 >nul
if "%~1"=="" (
  echo Arraste o video da partida para cima deste arquivo.
  pause
  exit /b 2
)
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON "%~dp0report.mjs" "%~1"
if errorlevel 1 echo Se o erro fala em ".ts", atualize o Node para a versao 22.18 ou mais nova.
pause
