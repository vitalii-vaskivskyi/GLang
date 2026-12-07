@echo off
setlocal

set "SOURCE=%~dp0."
set "OUTPUT=%~dp0glang.zip"
set "TEMP=%~dp0glang-prod.tmp.zip"

if exist "%TEMP%" del /q "%TEMP%"

tar -a -c -f "%TEMP%" -C "%SOURCE%" ^
  icons ^
  background.js ^
  content.css ^
  content.js ^
  firebase-config.js ^
  FIREBASE.md ^
  firestore.rules ^
  inject.js ^
  manifest.json ^
  popup.html ^
  popup.js ^
  saved.html ^
  saved.js
if errorlevel 1 goto :failed

move /Y "%TEMP%" "%OUTPUT%" >nul
if errorlevel 1 goto :failed

echo Production package created: %OUTPUT%
exit /b 0

:failed
echo Production package build failed.
if exist "%TEMP%" del /q "%TEMP%"
exit /b 1
