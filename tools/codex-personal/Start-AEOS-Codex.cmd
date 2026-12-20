@echo off
setlocal
set "PATH=%SystemRoot%\System32;%SystemRoot%\System32\WindowsPowerShell\v1.0;%PATH%;%ProgramFiles%\nodejs"
cd /d "%~dp0"
if not defined AEOS_CODEX if defined ARK_CODEX set "AEOS_CODEX=%ARK_CODEX%"
if not defined AEOS_CODEX for /f "delims=" %%i in ('%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe -NoProfile -Command "$c=Get-Command codex.exe -ErrorAction SilentlyContinue; if ($c) { $c.Source } else { $p=Get-AppxPackage OpenAI.Codex; if ($p) { Join-Path $p.InstallLocation 'app\resources\codex.exe' } }"') do set "AEOS_CODEX=%%i"
if not exist "%AEOS_CODEX%" (
  echo Install Codex or set AEOS_CODEX to the path of codex.exe.
  if /i not "%~1"=="--check" pause
  exit /b 1
)
if "%~1"=="--check" (
  node dashboard.mjs --check
) else (
  node dashboard.mjs
  if errorlevel 1 pause
)
