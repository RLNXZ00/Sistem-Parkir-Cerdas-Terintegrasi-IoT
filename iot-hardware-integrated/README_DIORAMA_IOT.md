# Panduan Perangkat Keras Diorama IoT 4 Slot (ESP32 + MQTT + CLI Switch)

Direktori `iot-hardware-integrated/` memuat firmware final ESP32 ([spct_diorama_esp32.ino](file:///d:/Perangkat%20Lunak/Sistem-Parkir-Cerdas-Terintegrasi-IoT/iot-hardware-integrated/spct_diorama_esp32.ino)), skrip terminal switch mode ([switch_mode.bat](file:///d:/Perangkat%20Lunak/Sistem-Parkir-Cerdas-Terintegrasi-IoT/iot-hardware-integrated/switch_mode.bat)), dan berkas referensi asli ([kode iot.txt](file:///d:/Perangkat%20Lunak/Sistem-Parkir-Cerdas-Terintegrasi-IoT/iot-hardware-integrated/kode%20iot.txt)).

---

## 1. Ringkasan Pemetaan Pin & Hardware ESP32

| Komponen | Pin ESP32 | Pemetaan Sistem Utama |
| :--- | :--- | :--- |
| **HC-SR04 (4 Slot)** | `TRIG {5, 19, 26, 33}` / `ECHO {18, 21, 34, 35}` | `us1` -> `B1-01` (Mobil 1), `us2` -> `B1-02` (Mobil 2), `us3` -> `M1-01` (Motor 1), `us4` -> `M1-02` (Motor 2) |
| **Servo 180° (4 Palang)** | `{25, 13, 27, 14}` (`Turun 90°`, `Naik 180°/0°`) | `1` -> `PG-IN-MOB`, `2` -> `PG-IN-MOT`, `3` -> `PG-OUT-MOB`, `4` -> `PG-OUT-MOT` |
| **Push Button (4 Gerbang)** | `{2, 16, 32, 4}` (`INPUT_PULLUP`, Active LOW) | Tekan singkat -> kirim `BTN_PRESS` ke MQTT (pemicu ALPR). Tahan >= 3 detik -> *override* buka/tutup manual darurat |
| **4 OLED SSD1306 (0x3C)** | `SDA 23`, `SCL 22` via **TCA9548A (`0x70`)** | Kanal `0`–`3` sesuai Gate 1–4. Menampilkan plat, slot, tarif, atau **`PARKIR PENUH`** |
| **12 LED MKH (2x 74HC595N)** | `DATA 15`, `CLOCK 17`, `LATCH 12` | Bit Merah `{9,6,3,0}`, Kuning `{10,7,4,1}`, Hijau `{11,8,5,2}` |

### Konvensi Warna LED MKH

- **`OFF`** (mati semua): Slot `KOSONG`.
- **`KUNING`**: Slot sudah `DIPESAN`, menunggu kendaraan tiba di sensor ultrasonik.
- **`HIJAU`**: Kendaraan terdeteksi tiba pada slot yang sudah dipesan (`TERISI` valid).
- **`MERAH_KEDIP`**: **Anomali parkir** (kendaraan menempati slot tanpa alokasi).

---

## 2. Cara Upload Firmware ke ESP32 (Arduino IDE)

> [!CAUTION]
> **WAJIB CABUT KABEL PIN 12 (`PIN_SR_LATCH`) SEBELUM UPLOAD!**
> GPIO 12 adalah *strapping pin* ESP32. Jika terhubung beban saat *boot/flashing*, proses upload akan gagal. Pasang kembali setelah upload selesai.

1. Instal library berikut melalui **Arduino IDE -> Library Manager**:
   - `PubSubClient` (by Nick O'Leary)
   - `ESP32Servo` (by Kevin Harrington)
   - `Adafruit GFX Library`
   - `Adafruit SSD1306`
2. Buka [spct_diorama_esp32.ino](file:///d:/Perangkat%20Lunak/Sistem-Parkir-Cerdas-Terintegrasi-IoT/iot-hardware-integrated/spct_diorama_esp32.ino), pastikan `WIFI_SSID`, `WIFI_PASS`, dan `MQTT_BROKER` (`192.168.100.17`) sesuai IP PC server di jaringan Wi-Fi yang sama.
3. Pilih board **ESP32 Dev Module**, cabut Pin 12, lalu klik **Upload**.
4. Buka Serial Monitor (`115200 baud`) untuk memverifikasi pesan `[WiFi] Terhubung!` dan `[MQTT] Terhubung ke Broker!`.

---

## 3. Broker MQTT Lokal (Eclipse Mosquitto di Windows)

Konfigurasi broker lokal proyek ini menggunakan berkas **`D:\mosquitto_lokal.conf`** dengan isi:

```conf
listener 1883 0.0.0.0
allow_anonymous true
listener 9001 0.0.0.0
protocol websockets
```

### Cara Menjalankan Broker Mosquitto

Jalankan langsung melalui PowerShell:

```powershell
& "C:\Program Files\mosquitto\mosquitto.exe" -c "D:\mosquitto_lokal.conf" -v
```

Catatan tambahan:

- Dapat juga dijalankan otomatis lewat skrip CLI: `switch_mode.bat mqtt` atau menu `[9]` di `switch_mode.bat`.
- Pastikan **TCP Port 1883** (dan `9001` jika memakai WebSockets) diizinkan pada Windows Defender Firewall (jaringan Private/Wi-Fi) agar ESP32 di Wi-Fi lokal dapat terhubung.

### Verifikasi Cepat MQTT (Tanpa Menunggu Backend)

**1. Pantau telemetri dan tombol dari ESP32:**

```powershell
& "C:\Program Files\mosquitto\mosquitto_sub.exe" -h 192.168.100.17 -t "esp32/parkir/proyek4/#" -v
```

**2. Uji kirim perintah buka servo Gate 1 (otomatis tutup 5 detik):**

```powershell
& "C:\Program Files\mosquitto\mosquitto_pub.exe" -h 192.168.100.17 -t "esp32/parkir/proyek4/cmd" -m '{"servo":1,"action":"BUKA","autoCloseMs":5000}'
```

**3. Uji kirim status LED 4 slot (`OFF`, `KUNING`, `HIJAU`, `MERAH_KEDIP`):**

```powershell
& "C:\Program Files\mosquitto\mosquitto_pub.exe" -h 192.168.100.17 -t "esp32/parkir/proyek4/cmd" -m '{"leds":["OFF","KUNING","HIJAU","MERAH_KEDIP"]}'
```

**4. Uji kirim pesan `PARKIR PENUH` ke OLED Gate 1:**

```powershell
& "C:\Program Files\mosquitto\mosquitto_pub.exe" -h 192.168.100.17 -t "esp32/parkir/proyek4/cmd" -m '{"oled":1,"line1":"PARKIR PENUH","line2":"MOBIL: 0/2","line3":"MOHON TUNGGU"}'
```

---

## 4. Cara Menggunakan `switch_mode.bat`

Jalankan [switch_mode.bat](file:///d:/Perangkat%20Lunak/Sistem-Parkir-Cerdas-Terintegrasi-IoT/iot-hardware-integrated/switch_mode.bat) untuk berpindah cepat antara **Mode Aplikasi Penuh (`FULL_APP`)** dan **Mode Diorama IoT (`IOT_DIORAMA`)**.

### Mode Menu Interaktif

Klik ganda `switch_mode.bat` (atau jalankan tanpa argumen di terminal) untuk membuka menu `[0-9]` berisi switch mode, cek status MQTT/ultrasonik, reset diorama, uji servo, uji LED MKH, atur threshold jarak, ubah URL backend, dan peluncur Mosquitto.

### Mode Perintah Cepat (Terminal)

```cmd
switch_mode.bat mqtt
switch_mode.bat iot
switch_mode.bat full
switch_mode.bat status
switch_mode.bat reset
```

Keterangan argumen:

- `mqtt`: Jalankan Mosquitto Broker (`D:\mosquitto_lokal.conf`) di jendela terminal baru.
- `iot`: Aktifkan mode Diorama IoT 4 Slot (`IOT_DIORAMA`).
- `full`: Kembali ke mode Aplikasi Penuh (`FULL_APP`) dan bersihkan slot filler.
- `status`: Cek mode aktif, status koneksi MQTT, dan jarak 4 sensor HC-SR04.
- `reset`: Reset bersih 4 slot fisik diorama sebelum memulai demo baru.
