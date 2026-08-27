@echo off
REM VoidStar - Room Rotation
REM Double-click this file to run the board on Windows.
REM
REM The real logic lives in scripts\start.ps1 - PowerShell can keep the machine
REM awake for the duration of the event, which plain batch cannot.

cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "scripts\start.ps1"

REM If PowerShell itself could not run, the window would close instantly and
REM leave no clue why, so hold it open on failure.
if errorlevel 1 (
  echo.
  echo The board could not start. See the message above.
  pause
)
