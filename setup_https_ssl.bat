@echo off
setlocal
curl.exe --fail --silent --show-error --head --max-time 15 "https://solisflyff.github.io/frontier-mmo-prototype/"
exit /b %ERRORLEVEL%
