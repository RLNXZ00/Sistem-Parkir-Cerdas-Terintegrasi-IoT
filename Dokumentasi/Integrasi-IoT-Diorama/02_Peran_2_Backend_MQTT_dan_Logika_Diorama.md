# PERAN 2 — Backend MQTT Bridge, Switch Mode & Logika Auto-Full Diorama (Spring Boot)

> **Instruksi Cepat untuk AI Agent Peran 2:**
> *"Baca file `Dokumentasi/Integrasi-IoT-Diorama/README.md`, `Dokumentasi/Integrasi-IoT-Diorama/02_Peran_2_Backend_MQTT_dan_Logika_Diorama.md`, dan `.agents/rules/workflow.md`. Implementasikan tugas Peran 2 pada `backend-spring/` dengan komentar per baris gaya `Modul_8/9/12`, tanpa mengubah file milik Peran 1, 3, atau 4."*

---

## 1. Identitas Peran & Batas Kepemilikan File
* **Rekomendasi Penanggung Jawab:** Yohanes Paskalis Rafllyno (`245314038`) *(dapat disesuaikan)*
* **Branch Git Wajib:** `back-end` (ikuti 6 langkah SOP di [`.agents/rules/workflow.md`](file:///d:/Perangkat%20Lunak/Sistem-Parkir-Cerdas-Terintegrasi-IoT/.agents/rules/workflow.md))
* **File yang Dikerjakan (Kepemilikan Eksklusif Peran 2):**
  1. `backend-spring/pom.xml` *(tambah dependensi `org.eclipse.paho:org.eclipse.paho.client.mqttv3:1.2.5`)*
  2. `backend-spring/src/main/resources/application.properties` *(tambah konfigurasi `spct.iot.*`)*
  3. `backend-spring/src/main/java/com/spct/service/IotDioramaService.java` *(BARU)*
  4. `backend-spring/src/main/java/com/spct/controller/IotDioramaController.java` *(BARU)*
  5. Hook minimal & *null-safe* pada:
     * `backend-spring/src/main/java/com/spct/service/MonitoringFisikService.java`
     * `backend-spring/src/main/java/com/spct/service/DeteksiPlatService.java`
     * `backend-spring/src/main/java/com/spct/service/TransaksiPembayaranService.java`
* **DILARANG mengubah:** file di `iot-hardware-integrated/`, `frontend-kiosk/`, atau `frontend-web/`.

---

## 2. Invariant Sistem Utama (TIDAK BOLEH RUSAK)
Sesuai Bagian 3 di [`.agents/rules/workflow.md`](file:///d:/Perangkat%20Lunak/Sistem-Parkir-Cerdas-Terintegrasi-IoT/.agents/rules/workflow.md):
1. **Rumus Tarif Resmi (`TransaksiPembayaranService.hitungTarif`)** tetap menjadi *Single Source of Truth* (Grace period ≤ 10 mnt Rp 0, ≤ 8 jam Rp 5.000, jam 9–12 +Rp 2.000/jam, > 12 jam Rp 10.000).
2. **Waktu Keluar Real-Time (`LocalDateTime.now()`)** tidak boleh diubah.
3. **Validasi Anti-Duplikasi Plat Masuk (`KENDARAAN_SUDAH_DI_DALAM`)** tetap berlaku mutlak di mode `FULL_APP` maupun `IOT_DIORAMA`.
4. **Boot Aman Tanpa Broker MQTT:** Koneksi MQTT ke `tcp://192.168.100.17:1883` wajib berjalan di *background thread* dengan auto-reconnect terjadwal. Jika broker mati, Spring Boot **tetap boot sukses 100%** dan seluruh sistem utama berjalan tanpa error.

---

## 3. Spesifikasi Tugas Teknis

### Tugas 1: Dependensi & Konfigurasi
1. Di `backend-spring/pom.xml`, tambahkan:
   ```xml
   <dependency>
       <groupId>org.eclipse.paho</groupId>
       <artifactId>org.eclipse.paho.client.mqttv3</artifactId>
       <version>1.2.5</version>
   </dependency>
   ```
2. Di `backend-spring/src/main/resources/application.properties`, tambahkan:
   ```properties
   # ===================================================================
   # KONFIGURASI INTEGRASI DIORAMA IOT (MQTT & MODE SIMULASI)
   # ===================================================================
   spct.iot.mode=FULL_APP
   spct.iot.mqtt.enabled=true
   spct.iot.mqtt.broker=tcp://192.168.100.17:1883
   spct.iot.mqtt.base-topic=esp32/parkir/proyek4
   spct.iot.ultrasonic-threshold-cm=12.0
   spct.iot.servo-autoclose-ms=5000
   ```

### Tugas 2: Implementasi `IotDioramaService.java`
Bangun layanan terpusat dengan tanggung jawab berikut:

1. **Pemetaan Konstanta 4 Slot & 4 Gerbang Fisik:**
   * `DIORAMA_SLOTS = {"B1-01", "B1-02", "M1-01", "M1-02"}` (indeks `0..3` ↔ `us1..us4` ↔ LED `1..4`).
   * `DIORAMA_GATES = {"PG-IN-MOB", "PG-IN-MOT", "PG-OUT-MOB", "PG-OUT-MOT"}` (gate `1..4`).

2. **Manajemen Mode (`FULL_APP` ↔ `IOT_DIORAMA`):**
   * `switchMode(String modeBaru, Double thresholdCmOpsional)`:
     * Validasi nilai hanya `"FULL_APP"` atau `"IOT_DIORAMA"`.
     * Jika berpindah ke **`FULL_APP`**: panggil `bersihkanSlotFillerDiorama()` untuk mengembalikan seluruh slot non-fisik (`B1-03..B3-16` & `M1-03..M3-16`) yang `kendaraanAktif == null` dan berstatus `TERISI` kembali menjadi `KOSONG`, serta kosongkan `pendingExitSession`.
     * Jika berpindah ke **`IOT_DIORAMA`**: panggil `sinkronkanAutoFullDiorama()` dan `sinkronkanLedDanOledKeEsp32()`.

3. **Logika Auto-Full Diorama (Inti Demo Parkir Penuh):**
   * Hanya berjalan saat `modeAktif == "IOT_DIORAMA"`.
   * Untuk kategori **`MOBIL`** (slot fisik: `B1-01`, `B1-02`; slot filler: `B1-03..B1-16`, `B2-01..B2-16`, `B3-01..B3-16`):
     * Jika **`B1-02` berstatus `TERISI`** (dan `B1-01` berstatus `TERISI` atau `DIPESAN`) → tandai seluruh slot filler Mobil menjadi `StatusSlot.TERISI` (biarkan `kendaraanAktif = null` agar tidak mencemari laporan transaksi!) dan kirim perintah OLED ke Gate 1 (`PG-IN-MOB`):
       `{"oled":1,"line1":"PARKIR PENUH","line2":"MOBIL: 0/2","line3":"MOHON TUNGGU"}`.
     * Jika salah satu dari `B1-01` atau `B1-02` kembali berstatus `KOSONG` → kembalikan seluruh slot filler Mobil (`kendaraanAktif == null`) menjadi `StatusSlot.KOSONG` dan perbarui OLED Gate 1 (`MOBIL: X/2`, `TERTUTUP`).
   * Terapkan logika identik untuk kategori **`MOTOR`** (`M1-01`, `M1-02` → filler `M1-03..M3-16`, OLED Gate 2).

4. **Handler Telemetri Ultrasonik HC-SR04 (`esp32/parkir/proyek4/telemetry`):**
   * Parse JSON `us1_cm..us4_cm`, `us1_status..us4_status`, `s1_deg..s4_deg`, `led1..led4`, `uptime_s` untuk ditampilkan di `GET /api/iot/status`.
   * **Hanya saat `modeAktif == "IOT_DIORAMA"`:**
     * Evaluasi setiap sensor `i` (`0..3`): jika `status == "OK"` dan `jarakCm > 0`:
       * `terdeteksi = (jarakCm <= ultrasonicThresholdCm)`.
       * Terapkan **debounce 2 siklus berturut-turut** (~1 detik) agar tidak *false trigger* karena getaran/tangan lewat.
       * Jika status stabil berubah dibanding status terakhir (`KOSONG` ↔ `TERISI`):
         * Panggil `monitoringFisikService.prosesTelemetriSensor(DIORAMA_SLOTS[i], terdeteksi ? "TERISI" : "KOSONG")`!
         * Jalankan `sinkronkanAutoFullDiorama()` + `sinkronkanLedDanOledKeEsp32()`.

5. **Handler Event Push Button Fisik (`esp32/parkir/proyek4/event`):**
   * Dijalankan secara asinkron (`ExecutorService`) agar tidak memblokir thread callback MQTT Paho!
   * **Gate 1 (`MASUK MOBIL`) / Gate 2 (`MASUK MOTOR`):**
     1. Jika kapasitas kategori tersebut penuh (`BASEMENT_PENUH`) → kirim OLED `"PARKIR PENUH"` + servo tetap tutup + simpan `lastEntryEvent` berstatus `"BASEMENT_PENUH"`.
     2. Jika masih tersedia → panggil `deteksiPlatService.triggerAlprScan("MASUK", jenis, null, null, null)`.
     3. Jika `"SUKSES"`:
        * Kirim MQTT buka servo gate 1/2 (`{"servo":gate,"action":"BUKA","autoCloseMs":5000}`).
        * Kirim MQTT OLED gate 1/2 (`line1`: plat nomor, `line2`: `"SLOT: " + idSlot`, `line3`: `"SILAKAN MASUK"`).
        * Sinkronkan LED MKH (slot tujuan otomatis jadi **`KUNING`**).
        * Simpan `lastEntryEvent` (dengan `eventId` unik) agar Kiosk Masuk (`Peran 3`) menampilkan halaman alokasi & rute!
     4. Jika ditolak (`KENDARAAN_SUDAH_DI_DALAM`, `BASEMENT_PENUH`, `TIMEOUT`, `KAMERA_OFFLINE`, dll.):
        * Servo **tetap tertutup**, kirim OLED alasan singkat (`"PLAT SUDAH MASUK"` / `"PARKIR PENUH"` / `"SCAN GAGAL"`), dan simpan `lastEntryEvent` agar Kiosk ikut menampilkan error.
   * **Gate 3 (`KELUAR MOBIL`) / Gate 4 (`KELUAR MOTOR`):**
     1. Panggil pemindaian ALPR keluar (gunakan helper scan plat di `DeteksiPlatService` atau `triggerAlprScan` yang **hanya memvalidasi kecocokan plat & menghitung tagihan terlebih dahulu** tanpa langsung memotong saldo, kecuali *Grace Period* ≤ 10 menit!).
     2. **Jika plat tidak ditemukan di transaksi `BELUM_LUNAS` atau jenis kendaraan tidak cocok:**
        * Servo **tetap tertutup**, kirim OLED `"PLAT TIDAK COCOK"` / `"TIDAK DITEMUKAN"`.
     3. **Jika cocok & `GRACE_PERIOD_FREE` (≤ 10 menit):**
        * Selesaikan transaksi `GRACE_PERIOD_FREE`, bebaskan slot, bersihkan filler jika ada, kirim MQTT buka servo gate 3/4, OLED `"GRATIS - KELUAR"`, sinkronkan LED (`OFF`).
     4. **Jika cocok & ada tagihan (> 10 menit):**
        * Hitung tarif resmi via `transaksiPembayaranService.hitungTarif(durasiMenit)`.
        * Simpan ke `pendingExitSession` (`sessionId` unik, `active=true`, `gate`, `platNomor`, `jenisKendaraan`, `idSlot`, `waktuMasuk`, `durasiMenit`, `nominalTagihan`) agar **Kiosk Keluar (`Peran 3`) menampilkan UI Card Reader / QRIS**!
        * Kirim OLED gate 3/4: `line1`: plat nomor, `line2`: `"TARIF Rp" + nominal`, `line3`: `"BAYAR DI KIOSK"`.

6. **Konfirmasi Pembayaran Keluar dari Kiosk UI (`konfirmasiPembayaranKeluarDiorama`):**
   * Dipanggil oleh `POST /api/iot/confirm-exit-payment`.
   * Memproses pembayaran via `deteksiPlatService.prosesKendaraanKeluar(platNomor, saldoEwallet, durasiMenit, jenisKendaraan)` (atau `transaksiPembayaranService`).
   * Jika `"SUKSES"` (`LUNAS` / `GRACE_PERIOD_FREE`):
     * Tandai `pendingExitSession.active = false`.
     * Kirim MQTT **BUKA SERVO KELUAR** (`gate 3` untuk Mobil / `gate 4` untuk Motor, `autoCloseMs: 5000`).
     * Kirim OLED `"LUNAS - HATI2"`.
     * Panggil `sinkronkanAutoFullDiorama()` + `sinkronkanLedDanOledKeEsp32()` (slot kembali `OFF`, filler dibersihkan!).

7. **Sinkronisasi LED MKH Mutlak (Sesuai Kontrak `README.md` Bagian 3.3):**
   * Untuk setiap `slotId` di `{"B1-01", "B1-02", "M1-01", "M1-02"}`:
     * Cek apakah ada `LogOperasionalIoT` `BELUM_DITANGANI` pada slot tersebut (atau `statusSlot == ANOMALI`) → **`MERAH_KEDIP`**.
     * Else jika `statusSlot == TERISI` → **`HIJAU`**.
     * Else jika `statusSlot == DIPESAN` → **`KUNING`**.
     * Else (`KOSONG`) → **`OFF`**.
   * Kirim `{"leds":[l1, l2, l3, l4]}` ke `esp32/parkir/proyek4/cmd`.

### Tugas 3: Implementasi `IotDioramaController.java`
Sediakan seluruh endpoint persis sesuai kontrak di `README.md` Bagian 5:
* `GET /api/iot/status`
* `POST /api/iot/mode`
* `POST /api/iot/reset-diorama`
* `GET /api/iot/last-entry`
* `GET /api/iot/pending-exit`
* `POST /api/iot/confirm-exit-payment`
* `POST /api/iot/test/servo`
* `POST /api/iot/test/led`

### Tugas 4: Hook Ringan di Service Sistem Utama
* Injeksi `@Autowired(required = false) private IotDioramaService iotDioramaService;` pada `MonitoringFisikService`, `DeteksiPlatService`, dan `TransaksiPembayaranService` (gunakan `@Lazy` bila perlu untuk mencegah *circular dependency*!).
* Panggil `iotDioramaService.sinkronkanDariSistemUtama()` setelah slot berubah status atau transaksi keluar lunas, sehingga walaupun petugas meresolusi anomali dari Web Dashboard, LED **`MERAH_KEDIP`** di diorama langsung mati/pulih seketika!

---

## 4. Kriteria Selesai (*Definition of Done*)
- [ ] `.\mvnw.cmd clean compile` di `backend-spring` sukses tanpa error maupun *circular dependency*.
- [ ] Spring Boot tetap boot normal di port `8081` meskipun broker MQTT `192.168.100.17:1883` sedang mati.
- [ ] Uji `POST /api/iot/mode` (`IOT_DIORAMA` ↔ `FULL_APP`) sukses, dan mengisi slot ke-2 (`B1-02`) memicu auto-full `B1-03..B3-16`, lalu mengosongkannya otomatis membersihkan filler.
- [ ] Seluruh kode baru dilengkapi komentar per baris gaya `Modul_8/9/12`.
- [ ] Di-*commit* pada branch `back-end`, di-*merge* `--no-ff` ke `main`, dan disinkronkan sesuai [`.agents/rules/workflow.md`](file:///d:/Perangkat%20Lunak/Sistem-Parkir-Cerdas-Terintegrasi-IoT/.agents/rules/workflow.md).
