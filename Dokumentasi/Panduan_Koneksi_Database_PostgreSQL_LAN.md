# Panduan Menghubungkan Database PostgreSQL Antar Laptop Tim (LAN / Wi-Fi)

Dokumen ini menjelaskan langkah lengkap agar seluruh anggota tim **Sistem Parkir Cerdas Terintegrasi IoT (SPCT IoT)** dapat terhubung ke **satu database PostgreSQL yang sama** pada laptop salah satu anggota tim (*Laptop Host*) melalui jaringan Wi-Fi / LAN yang sama.

Dengan konfigurasi ini, seluruh perubahan data slot parkir, transaksi gerbang masuk/keluar, log deteksi ANPR, dan laporan di setiap laptop tim akan **otomatis tersinkronisasi secara real-time**.

---

## Prasyarat

1. **Laptop Host** (pemilik database) dan **Laptop Klien** (anggota tim lain) terhubung pada **jaringan Wi-Fi / LAN yang sama** (hindari hotspot HP yang mengaktifkan *AP Isolation / Client Isolation*).
2. **PostgreSQL** sudah terpasang dan berjalan di Laptop Host dengan database **`db_spct_iot`** (default user: `postgres`, password: `postgres`).
3. Mengetahui **IPv4 Wi-Fi Laptop Host** (bisa dicek lewat CMD/PowerShell dengan perintah `ipconfig` → lihat bagian `Wireless LAN adapter Wi-Fi` → `IPv4 Address`, contoh: `192.168.100.246`).

---

## Bagian 1 — Pengaturan di Laptop Host (Pemilik Database)

Langkah ini **hanya perlu dilakukan sekali** di laptop yang dijadikan server database. Pengaturan ini **aman**, tidak mengganggu aplikasi lokal (`localhost` tetap berjalan normal), dan hanya membuka port PostgreSQL (`5432`) dengan autentikasi username & password.

### Opsi A — Cara Otomatis (1 Perintah PowerShell)

#### 1. Jika membuka PowerShell sebagai Administrator langsung:
Klik Start → cari **PowerShell** → klik kanan → **Run as Administrator**, lalu jalankan:

```powershell
# 1. Buka Windows Firewall untuk PostgreSQL (Port TCP 5432)
New-NetFirewallRule -DisplayName "PostgreSQL LAN 5432" -Direction Inbound -Protocol TCP -LocalPort 5432 -Action Allow -Profile Any -ErrorAction SilentlyContinue

# 2. Cari folder data PostgreSQL dan aktifkan akses LAN
$pgData = Get-ChildItem "C:\Program Files\PostgreSQL\*\data" -Directory | Select-Object -First 1 -ExpandProperty FullName
$conf = "$pgData\postgresql.conf"
$hba  = "$pgData\pg_hba.conf"

(Get-Content $conf) -replace "^#?\s*listen_addresses\s*=.*", "listen_addresses = '*'" | Set-Content $conf
if (-not (Select-String -Path $hba -Pattern "0\.0\.0\.0/0" -Quiet)) {
    Add-Content -Path $hba -Value "`nhost    all    all    0.0.0.0/0    scram-sha-256"
}

# 3. Restart service PostgreSQL agar konfigurasi aktif
Get-Service postgresql* | Restart-Service
Write-Host "SELESAI! PostgreSQL siap diakses dari LAN." -ForegroundColor Green
```

#### 2. Jika menjalankan dari terminal biasa (Antigravity / VS Code / Terminal non-Admin):
Jalankan perintah 1 baris berikut (dari folder mana saja) agar Windows otomatis memunculkan pop-up izin **Administrator (Yes)**:

```powershell
Start-Process powershell -Verb RunAs -ArgumentList '-NoExit -Command "New-NetFirewallRule -DisplayName ''PostgreSQL LAN 5432'' -Direction Inbound -Protocol TCP -LocalPort 5432 -Action Allow -Profile Any -ErrorAction SilentlyContinue; $pgData = (Get-ChildItem ''C:\Program Files\PostgreSQL\*\data'' -Directory | Select-Object -First 1).FullName; $conf = \"$pgData\postgresql.conf\"; $hba = \"$pgData\pg_hba.conf\"; (Get-Content $conf) -replace ''^#?\s*listen_addresses\s*=.*'', \"listen_addresses = ''*''\" | Set-Content $conf; if (-not (Select-String -Path $hba -Pattern ''0\.0\.0\.0/0'' -Quiet)) { Add-Content -Path $hba -Value \"`nhost    all    all    0.0.0.0/0    scram-sha-256\" }; Get-Service postgresql* | Restart-Service; Write-Host ''SELESAI! PostgreSQL siap diakses dari LAN.'' -ForegroundColor Green"'
```

> **Catatan:** Aturan `0.0.0.0/0` membuat konfigurasi tetap bekerja meskipun nanti pindah Wi-Fi (misalnya saat presentasi di kampus), dan tetap mewajibkan username + password PostgreSQL (`scram-sha-256`). Jika ingin membatasi hanya untuk 1 subnet Wi-Fi tertentu, ganti `0.0.0.0/0` dengan subnet Wi-Fi aktif (misalnya `192.168.100.0/24`).

---

### Opsi B — Cara Manual

1. **Temukan folder `data` PostgreSQL**
   - Lokasi default: `C:\Program Files\PostgreSQL\<versi>\data\` (contoh: `C:\Program Files\PostgreSQL\16\data\` atau `17\data\`).
   - Jika terpasang di folder/drive lain, cek lewat PowerShell:
     ```powershell
     Get-CimInstance Win32_Service -Filter "Name LIKE 'postgresql%'" | Select-Object Name, PathName
     ```
     Lokasi folder `data` tertera setelah parameter `-D "..."`.
2. **Edit `postgresql.conf`** (buka sebagai Administrator):
   - Cari baris `listen_addresses` lalu ubah menjadi:
     ```ini
     listen_addresses = '*'
     ```
3. **Edit `pg_hba.conf`** (buka sebagai Administrator):
   - Tambahkan baris berikut di paling bawah:
     ```text
     host    all    all    0.0.0.0/0    scram-sha-256
     ```
4. **Buka Port TCP 5432 di Windows Defender Firewall**:
   - Buka **Windows Defender Firewall with Advanced Security** → **Inbound Rules** → **New Rule...** → pilih **Port** → **TCP** → isi `5432` → **Allow the connection** → centang semua profil → beri nama `PostgreSQL LAN 5432`.
5. **Restart Service PostgreSQL**:
   - Buka `services.msc` → cari `postgresql-x64-<versi>` → klik kanan → **Restart**.

---

## Bagian 2 — Pengaturan di Laptop Klien (Anggota Tim Lain)

Setelah Laptop Host siap, seluruh anggota tim lainnya cukup melakukan langkah berikut:

1. Pastikan terhubung di **Wi-Fi yang sama** dengan Laptop Host.
2. Buka file `backend-spring/src/main/resources/application.properties`.
3. Ubah bagian konfigurasi database (ganti `<IP_LAPTOP_HOST>` dengan IPv4 Laptop Host, contoh `192.168.100.246`):
   ```properties
   spring.datasource.url=jdbc:postgresql://<IP_LAPTOP_HOST>:5432/db_spct_iot
   spring.datasource.username=postgres
   spring.datasource.password=postgres
   ```
4. **Restart Backend Spring Boot (`SpctApplication`)** di Laptop Klien.

> **Tips Git:** Saat bekerja sendiri dari rumah/Wi-Fi berbeda, ubah kembali `spring.datasource.url` ke `jdbc:postgresql://localhost:5432/db_spct_iot` agar Spring Boot kembali menggunakan PostgreSQL lokal masing-masing.

---

## Bagian 3 — Pengujian Koneksi dari Laptop Klien

Untuk memastikan Laptop Klien sudah bisa mengakses PostgreSQL Laptop Host sebelum menjalankan Spring Boot, jalankan perintah berikut di PowerShell Laptop Klien (ganti IP sesuai IP Laptop Host):

### 1. Cek Keterbukaan Port TCP `5432`
```powershell
$c = New-Object System.Net.Sockets.TcpClient
$ar = $c.BeginConnect('192.168.100.246', 5432, $null, $null)
if ($ar.AsyncWaitHandle.WaitOne(3000, $false) -and $c.Connected) {
    $c.EndConnect($ar); Write-Host "TCP 5432 OPEN (Terhubung!)" -ForegroundColor Green
} else {
    Write-Host "TCP 5432 TERBLOKIR / TIMEOUT" -ForegroundColor Red
}
$c.Close()
```

### 2. Cek Login Database via `psql`
```powershell
$env:PGPASSWORD = 'postgres'
$psql = Get-ChildItem "C:\Program Files\PostgreSQL\*\bin\psql.exe" | Select-Object -First 1 -ExpandProperty FullName
& $psql -h 192.168.100.246 -p 5432 -U postgres -d db_spct_iot -c "SELECT current_database(), current_user, inet_server_addr();"
```
Jika menampilkan nama database `db_spct_iot` dan IP Laptop Host, koneksi **100% berhasil**.

---

## Bagian 4 — Pemecahan Masalah Umum (Troubleshooting)

| Gejala / Error | Penyebab | Solusi |
|---|---|---|
| `TCP 5432 TERBLOKIR / TIMEOUT` | Firewall Windows Laptop Host masih memblokir port `5432`, atau beda Wi-Fi / terkena *AP Isolation* hotspot. | Jalankan ulang langkah Firewall di **Bagian 1** pada Laptop Host, dan pastikan kedua laptop memakai Wi-Fi router yang sama. |
| `FATAL: no pg_hba.conf entry for host ...` | IP Laptop Klien tidak tercakup dalam aturan `pg_hba.conf` (biasanya setelah pindah Wi-Fi ke subnet lain). | Tambahkan `host all all 0.0.0.0/0 scram-sha-256` di `pg_hba.conf` Laptop Host lalu restart service PostgreSQL. |
| `FATAL: password authentication failed` | Password user `postgres` di Laptop Host berbeda dengan `application.properties`. | Samakan `spring.datasource.username` dan `spring.datasource.password` dengan kredensial PostgreSQL di Laptop Host. |
| `HTTP 500` saat simulasi kendaraan masuk (`POST /api/gate/masuk`) | Kolom `log_deteksi_plat.hasil_deteksi` di database lama masih `VARCHAR(7)` padahal `"BERHASIL"` terdiri dari 8 karakter. | Jalankan 1 baris SQL ini di database `db_spct_iot` Laptop Host:<br>`ALTER TABLE log_deteksi_plat ALTER COLUMN hasil_deteksi TYPE VARCHAR(20);` |
| Koneksi terputus setelah pindah lokasi / Wi-Fi kampus | IP DHCP Laptop Host berubah di jaringan baru. | Cek IP baru Laptop Host dengan `ipconfig`, lalu perbarui IP pada `spring.datasource.url` di Laptop Klien. |

---

## Bagian 5 — Menutup Kembali Akses LAN (Keamanan Setelah Demo)

Jika sesi kerja bersama atau presentasi sudah selesai dan Laptop Host ingin menutup kembali akses PostgreSQL dari perangkat luar (terutama sebelum terhubung ke Wi-Fi publik), jalankan perintah berikut di **PowerShell (Run as Administrator)** pada Laptop Host:

```powershell
Remove-NetFirewallRule -DisplayName "PostgreSQL LAN 5432"
```

Setelah aturan firewall tersebut dihapus, port `5432` langsung tertutup kembali dari jaringan luar, sementara PostgreSQL lokal (`localhost`) di Laptop Host tetap berfungsi normal.
