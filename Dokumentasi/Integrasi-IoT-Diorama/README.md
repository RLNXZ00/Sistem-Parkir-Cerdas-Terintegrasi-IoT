# Master Blueprint & Pembagian 4 Peran: Integrasi Diorama IoT 4 Slot + 2 Mode Simulasi + Monitoring Kamera

Dokumen ini adalah **Sumber Kebenaran Tunggal (*Single Source of Truth*)** untuk implementasi integrasi perangkat fisik diorama IoT (**ESP32 + 4 HC-SR04 + 4 Servo + 4 Button + 4 OLED + 12 LED MKH**) ke dalam ekosistem **Sistem Parkir Cerdas Terintegrasi IoT (SPCT IoT)** secara paralel oleh **4 anggota tim dan AI Agent masing-masing** tanpa konflik *merge*.

> [!IMPORTANT]
> **Aturan Wajib untuk Setiap AI Agent:**
> 1. **WAJIB membaca [`.agents/rules/workflow.md`](file:///d:/Perangkat%20Lunak/Sistem-Parkir-Cerdas-Terintegrasi-IoT/.agents/rules/workflow.md)** sebelum menulis atau melakukan *commit* kode apa pun (dilarang keras *direct commit* di `main`, wajib pakai branch layer + `git merge --no-ff` + komentar per baris gaya `Modul_8/9/12`).
> 2. **DILARANG merusak sistem utama (`FULL_APP`).** Seluruh kapasitas 3 lantai × 16 slot Mobil + 16 slot Motor, rumus tarif resmi (`TransaksiPembayaranService`), aturan anti-duplikasi plat, dan integrasi ALPR tetap dipertahankan 100%.
> 3. **Hormati batas kepemilikan file (*File Ownership*)** pada dokumen peran masing-masing agar tidak terjadi konflik *merge* antar 4 mahasiswa.
> 4. **Ikuti kontrak MQTT, REST API, dan LED MKH di bawah secara persis** (nama *key* JSON, topik MQTT, dan URL endpoint tidak boleh diubah sepihak).

---

## 1. Gambaran Besar Arsitektur 2 Mode & 2 Sumber Kamera

```mermaid
flowchart LR
    subgraph HARDWARE["Diorama Fisik IoT (ESP32)"]
        BTN["4 Push Button\n(In/Out Mobil & Motor)"]
        US["4 Sensor HC-SR04\n(2 Mobil + 2 Motor)"]
        SRV["4 Servo Palang"]
        OLED["4 Layar OLED SSD1306\n(via TCA9548A)"]
        LED["12 LED MKH\n(via 2x SN74HC595N)"]
    end

    subgraph CAMERAS["2 Sumber Monitoring Kamera (Satu Jaringan Wi-Fi)"]
        LAPTOP["Kamera Laptop (ALPR)\nhttp://IP-LAPTOP:5001/api/alpr/video_feed"]
        HP["Kamera HP (CCTV Area Slot)\nhttp://IP-HP:8080/video (IP Webcam/DroidCam)"]
    end

    MQTT["MQTT Broker Lokal\n192.168.100.17:1883\nesp32/parkir/proyek4/*"]
    BE["Backend Spring Boot :8081\nIotDioramaService (Switch FULL_APP <-> IOT_DIORAMA)\nPostgreSQL + ALPR + MonitoringFisikService"]
    KIOSK["Frontend Kiosk :5174\nNavigasi Masuk & Pembayaran UI Keluar\n(Card Reader / E-Toll / QRIS)"]
    WEB["Frontend Web Dashboard :5173\nSwitch Mode Simulasi, Telemetri IoT,\nFeed ALPR Laptop & CCTV Kamera HP"]
    CLI["Terminal CLI Switch\niot-hardware-integrated/switch_mode.bat"]

    BTN -->|event| MQTT
    US -->|telemetry| MQTT
    MQTT -->|cmd| SRV
    MQTT -->|cmd| OLED
    MQTT -->|cmd| LED
    MQTT <-->|Pub/Sub Non-Blocking| BE
    BE <-->|REST /api/alpr/scan| LAPTOP
    BE <-->|REST /api/iot/* & /api/gate/*| KIOSK
    BE <-->|REST /api/iot/* & /api/monitoring/*| WEB
    CLI -->|REST /api/iot/mode| BE
    LAPTOP -.->|MJPEG Stream| WEB
    HP -.->|MJPEG Stream| WEB
```

### Prinsip 2 Mode Simulasi
| Mode | Kode API | Perilaku Sistem |
| :--- | :--- | :--- |
| **Mode 1 — Simulasi Aplikasi Penuh** *(Default)* | `FULL_APP` | Berjalan 100% di dalam aplikasi tanpa membutuhkan ESP32/MQTT. Semua 48 slot Mobil + 48 slot Motor berfungsi normal persis seperti sistem selama ini. |
| **Mode 2 — Simulasi Diorama IoT 4 Slot** | `IOT_DIORAMA` | Terhubung ke ESP32 via MQTT. 4 slot fisik dipetakan ke `B1-01, B1-02, M1-01, M1-02`. **Aturan Auto-Full:** Jika slot ke-1 terisi → hanya mengisi slot ke-1; jika slot ke-2 terisi → otomatis menandai seluruh sisa slot kategori tersebut penuh (`B1-03..B3-16` / `M1-03..M3-16`) agar demo **Parkir Penuh** langsung aktif dan tampil di **OLED gerbang**. Saat slot kosong kembali atau kembali ke `FULL_APP`, semua slot *filler* otomatis dibersihkan kembali ke `KOSONG`. |

---

## 2. Matriks Pembagian 4 Peran Utama

| Peran | Fokus Utama | Rekomendasi Anggota Tim *(Fleksibel)* | Branch Git Wajib | Panduan AI Agent |
| :--- | :--- | :--- | :--- | :--- |
| **Peran 1** | **Firmware ESP32 Diorama & Terminal CLI Switch** (`spct_diorama_esp32.ino`, `switch_mode.bat`) | **Antonius Rimba Adiprihartanto** (`245314036`) | `back-end` | [01_Peran_1_Firmware_ESP32_dan_CLI_Switch.md](file:///d:/Perangkat%20Lunak/Sistem-Parkir-Cerdas-Terintegrasi-IoT/Dokumentasi/Integrasi-IoT-Diorama/01_Peran_1_Firmware_ESP32_dan_CLI_Switch.md) |
| **Peran 2** | **Backend MQTT Bridge, Mode Switch & Logika Auto-Full** (`IotDioramaService`, `IotDioramaController`, hooks Spring Boot) | **Yohanes Paskalis Rafllyno** (`245314038`) | `back-end` | [02_Peran_2_Backend_MQTT_dan_Logika_Diorama.md](file:///d:/Perangkat%20Lunak/Sistem-Parkir-Cerdas-Terintegrasi-IoT/Dokumentasi/Integrasi-IoT-Diorama/02_Peran_2_Backend_MQTT_dan_Logika_Diorama.md) |
| **Peran 3** | **Kiosk Gerbang Masuk & Keluar + Pembayaran UI** (`ScanPage`, `ExitScanPage`, `NavigationPage`, `IotModeBanner`) | **Bintang Adistya Saputra** (`245314039`) | `front-end-kiosk` | [03_Peran_3_Frontend_Kiosk_dan_Pembayaran_UI.md](file:///d:/Perangkat%20Lunak/Sistem-Parkir-Cerdas-Terintegrasi-IoT/Dokumentasi/Integrasi-IoT-Diorama/03_Peran_3_Frontend_Kiosk_dan_Pembayaran_UI.md) |
| **Peran 4** | **Dashboard Web: UI Switch Mode, Telemetri IoT & CCTV Kamera HP** (`IotControlPanel`, `SlotCameraFeedCard`, `DashboardPage`, `GateLivePage`, `translations.js`) | **Ignatius Farrel Aditya Pratama** (`245314037`) | `front-end` | [04_Peran_4_Dashboard_Switch_dan_CCTV_Kamera_HP.md](file:///d:/Perangkat%20Lunak/Sistem-Parkir-Cerdas-Terintegrasi-IoT/Dokumentasi/Integrasi-IoT-Diorama/04_Peran_4_Dashboard_Switch_dan_CCTV_Kamera_HP.md) |

---

## 3. Kontrak Pemetaan Hardware & LED MKH (Wajib Identik)

### 3.1. Pemetaan 4 Slot Fisik (HC-SR04 + LED MKH)
| Indeks ESP32 | Pin HC-SR04 (Trig / Echo) | Bit LED MKH (M / K / H) | ID Slot Sistem Utama | Jenis Kendaraan | Aturan Auto-Full (Mode `IOT_DIORAMA`) |
| :---: | :---: | :---: | :---: | :---: | :--- |
| **Slot 1** (`us1`) | `5` / `18` | `9` / `10` / `11` | **`B1-01`** | `MOBIL` | Mengisi slot `B1-01` saja |
| **Slot 2** (`us2`) | `19` / `21` | `6` / `7` / `8` | **`B1-02`** | `MOBIL` | Saat `B1-02` `TERISI` (dan `B1-01` terisi/dipesan) → isi penuh `B1-03..B3-16` |
| **Slot 3** (`us3`) | `26` / `34` | `3` / `4` / `5` | **`M1-01`** | `MOTOR` | Mengisi slot `M1-01` saja |
| **Slot 4** (`us4`) | `33` / `35` | `0` / `1` / `2` | **`M1-02`** | `MOTOR` | Saat `M1-02` `TERISI` (dan `M1-01` terisi/dipesan) → isi penuh `M1-03..M3-16` |

### 3.2. Pemetaan 4 Gerbang Fisik (Push Button + Servo + OLED TCA9548A)
| Indeks Gate | Nama di `kode iot.txt` | Pin Button / Servo | Kanal OLED | ID Kamera Sistem | Arah & Jenis |
| :---: | :---: | :---: | :---: | :---: | :--- |
| **Gate 1** | `MASUK 1` | Btn `2` / Servo `25` (`90°→180°`) | `0` | **`PG-IN-MOB`** | `MASUK` — `MOBIL` |
| **Gate 2** | `MASUK 2` | Btn `16` / Servo `13` (`90°→180°`) | `1` | **`PG-IN-MOT`** | `MASUK` — `MOTOR` |
| **Gate 3** | `KELUAR 1` | Btn `32` / Servo `27` (`90°→0°`) | `2` | **`PG-OUT-MOB`** | `KELUAR` — `MOBIL` |
| **Gate 4** | `KELUAR 2` | Btn `4` / Servo `14` (`90°→0°`) | `3` | **`PG-OUT-MOT`** | `KELUAR` — `MOTOR` |

### 3.3. Konvensi Warna LED MKH (Mutlak Sesuai Spesifikasi Tim)
| Status Slot di Database | Kode String MQTT | Arti Fisik di Diorama |
| :--- | :---: | :--- |
| `KOSONG` (tanpa anomali) | **`OFF`** | Semua LED mati — slot kosong dan belum dipesan |
| `DIPESAN` | **`KUNING`** | Slot sudah dipesan di gerbang, tetapi sensor ultrasonik belum mendeteksi kendaraan tiba |
| `TERISI` (valid sesuai alokasi) | **`HIJAU`** | Kendaraan sudah terdeteksi tiba di slot **dan** slot memang berstatus sudah dipesan |
| `ANOMALI` (penyerobotan / sensor error) | **`MERAH_KEDIP`** | Anomali parkir (sensor mendeteksi kendaraan pada slot yang belum dipesan / tidak valid) |

---

## 4. Kontrak Protokol MQTT (`192.168.100.17:1883`)

Base Topic: **`esp32/parkir/proyek4`**

### 4.1. `esp32/parkir/proyek4/telemetry` *(ESP32 → Backend, interval 500 ms)*
```json
{
  "us1_cm": 18.4, "us1_us": 1072, "us1_status": "OK",
  "us2_cm": 6.2,  "us2_us": 361,  "us2_status": "OK",
  "us3_cm": 22.1, "us3_us": 1288, "us3_status": "OK",
  "us4_cm": 25.0, "us4_us": 1457, "us4_status": "OK",
  "led1": "OFF", "led2": "HIJAU", "led3": "KUNING", "led4": "MERAH_KEDIP",
  "s1_deg": 90, "s2_deg": 90, "s3_deg": 90, "s4_deg": 90,
  "btn": [0, 0, 0, 0],
  "slot_kosong": 2,
  "uptime_s": 145
}
```

### 4.2. `esp32/parkir/proyek4/event` *(ESP32 → Backend, instan saat tombol fisik ditekan)*
```json
{
  "event": "BTN_PRESS",
  "gate": 1
}
```
*(Nilai `gate`: `1` = Masuk Mobil, `2` = Masuk Motor, `3` = Keluar Mobil, `4` = Keluar Motor).*

### 4.3. `esp32/parkir/proyek4/cmd` *(Backend → ESP32)*
1. **Perintah Servo Palang (dengan tutup otomatis):**
   ```json
   {"servo": 1, "action": "BUKA", "autoCloseMs": 5000}
   ```
   *(Tetap mendukung `"action": "TUTUP"`, `"NAIK"`, `"TURUN"` agar kompatibel dengan format lama).*
2. **Perintah LED MKH (batch 4 slot atau per slot):**
   ```json
   {"leds": ["OFF", "KUNING", "HIJAU", "MERAH_KEDIP"]}
   ```
   atau:
   ```json
   {"slot": 1, "led": "HIJAU"}
   ```
3. **Perintah Teks OLED Dinamis per Gerbang (`oled`: `1..4`):**
   ```json
   {"oled": 1, "line1": "PARKIR PENUH", "line2": "MOBIL: 0/2", "line3": "MOHON TUNGGU"}
   ```
   Contoh lain saat masuk berhasil:
   ```json
   {"oled": 1, "line1": "B 1234 ABC", "line2": "SLOT: B1-01", "line3": "SILAKAN MASUK"}
   ```
   Contoh saat gerbang keluar menunggu pembayaran UI:
   ```json
   {"oled": 3, "line1": "B 1234 ABC", "line2": "TARIF Rp5.000", "line3": "BAYAR DI KIOSK"}
   ```

---

## 5. Kontrak REST API Backend (`/api/iot/*`)

| Method | Endpoint | Request Body / Param | Response JSON Utama | Konsumen |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/iot/status` | — | `{ mode, mqttConnected, brokerUrl, ultrasonicThresholdCm, fullMobil, fullMotor, slots: [{index, idSlot, jenis, jarakCm, usStatus, statusSlot, led, anomali}], gates: [{index, idKamera, arah, jenis, servoDeg, terbuka, oledText}], lastTelemetryAt }` | Peran 1 (CLI), Peran 3 (Kiosk), Peran 4 (Web) |
| `POST` | `/api/iot/mode` | `{"mode": "FULL_APP" \| "IOT_DIORAMA", "ultrasonicThresholdCm": 12.0}` | `{ mode, pesan, status }` | Peran 1 (CLI), Peran 4 (Web) |
| `POST` | `/api/iot/reset-diorama` | — | `{ status: "SUKSES", pesan }` | Peran 1 (CLI), Peran 4 (Web) |
| `GET` | `/api/iot/last-entry` | — | `{ eventId, timestamp, gate, status, platNomor, jenisKendaraan, slotDialokasikan, lantaiSlot, jalurRuteGraf, pesan }` | Peran 3 (Kiosk Masuk) |
| `GET` | `/api/iot/pending-exit` | — | `{ sessionId, active, gate, platNomor, jenisKendaraan, idSlot, waktuMasuk, durasiMenit, nominalTagihan, statusPembayaran, pesan }` | Peran 3 (Kiosk Keluar) |
| `POST` | `/api/iot/confirm-exit-payment` | `{"sessionId": "...", "metodePembayaran": "QRIS" \| "ETOLL_MANDIRI", "saldoEwallet": 50000, "durasiMenit": null}` | `{ status: "SUKSES" \| "SALDO_KURANG", platNomor, nominalTagihan, idSlotDibebaskan, servoOpened: true, pesan }` | Peran 3 (Kiosk Keluar) |
| `POST` | `/api/iot/test/servo` | `{"servo": 1, "action": "BUKA" \| "TUTUP", "autoCloseMs": 5000}` | `{ status: "TERKIRIM", pesan }` | Peran 4 (Web) |
| `POST` | `/api/iot/test/led` | `{"slot": 1, "led": "OFF" \| "KUNING" \| "HIJAU" \| "MERAH_KEDIP"}` | `{ status: "TERKIRIM", pesan }` | Peran 4 (Web) |

---

## 6. Urutan Integrasi & Pengujian Tim
1. **Tahap Paralel (Semua 4 Peran bisa jalan bersamaan):**
   * Peran 1 menulis firmware ESP32 + `switch_mode.bat` berdasarkan kontrak Bagian 3 & 4.
   * Peran 2 menulis `IotDioramaService` + `IotDioramaController` berdasarkan kontrak Bagian 3, 4, dan 5.
   * Peran 3 menulis integrasi Kiosk (`ScanPage`, `ExitScanPage`, `NavigationPage`) berdasarkan kontrak Bagian 5.
   * Peran 4 menulis Dashboard Switch Mode + Monitoring Telemetri + CCTV Kamera HP (`IotControlPanel`, `SlotCameraFeedCard`) berdasarkan kontrak Bagian 5.
2. **Urutan Merge ke `main` (via `git merge --no-ff`):**
   * `Peran 2` (`back-end`) → `Peran 1` (`back-end`) → `Peran 3` (`front-end-kiosk`) → `Peran 4` (`front-end`) → Sinkronisasi silang seluruh branch layer!
