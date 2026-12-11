@echo off
setlocal
cd /d "%~dp0server"
if exist "%LOCALAPPDATA%\Frontier\runtime\node.exe" set "PATH=%LOCALAPPDATA%\Frontier\runtime;%PATH%"
where node >nul 2>nul
if errorlevel 1 (
  echo Install Node.js 22 or newer and reopen this launcher.
  goto error
)
set "CONFIG=%LOCALAPPDATA%\Frontier\frontier-server.env"
if not exist "%CONFIG%" (
  echo Create "%CONFIG%" using server\frontier-server.env.example.
  goto error
)
where npm.cmd >nul 2>nul
if errorlevel 1 goto error
call npm.cmd ci --omit=dev --ignore-scripts --no-audit --no-fund
if errorlevel 1 goto error
node --env-file="%CONFIG%" frontier-server.cjs
if errorlevel 1 goto error
exit /b 0
:error
pause
exit /b 1
