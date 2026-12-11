@echo off
setlocal
cd /d "%~dp0"
set "CADDY=C:\Caddy\caddy.exe"
set "CADDY_CONFIG=%~dp0server\Caddyfile.frontier"
if not exist "%CADDY%" (
  echo Missing Caddy executable at %CADDY%.
  goto failed
)
"%CADDY%" validate --adapter caddyfile --config "%CADDY_CONFIG%"
if errorlevel 1 goto failed
curl.exe -fsS --max-time 3 http://127.0.0.1:8090/health | findstr /c:"FrontierMMO" >nul
if not errorlevel 1 goto proxy
curl.exe -fsS --max-time 3 http://127.0.0.1:8090/health >nul 2>nul
if not errorlevel 1 (
  echo An older game server is running on port 8090. Stop it and retry.
  goto failed
)
start "Frontier game server" /min cmd.exe /c call "%~dp0start_game_server.bat"
for /l %%I in (1,1,35) do (
  curl.exe -fsS --max-time 2 http://127.0.0.1:8090/health 2>nul | findstr /c:"FrontierMMO" >nul
  if not errorlevel 1 goto proxy
  timeout /t 2 /nobreak >nul
)
echo Frontier did not respond on 127.0.0.1:8090.
goto failed
:proxy
tasklist /fi "imagename eq caddy.exe" /nh | findstr /i /b "caddy.exe" >nul
if errorlevel 1 (
  start "Frontier HTTPS" /min "%CADDY%" run --adapter caddyfile --config "%CADDY_CONFIG%"
) else (
  "%CADDY%" reload --adapter caddyfile --config "%CADDY_CONFIG%"
  if errorlevel 1 goto failed
)
for /l %%I in (1,1,18) do (
  curl.exe -fsS --max-time 3 --resolve m-game.duckdns.org:443:127.0.0.1 https://m-game.duckdns.org/health >nul 2>nul
  if not errorlevel 1 goto ready
  timeout /t 2 /nobreak >nul
)
echo Caddy TLS did not pass verification. See the Frontier HTTPS window.
goto failed
:ready
echo https://m-game.duckdns.org/
exit /b 0
:failed
pause
exit /b 1
