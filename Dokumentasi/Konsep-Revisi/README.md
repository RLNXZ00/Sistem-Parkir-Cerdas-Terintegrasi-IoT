# Dokumentasi Konsep Revisi (As-Built Architecture) — SPCT AIoT

Folder ini menyimpan seluruh artefak revisi model RPL (*Use Case*, *Activity Diagram*, serta diagram lanjutan pada tahap berikutnya) yang telah diselaraskan dengan implementasi aktual **Sistem Parkir Cerdas Terintegrasi Berbasis AIoT (SPCT AIoT)**.

## Struktur Folder
- `mermaid/` — Kode sumber Mermaid (`.mmd`) yang dapat disunting atau dirender ulang kapan saja.
- `diagram/` — Hasil render gambar PNG resolusi tinggi bergaya *draw.io* yang disematkan langsung ke dalam dokumen Laporan Akhir.

## Daftar Diagram Tahap 1 (Bab B — Model Fungsi Sistem)

| No | Berkas Diagram | Cakupan |
| :-: | :--- | :--- |
| 0 | `diagram/00_diagram_use_case_spct_aiot.png` | Diagram Use Case Revisi (12 Use Case: `PK-UC001` s.d. `PK-UC012`) |
| 1 | `diagram/01_act_pk_uc001_deteksi_plat_masuk.png` | Activity Diagram `PK-UC001` — Mendeteksi Plat & Jenis Kendaraan Masuk |
| 2 | `diagram/02_act_pk_uc002_alokasi_slot.png` | Activity Diagram `PK-UC002` — Mencari & Mengalokasikan Slot Parkir |
| 3 | `diagram/03_act_pk_uc003_panduan_rute.png` | Activity Diagram `PK-UC003` — Menampilkan Panduan Rute (Kiosk & OLED) |
| 4 | `diagram/04_act_pk_uc004_monitoring_iot.png` | Activity Diagram `PK-UC004` — Memantau Okupansi Slot Parkir (IoT) |
| 5 | `diagram/05_act_pk_uc005_peringatan_anomali.png` | Activity Diagram `PK-UC005` — Menangani Peringatan Anomali Salah Parkir |
| 6 | `diagram/06_act_pk_uc006_deteksi_plat_keluar.png` | Activity Diagram `PK-UC006` — Mendeteksi Plat Kendaraan Keluar |
| 7 | `diagram/07_act_pk_uc007_hitung_biaya.png` | Activity Diagram `PK-UC007` — Menghitung Biaya Parkir & Grace Period |
| 8 | `diagram/08_act_pk_uc008_pembayaran_digital.png` | Activity Diagram `PK-UC008` — Memproses Pembayaran Digital (QRIS & E-Money) |
| 9 | `diagram/09_act_pk_uc009_dashboard_realtime.png` | Activity Diagram `PK-UC009` — Memantau Dashboard Real-Time (Web) |
| 10 | `diagram/10_act_pk_uc010_laporan_operasional.png` | Activity Diagram `PK-UC010` — Mengelola Laporan Operasional & Retensi |
| 11 | `diagram/11_act_pk_uc011_autentikasi_rbac.png` | Activity Diagram `PK-UC011` — Autentikasi & Manajemen Akun Pengguna (RBAC) |
| 12 | `diagram/12_act_pk_uc012_mode_diorama_iot.png` | Activity Diagram `PK-UC012` — Mengelola Mode Simulasi & Diagnostik Diorama IoT |
