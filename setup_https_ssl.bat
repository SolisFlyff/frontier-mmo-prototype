@echo off
setlocal
set "HOST=m-game.kro.kr"
curl.exe --fail --silent --show-error --head --max-time 15 https://%HOST%/ >nul
if errorlevel 1 goto pages
where gh >nul 2>nul
if errorlevel 1 goto pages
gh api --method PUT repos/SolisFlyff/frontier-mmo-prototype/pages -F https_enforced=true
if errorlevel 1 goto pages
curl.exe --fail --silent --show-error --head --max-time 15 http://%HOST%/ | findstr /i /b /c:"location: https://%HOST%/"
if errorlevel 1 goto pages
exit /b 0
:pages
start "" "https://github.com/SolisFlyff/frontier-mmo-prototype/settings/pages"
echo Check the certificate and Enforce HTTPS setting in GitHub Pages.
exit /b 1
