<div align="center">

# SPCT AIoT
### **Sistem Parkir Cerdas Terintegrasi Berbasis AIoT (Edge AI & IoT Controller)**

[![Spring Boot](https://img.shields.io/badge/Backend-Spring%20Boot%203.2-10B981?style=flat-square&logo=springboot&logoColor=white)](https://spring.io/projects/spring-boot)
[![React + Vite](https://img.shields.io/badge/Frontend-React%2019%20%2B%20Vite%208-0EA5E9?style=flat-square&logo=react&logoColor=white)](https://react.dev/)
[![Edge AI](https://img.shields.io/badge/Edge%20AI-YOLOv11s%20%2B%20TrOCR-F59E0B?style=flat-square&logo=pytorch&logoColor=white)](https://github.com/ultralytics/ultralytics)
[![IoT Controller](https://img.shields.io/badge/IoT-ESP32%20%2B%20MQTT-6366F1?style=flat-square&logo=espressif&logoColor=white)](#integrasi-hardware-diorama-iot)
[![PostgreSQL](https://img.shields.io/badge/Database-PostgreSQL-336791?style=flat-square&logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![Payment](https://img.shields.io/badge/Payment-Midtrans%20QRIS%20%26%20E--Money-14B8A6?style=flat-square)](#fitur-utama)

</div>

---

## Ringkasan Sistem

**SPCT AIoT** (*Sistem Parkir Cerdas Terintegrasi Berbasis AIoT*) adalah platform otomasi manajemen parkir ruang tertutup (*basement* bertingkat) tanpa karcis fisik (*paperless*) untuk fasilitas publik berkepadatan tinggi seperti rumah sakit dan pusat perbelanjaan.

Sistem ini memadukan **Edge AI Computer Vision** (deteksi dan pembacaan plat nomor otomatis langsung pada node kamera/GPU), **IoT Controller ESP32** berbasis protokol **MQTT** (sensor ultrasonik, indikator LED slot, palang servo, dan layar OLED gerbang), serta **Server Pusat Java Spring Boot** yang melayani aplikasi **Kiosk Terminal** dan **Dashboard Command Center** berbasis peran (*Petugas* & *Manajer*) secara *real-time*.

Sistem mendukung dua mode operasi yang dapat dialihkan tanpa mengubah kode:
- **`FULL_APP` (Mode Simulasi Penuh):** Mengoperasikan kapasitas gedung penuh **96 slot** (3 lantai × 16 slot Mobil + 16 slot Motor) tanpa ketergantungan perangkat keras fisik.
- **`IOT_DIORAMA` (Mode Hardware Diorama 4 Slot):** Terhubung penuh dengan diorama fisik ESP32 (**4 slot aktif**: `B1-01`, `B1-02`, `M1-01`, `M1-02`, serta *auto-filler* otomatis pada slot sisanya) lengkap dengan 4 gerbang tombol/servo/OLED.

---

## Latar Belakang & Permasalahan

Dikembangkan melalui analisis kerangka kerja **PIECES**, SPCT AIoT menyelesaikan lima kendala utama parkir konvensional di ruang tertutup:

1. **Pemborosan Waktu & BBM:** Pengendara kerap berputar lama di *basement* hanya untuk mencari slot kosong.
2. **Akumulasi Emisi Gas Buang (CO₂):** Durasi pencarian parkir yang panjang meningkatkan emisi CO₂ dan partikel berbahaya di ruang tertutup.
3. **Limbah Karcis Fisik:** Penggunaan tiket kertas/termal menimbulkan biaya perawatan printer, limbah berkala, dan risiko denda kehilangan karcis.
4. **Minimnya Visibilitas Okupansi & Salah Parkir:** Pengelola kesulitan mendeteksi sebaran okupansi per lantai maupun kendaraan yang menyerobot slot tanpa alokasi (*anomali*).
5. **Antrean di Gerbang Keluar:** Verifikasi manual dan pembayaran tunai memperlambat arus keluar kendaraan pada jam sibuk.

---

## Arsitektur Sistem AIoT

SPCT AIoT menerapkan arsitektur terdistribusi **Edge AI + Central Server + IoT Controller** pada jaringan lokal (LAN/Wi-Fi). Inferensi model Deep Learning (`YOLOv11s` + `TrOCR`) dieksekusi di sisi **Edge Node** (laptop/PC gerbang ber-GPU) agar latensi pemindaian rendah dan Server Pusat tidak memerlukan GPU.

```mermaid
flowchart TB
    subgraph EDGE["Node Edge AI — Gerbang Kamera (Port 5001)"]
        CAM["Kamera Gerbang Masuk / Keluar"] --> ALPR["Python Microservice ALPR (YOLOv11s + TrOCR + Regex TNKB)"]
    end

    subgraph IOT["Node IoT Controller — Diorama Fisik ESP32"]
        BTN["4x Push Button Gerbang"] --> ESP["ESP32 DevKit Firmware (Pub/Sub MQTT)"]
        US["4x Sensor Ultrasonik HC-SR04"] --> ESP
        ESP --> SR["2x SN74HC595N (12 LED MKH Slot)"]
        ESP --> SERVO["4x Motor Servo Palang Gerbang"]
        ESP --> OLED["4x OLED SSD1306 via TCA9548A (Status & QRIS)"]
    end

    subgraph SERVER["Node Server Pusat — Spring Boot (Port 8081)"]
        MQTT["Broker MQTT Mosquitto (0.0.0.0:1883)"]
        API["Spring Boot REST API & WebSocket STOMP"]
        ENGINE["Alokasi Slot, Graf Navigasi A*, Deteksi Anomali & Eco-Metrics"]
        PAY["Payment Engine (Midtrans Sandbox QRIS, Scan HP /p/{code}, E-Money)"]
        REPORT["Generator Laporan Resmi (OpenPDF + JFreeChart & Apache POI)"]
        DB[("PostgreSQL (db_spct_iot)")]

        MQTT <-->|"esp32/parkir/proyek4/{event,telemetry,cmd}"| API
        API <--> ENGINE
        API <--> PAY
        API <--> REPORT
        API <--> DB
    end

    subgraph CLIENT["Node Antarmuka Klien (LAN)"]
        KIOSK["Aplikasi Kiosk Masuk & Keluar (React + Vite — Port 5174)"]
        WEB["Dashboard Web Petugas & Manajer (React + Vite — HTTPS Port 5173)"]
        PHONE["Kamera HP & Halaman Bayar Mobile (/p/{code})"]
    end

    ALPR <-->|"REST /api/alpr/scan & MJPEG Stream"| API
    ESP <-->|"MQTT TCP 1883"| MQTT
    PAY <-->|"Midtrans Core API Sandbox"| MIDTRANS["Midtrans Payment Gateway"]
    API <-->|"REST + WebSocket"| KIOSK
    API <-->|"REST + WebSocket"| WEB
    PHONE <-->|"HTTPS / HTTP LAN"| API
```

---

## Fitur Utama

### 1. Edge AI ALPR 2-Tahap (`YOLOv11s` + `TrOCR`)
- Deteksi *bounding box* plat nomor dengan **YOLOv11s** diikuti ekstraksi karakter menggunakan **TrOCR** (*VisionEncoderDecoder*) serta *post-processing* Regex format TNKB Indonesia.
- Mendukung *hot-standby camera* dengan akselerasi CUDA GPU (dan *fallback* CPU), pembekuan frame hasil tangkapan (*freeze-on-capture*), serta siaran langsung MJPEG untuk Kiosk dan Dashboard Petugas.

### 2. Alokasi Slot Cerdas & Navigasi Graf A*
- Pemetaan gedung **3 lantai × 32 slot (16 Mobil + 16 Motor per lantai = 96 slot)** dengan tata letak kolom berpasangan (*baris atas nomor ganjil, baris bawah nomor genap*) dan urutan alokasi berurutan (`B1-01`, `B1-02`, `B1-03`, ...).
- Algoritma **A\*** menentukan petak kosong terdekat dari gerbang masuk dan menampilkan rute visual interaktif pada terminal Kiosk.

### 3. Kontrol & Telemetri Diorama IoT Real-Time
- Pembacaan jarak 4 sensor ultrasonik **HC-SR04** tiap 500 ms dengan ambang deteksi (*threshold*) yang dapat dikalibrasi langsung tanpa *flash* ulang ESP32.
- Kendali 12 LED indikator slot **MKH** melalui 2× IC Shift Register **SN74HC595N**:
  - `OFF` — Slot kosong.
  - `KUNING` — Slot sedang dipesan (*reserved*) oleh kendaraan yang baru masuk.
  - `HIJAU` — Kendaraan terparkir valid sesuai alokasi.
  - `MERAH_KEDIP` — Anomali (kendaraan masuk tanpa alokasi atau salah petak).
- Kendali 4 palang servo dengan penutupan otomatis (*auto-close*) dan pembaruan 4 layar **OLED SSD1306** (status kapasitas slot, sambutan gerbang, hingga bitmap QR Code pembayaran).

### 4. Deteksi Anomali & Verifikasi Visual Petugas
- Mendeteksi ketidaksesuaian antara status sensor fisik dan reservasi sistem untuk mencegah efek domino alokasi.
- Pada modal kamera slot di Live Dashboard, slot berstatus anomali menyediakan aksi cepat **Tangani →** yang langsung membuka halaman **Log Anomali** pada daftar kejadian belum ditangani.

### 5. Pembayaran Nirkontak Terintegrasi (QRIS & E-Money)
- **QRIS Midtrans Sandbox & Scan HP Lokal:** Pembangkitan QR Code standar ISO/IEC 18004 (Google ZXing) yang ditampilkan serentak di **Kiosk Keluar**, **Dashboard Petugas**, dan **OLED Gerbang Keluar ESP32**. Mendukung *auto-settlement* Midtrans Sandbox maupun pembayaran mobile instan via `/p/{code}` di jaringan Wi-Fi lokal.
- **E-Money (Tap Kartu):** Simulasi tap kartu nirkontak dengan pengecekan saldo otomatis serta umpan balik layar Kiosk penuh (`TRANSAKSI BERHASIL` atau `TRANSAKSI GAGAL · SALDO TIDAK MENCUKUPI`).
- **Grace Period:** Pembebasan tarif otomatis (*drop-off*) untuk durasi parkir di bawah 10 menit.

### 6. Command Center Berbasis Peran (RBAC) & Pelaporan Resmi
- **Petugas Lapangan:** Live Denah 96 slot per lantai, Monitor 4 Gerbang & streaming kamera HP, Kartu Konfirmasi Pembayaran QRIS, dan Penanganan Log Anomali.
- **Manajer:** Ringkasan pendapatan (*Revenue Tracker*), okupansi fisik gedung riil (berbasis kapasitas 96 slot), kalkulator reduksi emisi karbon CO₂ (*Eco-Metrics*), serta ekspor laporan resmi **PDF** (lengkap dengan grafik **JFreeChart**) dan **Excel (`.xlsx`)**.

### 7. Sistem Desain Modern & Kinerja Teruji
- Antarmuka *dual-theme* (**Dark Mode** & **Light Mode**) dengan kontras memenuhi **WCAG 2.1 AA**, dukungan dwibahasa (**Indonesia / English**), dan hierarki tipografi semantik (*sans-serif* untuk navigasi/label manusia, *monospace* khusus kode slot, plat nomor, metrik tabular, dan log teknis).
- Teroptimasi *route-level code splitting* dan kompresi aset dengan skor audit Lighthouse produksi:
  - `frontend-web`: **Performance 99 · Accessibility 100 · Best Practices 100 · SEO 100**
  - `frontend-kiosk`: **Performance 100 · Accessibility 100 · Best Practices 96 · SEO 100**

---

## Integrasi Hardware Diorama IoT

Firmware [`iot-hardware-integrated/spct_diorama_esp32.ino`](iot-hardware-integrated/spct_diorama_esp32.ino) memetakan seluruh komponen fisik pada mode `IOT_DIORAMA` sebagai berikut:

### Pemetaan 4 Slot Fisik (HC-SR04 & LED MKH 74HC595N)

| Indeks Hardware | Kode Slot DB | Zona Kendaraan | Keterangan Mode `IOT_DIORAMA` |
| :---: | :---: | :---: | :--- |
| Slot 1 (`US1` / `LED1`) | `M1-02` | Motor | Auto-full otomatis `M1-03` s.d. `M3-16` |
| Slot 2 (`US2` / `LED2`) | `M1-01` | Motor | Slot fisik prioritas pertama Motor |
| Slot 3 (`US3` / `LED3`) | `B1-02` | Mobil | Auto-full otomatis `B1-03` s.d. `B3-16` |
| Slot 4 (`US4` / `LED4`) | `B1-01` | Mobil | Slot fisik prioritas pertama Mobil |

### Pemetaan 4 Gerbang Fisik (Push Button, Servo & OLED Multiplexer)

| Gerbang | ID Kamera / Gate | Fungsi | Push Button | Servo Palang | OLED Kanal (TCA9548A) |
| :---: | :---: | :--- | :---: | :---: | :---: |
| Gate 1 | `PG-IN-MOB` | Gerbang Masuk Mobil | GPIO 2 | GPIO 25 | Kanal 0 |
| Gate 2 | `PG-IN-MOT` | Gerbang Masuk Motor | GPIO 16 | GPIO 13 | Kanal 1 |
| Gate 3 | `PG-OUT-MOB` | Gerbang Keluar Mobil | GPIO 32 | GPIO 27 | Kanal 2 |
| Gate 4 | `PG-OUT-MOT` | Gerbang Keluar Motor | GPIO 4 | GPIO 14 | Kanal 3 |

---

## Tumpukan Teknologi

| Lapisan | Teknologi & Pustaka | Peran Utama |
| :--- | :--- | :--- |
| **Server Pusat (Backend)** | Java 17+, Spring Boot 3.2.3, Spring Data JPA, Spring WebSocket | REST API, logika bisnis, RBAC, alokasi graf A*, manajemen transaksi & anomali |
| **Basis Data** | PostgreSQL (`db_spct_iot`) | Penyimpanan relasional ter-normalisasi (slot, kendaraan, transaksi, pengguna, log IoT) |
| **Edge AI (ALPR)** | Python 3.10+, PyTorch, Ultralytics YOLOv11s, Hugging Face TrOCR, OpenCV | Deteksi plat nomor & OCR TNKB Indonesia secara lokal di node kamera/GPU |
| **IoT & Telemetry** | ESP32, Eclipse Mosquitto MQTT (`1883`), Eclipse Paho MQTT v3 (`1.2.5`) | Komunikasi Pub/Sub *real-time* sensor HC-SR04, LED 74HC595N, servo, dan OLED |
| **Pembayaran & QR** | Midtrans Sandbox Core API, Google ZXing (`3.5.3`) | Pembayaran QRIS *auto-settlement*, halaman bayar mobile `/p/{code}`, dan bitmap QR OLED |
| **Pelaporan** | OpenPDF (`1.3.39`), JFreeChart (`1.5.4`), Apache POI (`5.2.5`) | Ekspor dokumen laporan audit pendapatan & dampak lingkungan (PDF & XLSX) |
| **Frontend Web** | React 19, Vite 8, Tailwind CSS 3.4, React Router 7, Chart.js 4.5, Lucide React | Command Center Petugas & Manajer (HTTPS LAN port `5173`) |
| **Frontend Kiosk** | React 19, Vite 8, Tailwind CSS 3.4, React Router 7, Lucide React | Terminal layar penuh Gerbang Masuk, Navigasi A*, & Gerbang Keluar (port `5174`) |

---

## Struktur Repositori

```text
SPCT-AIoT/
├── alpr/                                # Edge AI Microservice Python (Port 5001)
│   ├── alpr_microservice.py             # Server HTTP + pipeline YOLOv11s & TrOCR + MJPEG stream
│   ├── alpr_config.json                 # Konfigurasi kamera, confidence threshold & model
│   ├── jalankan_microservice_alpr.bat   # Launcher Edge ALPR (otomatis aktivasi Conda/Python)
│   ├── Plate Detector Weight/           # Bobot model detektor plat YOLOv11s
│   ├── OCR Extraction Text Weight EXP 2/# Bobot model ekstraksi teks TrOCR terlatih
│   └── requirements.txt                 # Dependensi Python Edge AI
├── backend-spring/                      # Server Pusat Java Spring Boot (Port 8081)
│   ├── pom.xml                          # Manajemen dependensi Maven
│   └── src/main/
│       ├── java/com/spct/               # Controller, Service, Repository, Model, DTO & Config
│       └── resources/
│           ├── application.properties   # Konfigurasi DB, ALPR URL, MQTT Broker & Payment
│           └── static/terminal-payment.html # Monitor QRIS & pratinjau OLED gerbang keluar
├── frontend-web/                        # Dashboard Web Petugas & Manajer (HTTPS Port 5173)
├── frontend-kiosk/                      # Terminal Kiosk Masuk & Keluar (HTTP Port 5174)
├── iot-hardware-integrated/             # Firmware & Utilitas Diorama Fisik ESP32
│   ├── spct_diorama_esp32.ino           # Firmware utama ESP32 (MQTT Pub/Sub 4 Slot & 4 Gate)
│   ├── switch_mode.bat                  # CLI pemindah mode (FULL_APP / IOT_DIORAMA / reset / status)
│   ├── monitor_diorama.html             # Panel diagnostik sensor ultrasonik & kontrol LED/Servo
│   ├── terminal_payment.html            # Salinan standalone monitor pembayaran QRIS & OLED
│   ├── README_DIORAMA_IOT.md            # Dokumentasi teknis rinci wiring & integrasi diorama
│   └── uji-komponen/                    # Utilitas uji komponen ESP32 mandiri
├── Dokumentasi/                         # Panduan teknis Backend, Frontend, IoT, LAN & Presentasi
├── mulai_server_pusat.bat               # Launcher 1-klik Server Pusat (MQTT + Backend + Web + Kiosk)
├── hentikan_server_pusat.bat            # Penghenti 1-klik seluruh layanan & penutup tab terminal
└── README.md                            # Dokumentasi utama repositori SPCT AIoT
```

---

## Panduan Menjalankan Sistem

### Prasyarat Lingkungan
- **Java JDK 17+** (disarankan JDK 17 atau 21+)
- **Node.js 20+** & **npm**
- **PostgreSQL 14+** dengan database bernama `db_spct_iot`
- **Python 3.10+** (Miniconda/PyTorch CUDA disarankan pada laptop/PC Edge ALPR)
- **Eclipse Mosquitto** *(opsional, diperlukan untuk mode `IOT_DIORAMA` dengan ESP32 fisik)*

### 1. Clone Repositori & Konfigurasi Awal

```bash
git clone https://github.com/RLNXZ00/SPCT-AIoT.git
cd SPCT-AIoT
```

Sesuaikan parameter pada [`backend-spring/src/main/resources/application.properties`](backend-spring/src/main/resources/application.properties):
- `spring.datasource.url`, `username`, dan `password` menuju PostgreSQL lokal/LAN Anda.
- `alpr.microservice.url` mengarah ke alamat IP laptop Edge ALPR (mis. `http://192.168.x.x:5001` atau `http://localhost:5001`).
- `spct.iot.mqtt.broker` mengarah ke alamat IP Wi-Fi broker Mosquitto Anda (mis. `tcp://192.168.x.x:1883`).
- *(Opsional)* Buat berkas lokal `backend-spring/src/main/resources/application-midtrans.properties` (diabaikan oleh Git) untuk menyimpan `spct.payment.midtrans.server-key` dan `client-key` Sandbox Midtrans Anda.

Install dependensi antarmuka untuk pertama kali:

```bash
cd frontend-web && npm install && cd ..
cd frontend-kiosk && npm install && cd ..
```

### 2. Menyalakan Server Pusat (1-Klik Windows)

Jalankan [`mulai_server_pusat.bat`](mulai_server_pusat.bat) (disarankan *Klik Kanan → Run as Administrator*). Skrip ini secara otomatis membersihkan port lama dan meluncurkan:

| Layanan | Alamat Akses LAN |
| :--- | :--- |
| **Dashboard Web (Petugas & Manajer)** | `https://<IP-SERVER>:5173/` |
| **Kiosk Gerbang Masuk** | `http://<IP-SERVER>:5174/` |
| **Kiosk Gerbang Keluar** | `http://<IP-SERVER>:5174/exit` |
| **Backend REST API & Monitor QRIS** | `http://<IP-SERVER>:8081/` · `/terminal-payment.html` |
| **Broker MQTT (ESP32)** | `<IP-SERVER>:1883` |

Untuk mematikan seluruh layanan dan menutup seluruh tab terminal otomatis, jalankan [`hentikan_server_pusat.bat`](hentikan_server_pusat.bat).

### 3. Menyalakan Edge AI ALPR (Laptop GPU / Node Kamera)

Pada laptop/PC yang terhubung dengan kamera gerbang, jalankan:

```bash
cd alpr
jalankan_microservice_alpr.bat
```

Layanan Edge ALPR aktif di port `5001` dan dapat diuji melalui `GET http://<IP-EDGE>:5001/health`.

### 4. Beralih Mode Simulasi (`FULL_APP` ↔ `IOT_DIORAMA`)

```powershell
# Beralih ke Mode Diorama IoT 4 Slot dan reset bersih
.\iot-hardware-integrated\switch_mode.bat iot
.\iot-hardware-integrated\switch_mode.bat reset

# Kembali ke Mode Aplikasi Penuh 96 Slot (tanpa hardware)
.\iot-hardware-integrated\switch_mode.bat full

# Cek status mode, koneksi MQTT, dan jarak 4 sensor HC-SR04
.\iot-hardware-integrated\switch_mode.bat status
```

Untuk diagnostik visual sensor ultrasonik, kalibrasi *threshold*, serta uji manual LED/servo, buka [`iot-hardware-integrated/monitor_diorama.html`](iot-hardware-integrated/monitor_diorama.html) di browser.

---

## Status Implementasi

- [x] Perancangan Rekayasa Perangkat Lunak (PIECES, UML, ERD 3NF, Arsitektur AIoT)
- [x] Pelatihan & Deployment Edge AI Microservice (`YOLOv11s` + `TrOCR` + Regex TNKB)
- [x] Backend Central Server Java Spring Boot (REST API, WebSocket STOMP, RBAC, PostgreSQL)
- [x] Pemetaan Graf 96 Slot & Algoritma Navigasi A*
- [x] Integrasi Penuh Diorama Hardware ESP32 via MQTT (4 HC-SR04, 12 LED MKH, 4 Servo, 4 OLED)
- [x] Pembayaran Nirkontak Terintegrasi (Midtrans Sandbox QRIS, Scan HP `/p/{code}`, OLED QR, E-Money)
- [x] Antarmuka Command Center Web (Petugas & Manajer) dan Terminal Kiosk (Masuk & Keluar)
- [x] Generator Laporan Resmi PDF (JFreeChart) & Excel (`.xlsx`) serta Metrik Reduksi CO₂
- [x] Audit Performa, Aksesibilitas (WCAG 2.1 AA), & Pengujian Integrasi *End-to-End*

---

## Tim Pengembang

Proyek ini disusun dan dikembangkan oleh mahasiswa **Program Studi Informatika, Fakultas Sains dan Teknologi, Universitas Sanata Dharma, Yogyakarta**:

- **Antonius Rimba Adiprihartanto** - 245314036
- **Ignatius Farrel Aditya Pratama** - 245314037
- **Yohanes Paskalis Rafllyno** - 245314038
- **Bintang Adistya Saputra** - 245314039

---

## Hak Cipta & Lisensi

© 2026 Universitas Sanata Dharma. **All Rights Reserved.**
Proyek ini adalah karya akademik tertutup. Hak cipta dilindungi sepenuhnya oleh tim pengembang. Dilarang menyalin, mendistribusikan, atau menggunakan kode dari repositori ini untuk keperluan komersial tanpa izin eksplisit.
