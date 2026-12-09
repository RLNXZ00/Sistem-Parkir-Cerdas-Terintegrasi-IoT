# PERAN 1 — Firmware ESP32 Diorama 4 Slot & Terminal CLI Switch

> **Instruksi Cepat untuk AI Agent Peran 1:**
> *"Baca file `Dokumentasi/Integrasi-IoT-Diorama/README.md`, `Dokumentasi/Integrasi-IoT-Diorama/01_Peran_1_Firmware_ESP32_dan_CLI_Switch.md`, `iot-hardware-integrated/kode iot.txt`, dan `.agents/rules/workflow.md`. Implementasikan tugas Peran 1 saja sesuai batas file yang ditetapkan, tanpa mengubah file milik Peran 2, 3, atau 4."*

---

## 1. Identitas Peran & Batas Kepemilikan File
* **Rekomendasi Penanggung Jawab:** Antonius Rimba Adiprihartanto (`245314036`) *(dapat disesuaikan)*
* **Branch Git Wajib:** `back-end` (ikuti 6 langkah SOP di [`.agents/rules/workflow.md`](file:///d:/Perangkat%20Lunak/Sistem-Parkir-Cerdas-Terintegrasi-IoT/.agents/rules/workflow.md))
* **File Referensi Asli (JANGAN HAPUS):** `iot-hardware-integrated/kode iot.txt`
* **File yang Dikerjakan (Kepemilikan Eksklusif Peran 1):**
  1. `iot-hardware-integrated/spct_diorama_esp32.ino` *(BARU — firmware ESP32 final siap upload ke Arduino IDE)*
  2. `iot-hardware-integrated/switch_mode.bat` *(BARU — skrip terminal CLI interaktif untuk switch mode `FULL_APP` ↔ `IOT_DIORAMA`, cek status, dan reset diorama)*
  3. `iot-hardware-integrated/README_DIORAMA_IOT.md` *(BARU — panduan wiring, upload ESP32, instalasi/jalankan Mosquitto MQTT Broker lokal, dan troubleshooting)*
* **DILARANG mengubah:** file di `backend-spring/`, `frontend-kiosk/`, atau `frontend-web/`.

---

## 2. Aturan Mutlak Hardware (WAJIB Dipertahankan 100% dari `kode iot.txt`)
Salin dan pertahankan seluruh konfigurasi pin & konstanta berikut persis seperti di [kode iot.txt](file:///d:/Perangkat%20Lunak/Sistem-Parkir-Cerdas-Terintegrasi-IoT/iot-hardware-integrated/kode%20iot.txt):
* **Wi-Fi & MQTT:** `WIFI_SSID = "Kost Pandawa"`, `WIFI_PASS = "KostPandawa4"`, `MQTT_BROKER = "192.168.100.17"`, `MQTT_PORT = 1883`, `BASE_TOPIC = "esp32/parkir/proyek4"`.
* **4 Sensor HC-SR04:** `TRIG_PIN[4] = {5, 19, 26, 33}`, `ECHO_PIN[4] = {18, 21, 34, 35}`.
* **4 Servo 180°:** `PIN_SERVO[4] = {25, 13, 27, 14}`, `SUDUT_TURUN[4] = {90, 90, 90, 90}`, `SUDUT_NAIK[4] = {180, 180, -90, -90}` *(dengan `constrain(..., 0, 180)`)*, gerak bertahap `LANGKAH_DERAJAT = 3` tiap `15 ms`.
* **4 Push Button (`INPUT_PULLUP`):** `PIN_BTN[4] = {2, 16, 32, 4}`, debounce `50 ms`.
* **4 OLED SSD1306 via TCA9548A (`0x70`, OLED `0x3C`):** `I2C_SDA_PIN = 23`, `I2C_SCL_PIN = 22`, kanal `0..3`.
* **12 LED MKH via 2× SN74HC595N:** `PIN_SR_DATA = 15`, `PIN_SR_CLOCK = 17`, `PIN_SR_LATCH = 12`, `BIT_MERAH[4] = {9, 6, 3, 0}`, `BIT_KUNING[4] = {10, 7, 4, 1}`, `BIT_HIJAU[4] = {11, 8, 5, 2}`.

---

## 3. Spesifikasi Tugas Teknis

### Tugas 1: Upgrade Firmware `spct_diorama_esp32.ino`
1. **Tambahkan Topik Event Tombol (`esp32/parkir/proyek4/event`):**
   * Saat tombol `i` (`0..3`) ditekan (*falling edge* setelah debounce `50 ms`):
     * **Jika MQTT terhubung:** JANGAN langsung membuka servo secara lokal! Sebaliknya:
       * Publish pesan JSON ke `esp32/parkir/proyek4/event`:
         ```json
         {"event":"BTN_PRESS","gate":1}
         ```
         *(gunakan `i + 1` sehingga `1=Masuk Mobil`, `2=Masuk Motor`, `3=Keluar Mobil`, `4=Keluar Motor`)*.
       * Tampilkan pesan sementara pada OLED gerbang `i`: baris 1 `"MEMINDAI PLAT..."`, baris 2 `"MOHON TUNGGU"`.
     * **Fallback Darurat (jika MQTT terputus atau tombol ditahan > 3000 ms):** Izinkan toggle servo manual agar hardware tetap bisa diuji saat broker mati.
2. **Tambahkan Dukungan Auto-Close pada Servo (`onMqttMessage` di `/cmd`):**
   * Dukung payload:
     ```json
     {"servo":1,"action":"BUKA","autoCloseMs":5000}
     ```
     dan `{"servo":1,"action":"TUTUP"}` serta tetap pertahankan kompatibilitas `"NAIK"` / `"TURUN"` / `"angle"`.
   * Simpan array `unsigned long waktuTutupOtomatis[4] = {0, 0, 0, 0};`. Jika `autoCloseMs > 0` saat membuka servo, jadwalkan penutupan otomatis di `loop()` tanpa `delay()` (non-blocking `millis()`).
3. **Perbarui Konvensi Warna LED MKH (`updateOutputMkhDariDashboard`):**
   * Default awal saat boot: `statusMkhSlot[4] = {"OFF", "OFF", "OFF", "OFF"}` (semua mati = slot kosong).
   * Pemetaan mutlak:
     * `"OFF"` → semua bit slot `0` (mati = **Kosong**), hitung sebagai slot kosong.
     * `"KUNING"` → nyalakan `BIT_KUNING` (**Dipesan**, kendaraan belum tiba di ultrasonik).
     * `"HIJAU"` → nyalakan `BIT_HIJAU` (**Terisi valid**, kendaraan sudah tiba di slot yang dipesan).
     * `"MERAH_KEDIP"` → kedipkan `BIT_MERAH` setiap `200 ms` (**Anomali parkir**).
     * `"MERAH"` & `"ALL_HIGH"` → tetap dipertahankan untuk diagnostik.
4. **Upgrade Tampilan 4 OLED Dinamis via MQTT (`/cmd`):**
   * Tambahkan penyimpanan teks kustom per OLED: `String oledLine1[4], oledLine2[4], oledLine3[4]`, plus timestamp `oledCustomUntil[4]` (opsional) atau bertahan hingga perintah OLED berikutnya (penting untuk kondisi `"PARKIR PENUH"` agar tetap tampil!).
   * Dukung payload MQTT:
     ```json
     {"oled":1,"line1":"PARKIR PENUH","line2":"SLOT MOBIL 0/2","line3":"MOHON TUNGGU"}
     ```
   * Perbarui `renderOledGerbang(idx)` agar menampilkan:
     * Header nama gerbang (`MASUK MOBIL`, `MASUK MOTOR`, `KELUAR MOBIL`, `KELUAR MOTOR`) + garis pemisah.
     * `line1` (font size 1 atau 2 sesuai panjang teks agar tidak terpotong di lebar 128px, misal `PARKIR PENUH`, `B 1234 ABC`, `TERBUKA`, `TERTUTUP`).
     * `line2` (misal `SLOT: B1-01` atau `TARIF Rp5.000`).
     * `line3` (misal `SILAKAN MASUK`, `BAYAR DI KIOSK`, atau `KOSONG: X/4`).
   * Pastikan `mqtt.setBufferSize(1024);` agar pesan JSON panjang tidak terpotong.
5. **Pertahankan Publikasi Telemetri 500 ms:**
   * Format JSON pada `esp32/parkir/proyek4/telemetry` tetap persis seperti di kontrak `README.md` Bagian 4.1.

### Tugas 2: Buat Skrip Terminal CLI Switch (`iot-hardware-integrated/switch_mode.bat`)
* Skrip batch Windows interaktif dengan menu ringkas:
  * `[1]` Aktifkan **Mode Aplikasi Penuh (`FULL_APP`)** → `POST http://localhost:8081/api/iot/mode` `{"mode":"FULL_APP"}`
  * `[2]` Aktifkan **Mode Diorama IoT 4 Slot (`IOT_DIORAMA`)** → `POST http://localhost:8081/api/iot/mode` `{"mode":"IOT_DIORAMA"}`
  * `[3]` Cek Status Mode, Koneksi MQTT & Jarak 4 Sensor → `GET http://localhost:8081/api/iot/status`
  * `[4]` Reset Bersih Diorama (Kosongkan 4 slot + filler + LED OFF) → `POST http://localhost:8081/api/iot/reset-diorama`
  * `[5]` Uji Buka/Tutup Servo Gerbang 1–4 → `POST http://localhost:8081/api/iot/test/servo`
  * `[0]` Keluar
* Gunakan `curl` (bawaan Windows 10/11) atau PowerShell `Invoke-RestMethod` sehingga tidak butuh dependensi eksternal.

### Tugas 3: Buat Panduan Singkat (`iot-hardware-integrated/README_DIORAMA_IOT.md`)
* Cara instal & jalankan Mosquitto MQTT Broker di Windows (`listener 1883`, `allow_anonymous true`) agar ESP32 di `192.168.100.17` bisa terhubung.
* Cara upload `spct_diorama_esp32.ino` (ingatkan **cabut Pin 12 (`PIN_SR_LATCH`) saat upload** sesuai catatan di `kode iot.txt`!).
* Cara tes cepat menggunakan `mosquitto_sub` / `mosquitto_pub` dan `switch_mode.bat`.

---

## 4. Kriteria Selesai (*Definition of Done*)
- [ ] Seluruh pin, sudut servo, bit 74HC595, dan alamat I2C 100% identik dengan `kode iot.txt`.
- [ ] Menekan tombol 1–4 saat MQTT terhubung mengirim `{"event":"BTN_PRESS","gate":1..4}` ke `esp32/parkir/proyek4/event` dan menampilkan `"MEMINDAI PLAT..."` di OLED.
- [ ] Menerima perintah MQTT `servo`, `leds`/`slot`, dan `oled` di `esp32/parkir/proyek4/cmd` berjalan mulus dan non-blocking.
- [ ] `switch_mode.bat` berjalan bersih di Windows Command Prompt/PowerShell dan sukses memanggil `/api/iot/*`.
- [ ] Seluruh perubahan di-*commit* pada branch `back-end`, di-*merge* `--no-ff` ke `main`, dan disinkronkan sesuai [`.agents/rules/workflow.md`](file:///d:/Perangkat%20Lunak/Sistem-Parkir-Cerdas-Terintegrasi-IoT/.agents/rules/workflow.md).
