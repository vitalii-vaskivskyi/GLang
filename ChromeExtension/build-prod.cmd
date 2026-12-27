@echo off
setlocal

set "SOURCE=%~dp0src"
set "COMPILED=%~dp0dist"
set "OUTPUT_DIR=%~dp0build\prod"
set "STAGED_ZIP=%COMPILED%\glang.zip"

if not exist "%~dp0node_modules\.bin\tsc.cmd" (
  echo Install the extension build dependencies with npm ci --prefix ChromeExtension from the repository root.
  exit /b 1
)
set "VERSION="
for /f "delims=" %%V in ('node -e "const version = require(process.argv[1]).version; if (!version) process.exit(1); console.log(version)" "%SOURCE%\manifest.json"') do set "VERSION=%%V"
if not defined VERSION (
  echo Could not read the version from manifest.json.
  exit /b 1
)
set "OUTPUT=%OUTPUT_DIR%\glang-chrome-%VERSION%.zip"

call npm.cmd --prefix "%~dp0." run build
if errorlevel 1 exit /b 1

if not exist "%OUTPUT_DIR%\" mkdir "%OUTPUT_DIR%"
if not exist "%OUTPUT_DIR%\" goto :failed

tar -a -c -f "%STAGED_ZIP%" -C "%SOURCE%" icons theme.css content.css manifest.json popup.html saved.html transcript.html -C "%~dp0." FIREBASE.md -C "%COMPILED%" account-deletion.js background.js content.js firebase-config.js inject.js phrase-selection.js popup.js saved.js transcript-panel.js transcript.js vocabulary-index.js -C "%~dp0.." firestore.rules languages.js
if errorlevel 1 goto :failed

move /Y "%STAGED_ZIP%" "%OUTPUT%" >nul
if errorlevel 1 goto :failed

echo Production package created: %OUTPUT%
exit /b 0

:failed
echo Production package build failed.
exit /b 1
