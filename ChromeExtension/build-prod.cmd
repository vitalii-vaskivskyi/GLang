@echo off
setlocal

set "SOURCE=%~dp0."
set "COMPILED=%~dp0dist"
set "OUTPUT=%~dp0glang.zip"
set "STAGED_ZIP=%COMPILED%\glang.zip"

if not exist "%~dp0node_modules\.bin\tsc.cmd" (
  echo Install the extension build dependencies with npm ci --prefix ChromeExtension from the repository root.
  exit /b 1
)
call npm.cmd --prefix "%SOURCE%" run build
if errorlevel 1 exit /b 1

tar -a -c -f "%STAGED_ZIP%" -C "%SOURCE%" icons theme.css content.css FIREBASE.md manifest.json popup.html saved.html transcript.html -C "%COMPILED%" account-deletion.js background.js content.js firebase-config.js inject.js phrase-selection.js popup.js saved.js transcript.js vocabulary-index.js -C "%~dp0.." firestore.rules languages.js
if errorlevel 1 goto :failed

move /Y "%STAGED_ZIP%" "%OUTPUT%" >nul
if errorlevel 1 goto :failed

echo Production package created: %OUTPUT%
exit /b 0

:failed
echo Production package build failed.
exit /b 1
