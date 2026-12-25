@echo off
setlocal EnableDelayedExpansion

REM =========================================================================
REM TERMINAL CLI SWITCH MODE SIMULASI - SPCT AIOT (FULL_APP <-> IOT_DIORAMA)
REM =========================================================================
REM Mendukung 2 cara pemakaian:
REM   1) Interaktif (klik ganda / tanpa argumen): switch_mode.bat
REM   2) Cepat via argumen terminal:
REM        switch_mode.bat mqtt     -> Jalankan Mosquitto (D:\mosquitto_lokal.conf)
REM        switch_mode.bat full     -> Pindah ke Mode Aplikasi Penuh (FULL_APP)
REM        switch_mode.bat iot      -> Pindah ke Mode Diorama IoT 4 Slot (IOT_DIORAMA)
REM        switch_mode.bat status   -> Tampilkan status mode, MQTT, dan 4 sensor
REM        switch_mode.bat reset    -> Reset bersih 4 slot fisik & filler diorama
REM =========================================================================

set "BACKEND_URL=http://localhost:8081"
set "MOSQUITTO_EXE=C:\Program Files\mosquitto\mosquitto.exe"
set "MOSQUITTO_CONF=D:\mosquitto_lokal.conf"

REM Cek apakah pengguna memanggil skrip dengan argumen langsung
if /I "%~1"=="mqtt"   goto :CLI_MQTT
if /I "%~1"=="full"   goto :CLI_FULL
if /I "%~1"=="iot"    goto :CLI_IOT
if /I "%~1"=="status" goto :CLI_STATUS
if /I "%~1"=="reset"  goto :CLI_RESET

:MENU
cls
echo =========================================================================
echo   SPCT AIoT - KONTROL SWITCH MODE SIMULASI ^& DIORAMA HARDWARE (ESP32)
echo   Backend Target: %BACKEND_URL%
echo   Mosquitto Conf: %MOSQUITTO_CONF%
echo =========================================================================
echo.
echo   [1] Aktifkan Mode Aplikasi Penuh   (FULL_APP - Tanpa Hardware)
echo   [2] Aktifkan Mode Diorama IoT      (IOT_DIORAMA - 4 Slot Fisik ESP32)
echo   [3] Cek Status Mode, Koneksi MQTT ^& Telemetri 4 Sensor HC-SR04
echo   [4] Reset Bersih Diorama           (Kosongkan Slot, Filler ^& LED OFF)
echo   [5] Uji Buka / Tutup Servo Gerbang (1..4)
echo   [6] Uji Warna LED MKH Slot         (1..4: OFF/KUNING/HIJAU/MERAH_KEDIP)
echo   [7] Atur Threshold Jarak HC-SR04   (cm)
echo   [8] Ubah Alamat Backend URL        (Saat ini: %BACKEND_URL%)
echo   [9] Jalankan Broker MQTT Lokal     (Mosquitto - D:\mosquitto_lokal.conf)
echo   [0] Keluar
echo.
set /p "PILIH=Pilih menu [0-9]: "

if "%PILIH%"=="1" goto :MODE_FULL
if "%PILIH%"=="2" goto :MODE_IOT
if "%PILIH%"=="3" goto :CEK_STATUS
if "%PILIH%"=="4" goto :RESET_DIORAMA
if "%PILIH%"=="5" goto :TEST_SERVO
if "%PILIH%"=="6" goto :TEST_LED
if "%PILIH%"=="7" goto :SET_THRESHOLD
if "%PILIH%"=="8" goto :SET_URL
if "%PILIH%"=="9" goto :START_MQTT
if "%PILIH%"=="0" goto :SELESAI
echo.
echo [!] Pilihan tidak dikenali. Tekan tombol apa saja untuk mengulang...
pause >nul
goto :MENU

REM -------------------------------------------------------------------------
REM EKSEKUSI CEPAT VIA ARGUMEN CLI
REM -------------------------------------------------------------------------
:CLI_MQTT
call :RUN_MOSQUITTO
exit /b %ERRORLEVEL%

:CLI_FULL
set "REQ_METHOD=POST"
set "REQ_PATH=/api/iot/mode"
set REQ_BODY={"mode":"FULL_APP"}
call :CALL_API
exit /b %ERRORLEVEL%

:CLI_IOT
set "REQ_METHOD=POST"
set "REQ_PATH=/api/iot/mode"
set REQ_BODY={"mode":"IOT_DIORAMA"}
call :CALL_API
exit /b %ERRORLEVEL%

:CLI_STATUS
set "REQ_METHOD=GET"
set "REQ_PATH=/api/iot/status"
set "REQ_BODY="
call :CALL_API
exit /b %ERRORLEVEL%

:CLI_RESET
set "REQ_METHOD=POST"
set "REQ_PATH=/api/iot/reset-diorama"
set REQ_BODY={}
call :CALL_API
exit /b %ERRORLEVEL%

REM -------------------------------------------------------------------------
REM AKSI MENU INTERAKTIF
REM -------------------------------------------------------------------------
:MODE_FULL
echo.
echo [*] Mengalihkan sistem ke Mode Aplikasi Penuh (FULL_APP)...
set "REQ_METHOD=POST"
set "REQ_PATH=/api/iot/mode"
set REQ_BODY={"mode":"FULL_APP"}
call :CALL_API
echo.
pause
goto :MENU

:MODE_IOT
echo.
echo [*] Mengalihkan sistem ke Mode Diorama IoT 4 Slot (IOT_DIORAMA)...
set "REQ_METHOD=POST"
set "REQ_PATH=/api/iot/mode"
set REQ_BODY={"mode":"IOT_DIORAMA"}
call :CALL_API
echo.
pause
goto :MENU

:CEK_STATUS
echo.
echo [*] Mengambil status mode, koneksi MQTT, dan telemetri sensor HC-SR04...
set "REQ_METHOD=GET"
set "REQ_PATH=/api/iot/status"
set "REQ_BODY="
call :CALL_API
echo.
pause
goto :MENU

:RESET_DIORAMA
echo.
echo [*] Mereset 4 slot diorama, membersihkan slot filler, dan mematikan LED...
set "REQ_METHOD=POST"
set "REQ_PATH=/api/iot/reset-diorama"
set REQ_BODY={}
call :CALL_API
echo.
pause
goto :MENU

:TEST_SERVO
echo.
echo   Gate 1 = Masuk Mobil   ^| Gate 2 = Masuk Motor
echo   Gate 3 = Keluar Mobil  ^| Gate 4 = Keluar Motor
set /p "S_ID=Nomor Servo [1-4]: "
set /p "S_ACT=Aksi [BUKA / TUTUP]: "
set "S_MS=5000"
if /I "%S_ACT%"=="TUTUP" set "S_MS=0"
echo [*] Mengirim perintah servo %S_ID% (%S_ACT%)...
set "REQ_METHOD=POST"
set "REQ_PATH=/api/iot/test/servo"
set REQ_BODY={"servo":%S_ID%,"action":"%S_ACT%","autoCloseMs":%S_MS%}
call :CALL_API
echo.
pause
goto :MENU

:TEST_LED
echo.
echo   Slot 1 = B1-01 (Mobil 1) ^| Slot 2 = B1-02 (Mobil 2)
echo   Slot 3 = M1-01 (Motor 1) ^| Slot 4 = M1-02 (Motor 2)
echo   Warna  = OFF / KUNING / HIJAU / MERAH_KEDIP
set /p "L_ID=Nomor Slot [1-4]: "
set /p "L_COL=Warna LED: "
echo [*] Mengirim perintah LED slot %L_ID% (%L_COL%)...
set "REQ_METHOD=POST"
set "REQ_PATH=/api/iot/test/led"
set REQ_BODY={"slot":%L_ID%,"led":"%L_COL%"}
call :CALL_API
echo.
pause
goto :MENU

:SET_THRESHOLD
echo.
set /p "T_CM=Masukkan jarak ambang halangan HC-SR04 dalam cm (misal 12): "
echo [*] Memperbarui threshold ke %T_CM% cm (tetap di mode IOT_DIORAMA)...
set "REQ_METHOD=POST"
set "REQ_PATH=/api/iot/mode"
set REQ_BODY={"mode":"IOT_DIORAMA","ultrasonicThresholdCm":%T_CM%}
call :CALL_API
echo.
pause
goto :MENU

:SET_URL
echo.
set /p "NEW_URL=Masukkan URL Backend baru (contoh http://192.168.100.17:8081): "
if not "%NEW_URL%"=="" set "BACKEND_URL=%NEW_URL%"
goto :MENU

:START_MQTT
echo.
call :RUN_MOSQUITTO
echo.
pause
goto :MENU

REM -------------------------------------------------------------------------
REM FUNGSI MENJALANKAN BROKER MOSQUITTO LOKAL DI JENDELA TERMINAL BARU
REM -------------------------------------------------------------------------
:RUN_MOSQUITTO
if not exist "%MOSQUITTO_EXE%" (
  echo [GAGAL] File tidak ditemukan: %MOSQUITTO_EXE%
  exit /b 1
)
if not exist "%MOSQUITTO_CONF%" (
  echo [GAGAL] Konfigurasi tidak ditemukan: %MOSQUITTO_CONF%
  exit /b 1
)
echo [*] Membuka Eclipse Mosquitto Broker di jendela baru...
echo     Perintah: "%MOSQUITTO_EXE%" -c "%MOSQUITTO_CONF%" -v
start "SPCT AIoT - Mosquitto MQTT Broker" cmd /k ""%MOSQUITTO_EXE%" -c "%MOSQUITTO_CONF%" -v"
echo [OK] Jendela Mosquitto telah diluncurkan (Port 1883 TCP ^& 9001 WebSockets).
exit /b 0

REM -------------------------------------------------------------------------
REM FUNGSI PEMANGGIL REST API MENGGUNAKAN POWERSHELL INVOKE-RESTMETHOD
REM -------------------------------------------------------------------------
:CALL_API
set "REQ_URL=%BACKEND_URL%%REQ_PATH%"
powershell -NoProfile -ExecutionPolicy Bypass -Command "try { if ($env:REQ_METHOD -eq 'GET') { $res = Invoke-RestMethod -Uri $env:REQ_URL -Method Get -TimeoutSec 30 } else { $res = Invoke-RestMethod -Uri $env:REQ_URL -Method Post -ContentType 'application/json' -Body $env:REQ_BODY -TimeoutSec 30 }; Write-Host '[OK] Respons Server:' -ForegroundColor Green; $res | ConvertTo-Json -Depth 6 } catch { Write-Host ('[GAGAL] Tidak dapat memanggil ' + $env:REQ_URL) -ForegroundColor Red; Write-Host $_.Exception.Message -ForegroundColor Yellow; Write-Host 'Pastikan Backend Spring Boot (port 8081) dan modul Peran 2 (/api/iot/*) sudah aktif.' -ForegroundColor DarkGray; exit 1 }"
exit /b %ERRORLEVEL%

:SELESAI
echo.
echo Keluar dari SPCT AIoT CLI Switch.
endlocal
exit /b 0
