# PERAN 4 — Dashboard Web: Switch Mode Simulasi, Monitoring Telemetri IoT & CCTV Kamera HP

> **Instruksi Cepat untuk AI Agent Peran 4:**
> *"Baca file `Dokumentasi/Integrasi-IoT-Diorama/README.md`, `Dokumentasi/Integrasi-IoT-Diorama/04_Peran_4_Dashboard_Switch_dan_CCTV_Kamera_HP.md`, dan `.agents/rules/workflow.md`. Implementasikan tugas Peran 4 pada `frontend-web/` dengan dukungan tema gelap/cerah, i18n ID-EN lengkap, dan komentar per baris gaya `Modul_8/9/12`, tanpa mengubah file milik Peran 1, 2, atau 3."*

---

## 1. Identitas Peran & Batas Kepemilikan File
* **Rekomendasi Penanggung Jawab:** Ignatius Farrel Aditya Pratama (`245314037`) *(dapat disesuaikan)*
* **Branch Git Wajib:** `front-end` (ikuti 6 langkah SOP di [`.agents/rules/workflow.md`](file:///d:/Perangkat%20Lunak/Sistem-Parkir-Cerdas-Terintegrasi-IoT/.agents/rules/workflow.md))
* **File yang Dikerjakan (Kepemilikan Eksklusif Peran 4):**
  1. `frontend-web/src/components/IotControlPanel.jsx` *(BARU — panel switch mode `FULL_APP` ↔ `IOT_DIORAMA`, status MQTT, telemetri jarak 4 HC-SR04, indikator 4 LED MKH, threshold jarak, tombol uji servo, dan Reset Diorama)*
  2. `frontend-web/src/components/SlotCameraFeedCard.jsx` *(BARU — kartu Live CCTV Area Slot dari Kamera HP satu jaringan Wi-Fi)*
  3. `frontend-web/src/pages/DashboardPage.jsx` *(integrasi `IotControlPanel` dan `SlotCameraFeedCard` + penanda badge `IOT FISIK` pada 4 slot diorama `B1-01, B1-02, M1-01, M1-02` saat mode `IOT_DIORAMA`)*
  4. `frontend-web/src/pages/GateLivePage.jsx` *(integrasi panel **CCTV Area Slot (Kamera HP)** secara terpisah dan jelas di bawah/samping 4 feed **Kamera ALPR Laptop**)*
  5. `frontend-web/src/i18n/translations.js` *(tambah kunci terjemahan ID & EN untuk semua label baru)*
* **DILARANG mengubah:** file di `iot-hardware-integrated/`, `backend-spring/`, atau `frontend-kiosk/`.

---

## 2. Spesifikasi Tugas Teknis

### Tugas 1: Buat Komponen `IotControlPanel.jsx` (Switch Mode & Telemetri Diorama)
Komponen ini dipanggil di `DashboardPage.jsx` (Dashboard Petugas) dan melakukan *polling* `GET http://localhost:8081/api/iot/status` setiap 2 detik:
1. **Switch 2 Mode Simulasi (1-Klik):**
   * Tombol segmented switch yang jelas:
     * **`Simulasi Aplikasi Penuh (Full-App)`** → `POST /api/iot/mode` `{"mode": "FULL_APP"}`
     * **`Diorama Hardware IoT (4 Slot)`** → `POST /api/iot/mode` `{"mode": "IOT_DIORAMA"}`
   * Tampilkan status koneksi MQTT Broker (`TERHUBUNG` / `TERPUTUS`) beserta alamat broker (`192.168.100.17:1883`).
2. **Tampilan Live 4 Slot Fisik Diorama (Muncul penuh saat mode `IOT_DIORAMA`):**
   * 4 kartu mini untuk **`B1-01` (Mobil 1)**, **`B1-02` (Mobil 2)**, **`M1-01` (Motor 1)**, **`M1-02` (Motor 2)** yang menampilkan:
     * Pembacaan jarak sensor HC-SR04 real-time (misal `6.2 cm`).
     * Status slot di database (`KOSONG` / `DIPESAN` / `TERISI` / `ANOMALI`).
     * Indikator warna LED MKH fisik sesuai aturan tim:
       * `OFF` (abu-abu redup = Kosong)
       * `KUNING` (kuning menyala = Dipesan, kendaraan belum tiba)
       * `HIJAU` (hijau menyala = Terisi valid sesuai pesanan)
       * `MERAH_KEDIP` (merah berkedip = Anomali parkir)
   * Badge status **Auto-Full Diorama** (`MOBIL PENUH (2/2)` / `MOTOR PENUH (2/2)`) saat slot ke-2 terisi penuh.
3. **Kontrol Bantu Demonstrasi:**
   * Input ubah *threshold* jarak sensor HC-SR04 dalam `cm` (default `12 cm`) → kirim ke `POST /api/iot/mode`.
   * Tombol **Reset Diorama** (`POST /api/iot/reset-diorama`) untuk mengosongkan kembali 4 slot & slot filler sebelum mulai demo ulang.
   * Tombol uji cepat Servo Gerbang 1–4 (`POST /api/iot/test/servo`, collapsible/ringkas agar tidak memakan tempat).

### Tugas 2: Buat Komponen `SlotCameraFeedCard.jsx` (CCTV Monitoring Area Slot via Kamera HP)
Komponen khusus untuk memantau **4 slot fisik diorama menggunakan Kamera HP satu jaringan Wi-Fi**, terpisah jelas dari **Kamera ALPR Laptop** di gerbang:
1. **Konfigurasi URL Kamera HP (tersimpan di `localStorage` key `spct_slot_cam_url`):**
   * Tombol **"Atur IP Kamera HP"** membuka modal dengan:
     * Input URL stream MJPEG HP (misal `http://192.168.100.25:8080/video`).
     * Tombol preset cepat untuk memudahkan tim saat demo:
       * **IP Webcam (Android):** `http://<IP-HP>:8080/video`
       * **DroidCam:** `http://<IP-HP>:4747/video`
     * Petunjuk 1 baris: *"Pastikan HP & Laptop terhubung di Wi-Fi yang sama (misal Kost Pandawa)."*
2. **Tampilan Live Video Feed Kamera HP:**
   * Jika URL terisi dan berhasil dimuat: render `<img src={`${slotCamUrl}?v=${version}`} className="w-full h-full object-cover" />` dengan lencana **`● LIVE CCTV HP — AREA 4 SLOT DIORAMA`**, tombol **Refresh Stream**, dan tombol **Perbesar (Fullscreen Modal)**.
   * Jika URL belum diisi atau stream gagal (`onError`): tampilkan placeholder rapi *"Kamera HP Belum Terhubung — Klik Atur IP Kamera HP"* (tidak pernah menampilkan ikon gambar pecah!).

### Tugas 3: Integrasi di `DashboardPage.jsx` & `GateLivePage.jsx`
1. Di **`DashboardPage.jsx`**:
   * Pasang `IotControlPanel` di posisi strategis agar petugas langsung dapat mengganti mode `FULL_APP` ↔ `IOT_DIORAMA` dan melihat telemetri 4 HC-SR04.
   * Saat `iotMode === 'IOT_DIORAMA'`, tambahkan penanda kecil (misal badge/ring `IOT`) pada 4 slot fisik (`B1-01`, `B1-02`, `M1-01`, `M1-02`) pada peta slot agar penonton demo langsung tahu slot mana yang terhubung ke sensor HC-SR04 fisik.
   * Tampilkan tombol/panel akses cepat ke `SlotCameraFeedCard` (CCTV Kamera HP) agar petugas bisa melihat visual diorama sambil memantau peta slot digital.
2. Di **`GateLivePage.jsx`**:
   * Pertahankan 4 kartu **Kamera ALPR Gerbang (Kamera Laptop)** yang sudah ada.
   * Tambahkan bagian khusus **"Monitoring Area Slot — CCTV Kamera HP"** yang merender `SlotCameraFeedCard` di bawah grid 4 kamera gerbang (di atas Activity Stream), sehingga perbedaan antara **Kamera ALPR Laptop (gerbang)** dan **Kamera HP (area slot)** terlihat sangat jelas saat presentasi!

### Tugas 4: Konsistensi i18n (`translations.js`) & Tema Gelap/Cerah
* Daftarkan seluruh teks antarmuka baru pada objek `id` dan `en` di `frontend-web/src/i18n/translations.js` dengan prefix `iot.*` dan `slotCam.*`.
* Pastikan seluruh warna menggunakan token CSS tema (`bg-surface-container`, `text-on-surface`, `border-outline-variant`, dll.) agar tetap terbaca tajam pada mode gelap maupun mode cerah.

---

## 4. Kriteria Selesai (*Definition of Done*)
- [ ] `npm run build` di `frontend-web` sukses tanpa error.
- [ ] Switch `FULL_APP` ↔ `IOT_DIORAMA` di UI berjalan lancar dan sinkron dengan `GET /api/iot/status`.
- [ ] `SlotCameraFeedCard` berhasil menampilkan stream MJPEG dari HP (IP Webcam/DroidCam) dan menyimpan URL ke `localStorage` (`spct_slot_cam_url`).
- [ ] Tampilan responsif pada mode gelap & cerah serta 100% terjemahan ID & EN bekerja.
- [ ] Seluruh kode baru dilengkapi komentar per baris gaya `Modul_8/9/12`.
- [ ] Di-*commit* pada branch `front-end`, di-*merge* `--no-ff` ke `main`, dan disinkronkan sesuai [`.agents/rules/workflow.md`](file:///d:/Perangkat%20Lunak/Sistem-Parkir-Cerdas-Terintegrasi-IoT/.agents/rules/workflow.md).
