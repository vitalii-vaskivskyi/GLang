@echo off
setlocal

set "SOURCE=%~dp0."
set "COMPILED=%~dp0dist"
set "OUTPUT=%~dp0local-build"

if not exist "%~dp0node_modules\.bin\tsc.cmd" (
  echo Install the extension build dependencies with npm ci --prefix ChromeExtension from the repository root.
  exit /b 1
)
call npm.cmd --prefix "%SOURCE%" run build
if errorlevel 1 exit /b 1

if not exist "%OUTPUT%" mkdir "%OUTPUT%"

robocopy "%SOURCE%" "%OUTPUT%" /E /XD "%OUTPUT%" "%COMPILED%" "%~dp0node_modules" /XF *.ts package.json package-lock.json tsconfig.json glang.zip glang-updated.zip glang-prod.tmp.zip build-local.ps1 build-local.cmd build-prod.cmd
set "ROBOCOPY_RESULT=%ERRORLEVEL%"
if %ROBOCOPY_RESULT% GEQ 8 exit /b %ROBOCOPY_RESULT%

robocopy "%COMPILED%" "%OUTPUT%" account-deletion.js background.js content.js inject.js phrase-selection.js popup.js saved.js transcript.js vocabulary-index.js
set "ROBOCOPY_RESULT=%ERRORLEVEL%"
if %ROBOCOPY_RESULT% GEQ 8 exit /b %ROBOCOPY_RESULT%

copy /Y "%COMPILED%\firebase-config.local.js" "%OUTPUT%\firebase-config.js" >nul
if errorlevel 1 exit /b 1
for %%F in (firestore.rules languages.js) do (
  copy /Y "%~dp0..\%%F" "%OUTPUT%\%%F" >nul
  if errorlevel 1 exit /b 1
)
echo Local GLang extension built at: %OUTPUT%
exit /b 0
