@echo off
REM ============================================================================
REM LAUNCHER 1-KLIK SERVER PUSAT SPCT AIOT (WINDOWS)
REM ============================================================================
REM Jalankan berkas ini (disarankan: Klik Kanan -> Run as Administrator) pada
REM Laptop Server Pusat untuk menyalakan seluruh layanan secara otomatis:
REM   1. Broker MQTT Mosquitto (0.0.0.0:1883 via D:\mosquitto_lokal.conf)
REM   2. Backend Spring Boot   (Port 8081)
REM   3. Dashboard Web Petugas & Manajer (Port 5173 HTTPS LAN)
REM   4. Aplikasi Kiosk Masuk & Keluar   (Port 5174 HTTP LAN)
REM ============================================================================

setlocal EnableDelayedExpansion
title SPCT AIoT - Launcher Server Pusat
chcp 65001 >nul

REM Ambil direktori root proyek tempat berkas .bat ini berada
set "ROOT_DIR=%~dp0"
if "%ROOT_DIR:~-1%"=="\" set "ROOT_DIR=%ROOT_DIR:~0,-1%"

echo ============================================================================
echo   SISTEM PARKIR CERDAS TERINTEGRASI AIOT (SPCT AIoT) - SERVER PUSAT
echo ============================================================================
echo.

REM 1. Deteksi alamat IPv4 Wi-Fi aktif laptop server secara otomatis
set "SERVER_IP=localhost"
for /f "usebackq delims=" %%I in (`powershell -NoProfile -Command "$ip = (Get-NetIPAddress -AddressFamily IPv4 -InterfaceAlias 'Wi-Fi' -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty IPAddress); if (-not $ip) { $ip = (Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' } | Select-Object -First 1 -ExpandProperty IPAddress) }; if ($ip) { Write-Output $ip }"`) do (
    set "SERVER_IP=%%I"
)
echo [INFO] IP Wi-Fi Laptop Server Pusat : !SERVER_IP!
echo [INFO] Folder Proyek                : %ROOT_DIR%
echo.

REM 2. Tutup jendela/tab terminal layanan SPCT lama serta proses pada port 8081, 5173, dan 5174 agar tab tidak menumpuk
echo [1/4] Menutup tab terminal lama dan membersihkan port 8081, 5173, dan 5174...
taskkill /F /FI "WINDOWTITLE eq SPCT - *" >nul 2>&1
powershell -NoProfile -Command "foreach ($p in @(8081, 5173, 5174)) { $c = Get-NetTCPConnection -LocalPort $p -State Listen -ErrorAction SilentlyContinue; if ($c) { $c.OwningProcess | Sort-Object -Unique | ForEach-Object { Stop-Process -Id $_ -Force -ErrorAction SilentlyContinue } } }" >nul 2>&1

REM 3. Hentikan service Mosquitto bawaan (127.0.0.1) lalu jalankan Mosquitto lokal (0.0.0.0:1883)
echo [2/4] Menyiapkan Broker MQTT Mosquitto (0.0.0.0:1883)...
net stop mosquitto >nul 2>&1
taskkill /F /IM mosquitto.exe >nul 2>&1
timeout /t 1 /nobreak >nul

set "MOSQ_EXE=C:\Program Files\mosquitto\mosquitto.exe"
set "MOSQ_CONF=D:\mosquitto_lokal.conf"
if exist "%MOSQ_EXE%" (
    if exist "%MOSQ_CONF%" (
        start "SPCT - Broker MQTT Mosquitto (1883)" /D "C:\Program Files\mosquitto" cmd /c "title SPCT - Broker MQTT Mosquitto (1883) & mosquitto.exe -c %MOSQ_CONF% -v"
        echo       [OK] Mosquitto dijalankan di 0.0.0.0:1883 ^(konfigurasi: %MOSQ_CONF%^).
    ) else (
        echo       [PERINGATAN] Berkas %MOSQ_CONF% tidak ditemukan. Mosquitto dilewati.
    )
) else (
    echo       [PERINGATAN] %MOSQ_EXE% tidak ditemukan. Mosquitto dilewati.
)

REM 4. Jalankan Backend Spring Boot (Port 8081) dengan cmd /c agar tab otomatis tertutup saat server dihentikan
echo [3/4] Menyalakan Backend Spring Boot ^(Port 8081^)...
start "SPCT - Backend Spring Boot (8081)" /D "%ROOT_DIR%\backend-spring" cmd /c "title SPCT - Backend Spring Boot (8081) & mvnw.cmd spring-boot:run"

REM 5. Jalankan Dashboard Web (5173) dan Aplikasi Kiosk (5174) dengan cmd /c agar tab otomatis tertutup saat dihentikan
echo [4/4] Menyalakan Dashboard Web ^(5173^) dan Aplikasi Kiosk ^(5174^)...
start "SPCT - Dashboard Web Petugas & Manajer (5173)" /D "%ROOT_DIR%\frontend-web" cmd /c "title SPCT - Dashboard Web Petugas & Manajer (5173) & npm run dev"
start "SPCT - Aplikasi Kiosk (5174)" /D "%ROOT_DIR%\frontend-kiosk" cmd /c "title SPCT - Aplikasi Kiosk (5174) & npm run dev"

echo.
echo ============================================================================
echo   SELURUH LAYANAN SERVER PUSAT SEDANG DINYALAKAN!
echo ============================================================================
echo   Dashboard Web (Petugas / Manajer) : https://!SERVER_IP!:5173/
echo   Aplikasi Kiosk Masuk (Laptop GPU) : http://!SERVER_IP!:5174/
echo   Aplikasi Kiosk Keluar (Laptop GPU): http://!SERVER_IP!:5174/exit
echo   Backend REST API                  : http://!SERVER_IP!:8081/
echo   Broker MQTT (ESP32 Diorama)       : !SERVER_IP!:1883
echo ============================================================================
echo.
echo   Catatan Demo Diorama IoT:
echo   - Tunggu jendela Spring Boot selesai menampilkan "BERHASIL DIJALANKAN DI PORT 8081".
echo   - Untuk masuk ke mode hardware diorama, jalankan:
echo       iot-hardware-integrated\switch_mode.bat iot
echo   - Untuk menghentikan semua layanan sekaligus, klik ganda:
echo       hentikan_server_pusat.bat
echo.
pause
endlocal
