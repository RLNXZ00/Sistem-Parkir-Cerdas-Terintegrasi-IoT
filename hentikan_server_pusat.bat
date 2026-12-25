@echo off
REM ============================================================================
REM PENGHENTI 1-KLIK SERVER PUSAT SPCT AIOT (WINDOWS)
REM ============================================================================
REM Menghentikan seluruh layanan yang berjalan pada Laptop Server Pusat:
REM   - Backend Spring Boot (Port 8081)
REM   - Dashboard Web       (Port 5173)
REM   - Aplikasi Kiosk      (Port 5174)
REM   - Broker Mosquitto    (Port 1883)
REM ============================================================================

setlocal
title SPCT AIoT - Hentikan Server Pusat
chcp 65001 >nul

echo ============================================================================
echo   MENGHENTIKAN SELURUH LAYANAN SERVER PUSAT SPCT AIOT...
echo ============================================================================
echo.

REM Hentikan proses yang mendengarkan pada port 8081, 5173, dan 5174
powershell -NoProfile -Command "foreach ($p in @(8081, 5173, 5174)) { $c = Get-NetTCPConnection -LocalPort $p -State Listen -ErrorAction SilentlyContinue; if ($c) { $c.OwningProcess | Sort-Object -Unique | ForEach-Object { Stop-Process -Id $_ -Force -ErrorAction SilentlyContinue } } }" >nul 2>&1

REM Hentikan broker Mosquitto (baik instansi terminal maupun service Windows)
net stop mosquitto >nul 2>&1
taskkill /F /IM mosquitto.exe >nul 2>&1

REM Tutup otomatis seluruh jendela/tab terminal layanan SPCT lama agar tidak menumpuk di Windows Terminal
taskkill /F /FI "WINDOWTITLE eq SPCT - *" >nul 2>&1

timeout /t 1 /nobreak >nul

REM Verifikasi status akhir seluruh port
powershell -NoProfile -Command "foreach ($p in @(1883, 8081, 5173, 5174)) { $l = Get-NetTCPConnection -LocalPort $p -State Listen -ErrorAction SilentlyContinue; Write-Output ('  Port {0} : {1}' -f $p, ($(if ($l) { 'MASIH AKTIF (coba Run as Administrator)' } else { 'MATI' }))) }"

echo.
echo Selesai. Anda dapat menutup jendela ini.
pause
endlocal
