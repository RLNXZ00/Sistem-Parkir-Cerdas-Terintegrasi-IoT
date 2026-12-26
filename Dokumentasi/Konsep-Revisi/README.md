# Dokumentasi Konsep Revisi (As-Built Architecture) — SPCT AIoT

Folder ini menyimpan seluruh artefak revisi model RPL (*Use Case*, *Activity Diagram*, *MVC*, *Arsitektur AIoT*, *Sequence Diagram*, *Class Design*, dan *ERD PostgreSQL*) yang telah diselaraskan dengan implementasi aktual **Sistem Parkir Cerdas Terintegrasi Berbasis AIoT (SPCT AIoT)**.

## Struktur Folder
- `mermaid/` — Kode sumber Mermaid (`.mmd`) yang dapat disunting atau dirender ulang kapan saja.
- `diagram/` — Hasil render gambar PNG resolusi tinggi bergaya *draw.io* yang disematkan langsung ke dalam dokumen Laporan Akhir.

## Daftar Diagram Tahap 1 (Bab B — Model Fungsi Sistem)

| No | Berkas Diagram | Cakupan |
| :-: | :--- | :--- |
| 00 | `diagram/00_diagram_use_case_spct_aiot.png` | Diagram Use Case Revisi (12 Use Case: `PK-UC001` s.d. `PK-UC012`) |
| 01 | `diagram/01_act_pk_uc001_deteksi_plat_masuk.png` | Activity Diagram `PK-UC001` — Mendeteksi Plat & Jenis Kendaraan Masuk |
| 02 | `diagram/02_act_pk_uc002_alokasi_slot.png` | Activity Diagram `PK-UC002` — Mencari & Mengalokasikan Slot Parkir |
| 03 | `diagram/03_act_pk_uc003_panduan_rute.png` | Activity Diagram `PK-UC003` — Menampilkan Panduan Rute (Kiosk & OLED) |
| 04 | `diagram/04_act_pk_uc004_monitoring_iot.png` | Activity Diagram `PK-UC004` — Memantau Okupansi Slot Parkir (IoT) |
| 05 | `diagram/05_act_pk_uc005_peringatan_anomali.png` | Activity Diagram `PK-UC005` — Menangani Peringatan Anomali Salah Parkir |
| 06 | `diagram/06_act_pk_uc006_deteksi_plat_keluar.png` | Activity Diagram `PK-UC006` — Mendeteksi Plat Kendaraan Keluar |
| 07 | `diagram/07_act_pk_uc007_hitung_biaya.png` | Activity Diagram `PK-UC007` — Menghitung Biaya Parkir & Grace Period |
| 08 | `diagram/08_act_pk_uc008_pembayaran_digital.png` | Activity Diagram `PK-UC008` — Memproses Pembayaran Digital (QRIS & E-Money) |
| 09 | `diagram/09_act_pk_uc009_dashboard_realtime.png` | Activity Diagram `PK-UC009` — Memantau Dashboard Real-Time (Web) |
| 10 | `diagram/10_act_pk_uc010_laporan_operasional.png` | Activity Diagram `PK-UC010` — Mengelola Laporan Operasional & Retensi |
| 11 | `diagram/11_act_pk_uc011_autentikasi_rbac.png` | Activity Diagram `PK-UC011` — Autentikasi & Manajemen Akun Pengguna (RBAC) |
| 12 | `diagram/12_act_pk_uc012_mode_diorama_iot.png` | Activity Diagram `PK-UC012` — Mengelola Mode Simulasi & Diagnostik Diorama IoT |

## Daftar Diagram Tahap 2 (Bab C — MVC & Bab D — Model Desain)

| No | Berkas Diagram | Cakupan |
| :-: | :--- | :--- |
| 13 | `diagram/13_diagram_mvc_analisis.png` | Diagram Struktur MVC Analisis Revisi (Boundary, Control, Entity) |
| 14 | `diagram/14_diagram_arsitektur_spct_aiot.png` | Diagram Arsitektur Sistem Terdistribusi AIoT (Edge AI + Server + ESP32 + Klien) |
| 15 | `diagram/15_seq_pk_uc001_deteksi_plat_masuk.png` | Sequence Diagram `PK-UC001` — Deteksi Plat & Jenis Kendaraan Masuk |
| 16 | `diagram/16_seq_pk_uc002_alokasi_slot.png` | Sequence Diagram `PK-UC002` — Pencarian & Alokasi Slot Parkir (Graf A*) |
| 17 | `diagram/17_seq_pk_uc003_panduan_rute.png` | Sequence Diagram `PK-UC003` — Panduan Rute Navigasi (Kiosk & OLED) |
| 18 | `diagram/18_seq_pk_uc004_monitoring_iot.png` | Sequence Diagram `PK-UC004` — Pemantauan Okupansi Slot IoT (MQTT & WS) |
| 19 | `diagram/19_seq_pk_uc005_peringatan_anomali.png` | Sequence Diagram `PK-UC005` — Penanganan Peringatan Anomali Salah Parkir |
| 20 | `diagram/20_seq_pk_uc006_deteksi_plat_keluar.png` | Sequence Diagram `PK-UC006` — Deteksi Plat Kendaraan Keluar |
| 21 | `diagram/21_seq_pk_uc007_hitung_biaya.png` | Sequence Diagram `PK-UC007` — Perhitungan Biaya Parkir & Grace Period |
| 22 | `diagram/22_seq_pk_uc008_pembayaran_digital.png` | Sequence Diagram `PK-UC008` — Pembayaran Digital (QRIS Midtrans/HP & E-Money) |
| 23 | `diagram/23_seq_pk_uc009_dashboard_realtime.png` | Sequence Diagram `PK-UC009` — Pemantauan Dashboard Real-Time (RBAC) |
| 24 | `diagram/24_seq_pk_uc010_laporan_operasional.png` | Sequence Diagram `PK-UC010` — Laporan Operasional (PDF/XLSX) & Retensi Data |
| 25 | `diagram/25_seq_pk_uc011_autentikasi_rbac.png` | Sequence Diagram `PK-UC011` — Autentikasi & Manajemen Akun (RBAC) |
| 26 | `diagram/26_seq_pk_uc012_mode_diorama_iot.png` | Sequence Diagram `PK-UC012` — Mode Simulasi & Diagnostik Diorama IoT |
| 27 | `diagram/27_class_design_entity_model.png` | Diagram Kelas Desain Lapisan Entity/Model (11 Entitas JPA) |
| 28 | `diagram/28_class_design_controller_service.png` | Diagram Kelas Desain Lapisan Controller & Service |
| 29 | `diagram/29_erd_konseptual_spct_aiot.png` | Diagram ERD PostgreSQL `db_spct_iot` (11 Tabel Aktual) |
