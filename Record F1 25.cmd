@echo off
setlocal
cd /d "%~dp0"
set "runtime="
for /f "delims=" %%N in ('where node.exe 2^>nul') do if not defined runtime set "runtime=%%N"
if not defined runtime if exist "%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe" set "runtime=%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe"
if not defined runtime for /f "delims=" %%N in ('powershell.exe -NoProfile -Command "Get-AppxPackage OpenAI.CodexPrimaryRuntime | ForEach-Object { Join-Path $_.InstallLocation 'dependencies\node\bin\node.exe' }"') do if exist "%%N" set "runtime=%%N"
if not defined runtime (
 echo Node.js was not found. Open this project in Codex and run node record-f125.mjs
) else (
 "%runtime%" record-f125.mjs
)
pause
