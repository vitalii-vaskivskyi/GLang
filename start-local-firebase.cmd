@echo off
if /i not "%~1"=="--keep-open" (
  start "GLang Firebase Emulators" "%ComSpec%" /k call "%~f0" --keep-open
  exit /b
)
setlocal
set "RESULT=0"

where firebase >nul 2>nul
if errorlevel 1 (
  echo Firebase CLI not found. Install Node.js 18+ and run: npm install -g firebase-tools
  set "RESULT=1"
  goto :finish
)
where java >nul 2>nul
if errorlevel 1 (
  echo Java not found. Install a JDK; Java 21 is recommended for the Firestore emulator.
  set "RESULT=1"
  goto :finish
)

set "DATA=%~dp0.firebase-emulator-data"
if not exist "%DATA%" mkdir "%DATA%"
if exist "%DATA%\firebase-export-metadata.json" (
  firebase emulators:start --project demo-glang-local --only auth,firestore --import="%DATA%" --export-on-exit="%DATA%"
) else (
  firebase emulators:start --project demo-glang-local --only auth,firestore --export-on-exit="%DATA%"
)
set "RESULT=%ERRORLEVEL%"

:finish
echo.
echo Firebase launcher finished with exit code %RESULT%. This window will stay open.
pause
exit /b %RESULT%
