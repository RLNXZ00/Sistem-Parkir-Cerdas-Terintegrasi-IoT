# PERAN 3 — Kiosk Gerbang Masuk & Keluar Terintegrasi Hardware IoT + Pembayaran UI

> **Instruksi Cepat untuk AI Agent Peran 3:**
> *"Baca file `Dokumentasi/Integrasi-IoT-Diorama/README.md`, `Dokumentasi/Integrasi-IoT-Diorama/03_Peran_3_Frontend_Kiosk_dan_Pembayaran_UI.md`, dan `.agents/rules/workflow.md`. Implementasikan tugas Peran 3 pada `frontend-kiosk/` dengan komentar per baris gaya `Modul_8/9/12`, tanpa mengubah file milik Peran 1, 2, atau 4."*

---

## 1. Identitas Peran & Batas Kepemilikan File
* **Rekomendasi Penanggung Jawab:** Bintang Adistya Saputra (`245314039`) *(dapat disesuaikan)*
* **Branch Git Wajib:** `front-end-kiosk` (ikuti 6 langkah SOP di [`.agents/rules/workflow.md`](file:///d:/Perangkat%20Lunak/Sistem-Parkir-Cerdas-Terintegrasi-IoT/.agents/rules/workflow.md))
* **File yang Dikerjakan (Kepemilikan Eksklusif Peran 3):**
  1. `frontend-kiosk/src/components/IotModeBanner.jsx` *(BARU — lencana indikator mode `FULL_APP` vs `IOT_DIORAMA` & status koneksi MQTT di sudut atas layar Kiosk)*
  2. `frontend-kiosk/src/pages/ScanPage.jsx` *(sinkronisasi otomatis event tombol masuk fisik dari `/api/iot/last-entry`)*
  3. `frontend-kiosk/src/pages/ExitScanPage.jsx` *(sinkronisasi otomatis sesi keluar fisik dari `/api/iot/pending-exit` + UI demonstrasi pembayaran **Card Reader / E-Toll & QRIS** via `POST /api/iot/confirm-exit-payment`)*
  4. `frontend-kiosk/src/pages/NavigationPage.jsx` *(deteksi otomatis kendaraan tiba dari sensor HC-SR04 fisik saat mode `IOT_DIORAMA`)*
  5. `frontend-kiosk/src/pages/AllocatingSlotPage.jsx` *(penyesuaian tampilan jika dipicu dari tombol fisik diorama)*
* **DILARANG mengubah:** file di `iot-hardware-integrated/`, `backend-spring/`, atau `frontend-web/`.

---

## 2. Prinsip Dual-Mode pada Kiosk
* **Saat Mode `FULL_APP` (Simulasi Aplikasi Penuh):**
  * Seluruh tombol simulasi Kiosk (Kamera ALPR Laptop, Plat Acak, simulasi sensor virtual di `NavigationPage`, dan simulasi exit di `ExitScanPage`) **tetap berfungsi 100% seperti semula**.
* **Saat Mode `IOT_DIORAMA` (Terintegrasi Perangkat Fisik ESP32):**
  * Kiosk tetap menampilkan UI futuristik yang sama, tetapi **otomatis bereaksi** saat pengendara menekan **Push Button fisik** pada diorama ESP32, dan bertindak sebagai **layar interaksi pembayaran (Card Reader / E-Toll / QRIS)** untuk membuka palang servo keluar!

---

## 3. Spesifikasi Tugas Teknis

### Tugas 1: Buat Komponen `IotModeBanner.jsx`
* Memanggil `GET /api/iot/status` setiap 5 detik.
* Jika `mode === 'IOT_DIORAMA'`:
  * Tampilkan badge ringkas bergaya *glassmorphism* di header Kiosk:
    * `MODE DIORAMA IOT` + titik status hijau (`MQTT TERHUBUNG`) atau merah (`MQTT TERPUTUS`).
    * Jika `fullMobil` (pada gerbang mobil) atau `fullMotor` (pada gerbang motor) bernilai `true`, tampilkan banner peringatan jelas **`PARKIR PENUH (0/2 SLOT TERSEDIA)`**.
* Jika `mode === 'FULL_APP'`, tampilkan badge halus `MODE SIMULASI APLIKASI` (atau tidak mengganggu layout).

### Tugas 2: Integrasi Event Masuk Fisik pada `ScanPage.jsx`
1. Saat `iotMode === 'IOT_DIORAMA'`, lakukan *polling* ringan `GET /api/iot/last-entry` setiap `1500 ms`.
2. Simpan `lastHandledEventId` di `useRef` (inisialisasi dengan `eventId` awal saat halaman dibuka agar event lama tidak memicu navigasi ulang!).
3. Ketika muncul `eventId` baru yang sesuai dengan `jenis` gerbang Kiosk aktif (`MOBIL` / `MOTOR`):
   * Jika `status === 'SUKSES'`:
     * Otomatis panggil `navigate('/allocating', { state: { platNomor, jenisKendaraan, slotDialokasikan, slotData: { idSlotDialokasikan: slotDialokasikan, urutan: jalurRuteGraf }, fromIotButton: true } })`.
   * Jika `status === 'BASEMENT_PENUH'`, `'KENDARAAN_SUDAH_DI_DALAM'`, `'TIMEOUT'`, atau error lainnya:
     * Tampilkan pesan penolakan dari backend (`pesan`) langsung di kotak peringatan merah `ScanPage` tanpa membuka alokasi!

### Tugas 3: Integrasi Event Keluar Fisik & Demonstrasi Pembayaran UI pada `ExitScanPage.jsx`
1. Saat `iotMode === 'IOT_DIORAMA'`, lakukan *polling* `GET /api/iot/pending-exit` setiap `1500 ms`.
2. Ketika `pendingExit.active === true` (dan sesuai kategori gerbang `MOBIL`/`MOTOR`):
   * Tampilkan **Modal / Panel Pembayaran Interaktif Kiosk Keluar** dengan informasi real-time dari backend:
     * Plat Nomor (`pendingExit.platNomor`) & Slot (`pendingExit.idSlot`)
     * Waktu Masuk & Durasi Parkir (`pendingExit.durasiMenit` menit)
     * Nominal Tagihan Resmi (`Rp ...` dari `pendingExit.nominalTagihan`)
   * Sediakan **2 Tab/Tombol Demonstrasi Metode Pembayaran**:
     1. **Card Reader / E-Toll (`ETOLL_MANDIRI`):** Input/preset saldo kartu e-Toll (misal Rp 50.000 untuk sukses, Rp 2.000 untuk demo `SALDO_KURANG`) + tombol **"Tap Kartu E-Toll"**.
     2. **QRIS Nirkontak (`QRIS`):** Visual kode QR pembayaran dinamis + tombol **"Konfirmasi Bayar QRIS"**.
   * Saat tombol bayar diklik:
     * Panggil `POST /api/iot/confirm-exit-payment` dengan `{ sessionId, metodePembayaran, saldoEwallet }`.
     * Jika respons `status === 'SUKSES'` (`servoOpened: true`) → navigasi ke `/exit/success` menampilkan pesan *"Pembayaran Lunas — Palang Servo Gerbang Keluar Terbuka!"*.
     * Jika respons `status === 'SALDO_KURANG'` → navigasi ke `/exit/failed` (atau tampilkan peringatan saldo kurang agar pengguna bisa coba metode QRIS / kartu lain; servo fisik tetap tertutup!).
3. Tetap pertahankan alur exit manual / `trigger-scan` lama agar tetap jalan mulus saat mode `FULL_APP`.

### Tugas 4: Sinkronisasi Sensor Ultrasonik Fisik pada `NavigationPage.jsx`
* Saat `iotMode === 'IOT_DIORAMA'`:
  * Tampilkan keterangan di bawah peta rute: *"Menunggu sensor ultrasonik fisik mendeteksi kendaraan di slot tujuan..."*.
  * Karena `NavigationPage.jsx` sudah memantau status slot (atau *polling* `GET /api/monitoring/slots` tiap 2 detik), begitu sensor HC-SR04 fisik memicu status slot tujuan berubah dari `DIPESAN` → `TERISI`, otomatis tampilkan konfirmasi *"Kendaraan Tiba di Slot (Sensor IoT Terkonfirmasi)!"* dan kembali ke `ScanPage` setelah jeda singkat (sehingga Kiosk siap menerima kendaraan ke-2!).

---

## 4. Kriteria Selesai (*Definition of Done*)
- [ ] `npm run build` di `frontend-kiosk` sukses tanpa error/warning fatal.
- [ ] Mode `FULL_APP` tetap berjalan 100% normal tanpa regresi.
- [ ] Mode `IOT_DIORAMA` otomatis menampilkan alokasi rute saat `GET /api/iot/last-entry` berubah dan memunculkan UI pembayaran Card Reader / QRIS saat `GET /api/iot/pending-exit` aktif.
- [ ] Seluruh kode baru dilengkapi komentar per baris gaya `Modul_8/9/12`.
- [ ] Di-*commit* pada branch `front-end-kiosk`, di-*merge* `--no-ff` ke `main`, dan disinkronkan sesuai [`.agents/rules/workflow.md`](file:///d:/Perangkat%20Lunak/Sistem-Parkir-Cerdas-Terintegrasi-IoT/.agents/rules/workflow.md).
