@echo off
title PASTI JAKSEL - Server KIOSK BPS Jakarta Selatan
cd /d "%~dp0"
echo Menjalankan server PASTI JAKSEL di http://localhost:8080/index.html ...
start "" cmd /c "timeout /t 2 /nobreak >nul & start http://localhost:8080/index.html"
python server.py 8080
if errorlevel 1 (
    py server.py 8080
)
pause
