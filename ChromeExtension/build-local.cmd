@echo off
setlocal

set "SOURCE=%~dp0."
set "OUTPUT=%~dp0local-build"
if not exist "%OUTPUT%" mkdir "%OUTPUT%"

robocopy "%SOURCE%" "%OUTPUT%" /E /XD "%OUTPUT%" /XF glang.zip glang-updated.zip firebase-config.local.js build-local.ps1 build-local.cmd
set "ROBOCOPY_RESULT=%ERRORLEVEL%"
if %ROBOCOPY_RESULT% GEQ 8 exit /b %ROBOCOPY_RESULT%

copy /Y "%~dp0firebase-config.local.js" "%OUTPUT%\firebase-config.js" >nul
if errorlevel 1 exit /b 1
for %%F in (firestore.rules languages.js) do (
  copy /Y "%~dp0..\%%F" "%OUTPUT%\%%F" >nul
  if errorlevel 1 exit /b 1
)
echo Local GLang extension built at: %OUTPUT%
