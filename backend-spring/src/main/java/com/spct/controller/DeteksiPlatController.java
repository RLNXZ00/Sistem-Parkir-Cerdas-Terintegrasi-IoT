package com.spct.controller; // Nama package dari modul pengontrol REST API sistem

// Import DTO HasilDeteksiKeluarDto dari package dto
import com.spct.dto.HasilDeteksiKeluarDto;
// Import DTO HasilDeteksiMasukDto dari package dto
import com.spct.dto.HasilDeteksiMasukDto;
// Import enum JenisKendaraan dari package model
import com.spct.model.JenisKendaraan;
// Import entitas LogDeteksiPlat dari package model
import com.spct.model.LogDeteksiPlat;
// Import repositori LogDeteksiPlatRepository dari package repository
import com.spct.repository.LogDeteksiPlatRepository;
// Import service DeteksiPlatService dari package service
import com.spct.service.DeteksiPlatService;
// Import service IotDioramaService untuk membuka servo keluar diorama setelah pembayaran lunas via Kiosk
import com.spct.service.IotDioramaService;
// Import anotasi Autowired dari Spring Framework
import org.springframework.beans.factory.annotation.Autowired;
// Import anotasi Lazy dari Spring Framework
import org.springframework.context.annotation.Lazy;
// Import kelas ResponseEntity dan header HTTP dari Spring HTTP
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
// Import anotasi-anotasi Spring Web REST Controller dan StreamingResponseBody untuk proxy MJPEG
import org.springframework.web.bind.annotation.*;
import org.springframework.web.servlet.mvc.method.annotation.StreamingResponseBody;

// Import utilitas IO dan jaringan standar Java untuk meneruskan stream MJPEG kamera ALPR
import java.io.InputStream;
import java.math.BigDecimal;
import java.net.HttpURLConnection;
import java.net.URI;
// Import pembanding Comparator dari java util
import java.util.Comparator;
// Import antarmuka Map dari java util
import java.util.Map;
// Import kolektor Collectors dari java util stream
import java.util.stream.Collectors;

// Kelas pengontrol publik java DeteksiPlatController untuk mengelola alur deteksi plat nomor gerbang masuk dan gerbang keluar
@RestController // Menandai kelas sebagai pengendali REST API
@RequestMapping("/api/gate") // Menetapkan path rute dasar endpoint /api/gate
@CrossOrigin(origins = "*") // Mengizinkan permintaan lintas domain dari Kamera ALPR dan Terminal Kiosk
public class DeteksiPlatController
{
    // Injeksi otomatis layanan DeteksiPlatService oleh Spring
    @Autowired
    private DeteksiPlatService deteksiPlatService; // Deklarasi atribut deteksiPlatService bertipe DeteksiPlatService

    // Injeksi otomatis repositori LogDeteksiPlatRepository oleh Spring
    @Autowired
    private LogDeteksiPlatRepository logDeteksiPlatRepository; // Deklarasi atribut logDeteksiPlatRepository

    // Injeksi opsional layanan diorama IoT agar pembayaran lunas dari Simulasi Exit ikut membuka palang servo keluar & mematikan LED HIJAU
    @Lazy
    @Autowired(required = false)
    private IotDioramaService iotDioramaService;

    // =====================================================================
    // Endpoint POST: Memicu Pemindaian On-Demand Edge ALPR Microservice (Laptop)
    // =====================================================================

    // Method POST triggerAlprScan untuk memicu kamera laptop on-demand dari Kiosk / Central Server
    @PostMapping("/trigger-scan")
    public ResponseEntity<Map<String, Object>> triggerAlprScan(
        @RequestBody(required = false) Map<String, Object> body,
        @RequestParam(required = false, defaultValue = "MASUK") String gerbang,
        @RequestParam(required = false, defaultValue = "MOBIL") String jenisKendaraan,
        @RequestParam(required = false) BigDecimal saldoEwallet,
        @RequestParam(required = false) Integer durasiMenit,
        @RequestParam(required = false) String laptopUrl)
    {
        // Mengambil parameter gerbang (MASUK/KELUAR) dari body atau query param
        String gerbangFinal = (body != null && body.containsKey("gerbang")) ? String.valueOf(body.get("gerbang")) : gerbang;
        
        // Mengambil jenis kendaraan dari body atau query param
        String jenisStr = (body != null && body.containsKey("jenisKendaraan")) ? String.valueOf(body.get("jenisKendaraan")) : jenisKendaraan;
        
        // Mengambil override alamat URL laptop jika ada
        String urlFinal = (body != null && body.containsKey("laptopUrl")) ? String.valueOf(body.get("laptopUrl")) : laptopUrl;

        // Inisialisasi saldo default Rp 50.000 untuk gerbang keluar
        BigDecimal saldoFinal = saldoEwallet != null ? saldoEwallet : BigDecimal.valueOf(50000);
        if (body != null && body.containsKey("saldoEwallet") && body.get("saldoEwallet") != null) 
        {
            try 
            {
                saldoFinal = new BigDecimal(body.get("saldoEwallet").toString());
            } 
            catch (Exception ignored) {}
        }

        // Inisialisasi durasi menit simulasi jika ada
        Integer durasiFinal = durasiMenit;
        if (body != null && body.containsKey("durasiMenit") && body.get("durasiMenit") != null) 
        {
            try 
            {
                durasiFinal = Integer.valueOf(body.get("durasiMenit").toString());
            } 
            catch (Exception ignored) {}
        }

        // Parsing tipe jenis kendaraan menjadi enum JenisKendaraan
        JenisKendaraan jenis;
        try 
        {
            jenis = JenisKendaraan.valueOf(jenisStr.toUpperCase());
        } 
        catch (Exception e) 
        {
            jenis = JenisKendaraan.MOBIL;
        }

        // Memanggil service untuk orkestrasi pemanggilan ALPR laptop dan eksekusi transaksi
        Map<String, Object> hasil = deteksiPlatService.triggerAlprScan(gerbangFinal, jenis, saldoFinal, durasiFinal, urlFinal);
        String status = (String) hasil.get("status");

        // Evaluasi status kegagalan koneksi ke laptop (HTTP 503)
        if ("MICROSERVICE_UNREACHABLE".equals(status)) 
        {
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(hasil);
        }
        // Evaluasi batas waktu pemindaian 15 detik habis (HTTP 408)
        if ("TIMEOUT".equals(status)) 
        {
            return ResponseEntity.status(HttpStatus.REQUEST_TIMEOUT).body(hasil);
        }
        // Evaluasi kendaraan tidak ditemukan di database (HTTP 404)
        if ("KENDARAAN_TIDAK_DITEMUKAN".equals(status)) 
        {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(hasil);
        }
        // Evaluasi ketidaksesuaian gerbang atau integritas data (HTTP 422)
        if ("JENIS_KENDARAAN_MISMATCH".equals(status) || "ANOMALI_SLOT_MISMATCH".equals(status) || "ANOMALI_SLOT_TIDAK_VALID".equals(status)) 
        {
            return ResponseEntity.status(HttpStatus.UNPROCESSABLE_ENTITY).body(hasil);
        }
        // Evaluasi kondisi konflik masuk (plat sudah berada di dalam basement atau basement penuh) (HTTP 409)
        if ("KENDARAAN_SUDAH_DI_DALAM".equals(status) || "BASEMENT_PENUH".equals(status))
        {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(hasil);
        }
        // Evaluasi confidence OCR rendah (HTTP 422)
        if ("CONFIDENCE_RENDAH".equals(status))
        {
            return ResponseEntity.status(HttpStatus.UNPROCESSABLE_ENTITY).body(hasil);
        }
        // Evaluasi saldo kurang (HTTP 402)
        if ("SALDO_KURANG".equals(status))
        {
            return ResponseEntity.status(HttpStatus.PAYMENT_REQUIRED).body(hasil);
        }

        // Jika scan gerbang masuk dari UI Kiosk berhasil pada mode IOT_DIORAMA, langsung buka palang servo masuk terkait
        if ("SUKSES".equalsIgnoreCase(status) && "MASUK".equalsIgnoreCase(gerbangFinal)
            && iotDioramaService != null && hasil.get("data") instanceof HasilDeteksiMasukDto dtoMasuk)
        {
            iotDioramaService.bukaPalangMasukSetelahAlokasi(jenis, dtoMasuk.getPlatNomor(), dtoMasuk.getSlotDialokasikan());
        }

        // Pemrosesan berhasil: kembalikan HTTP 200 OK
        return ResponseEntity.ok(hasil);
    }

    // =====================================================================
    // Endpoint POST: Menerima data deteksi plat gerbang MASUK
    // =====================================================================

    // Method POST prosesKendaraanMasuk untuk memproses kendaraan yang tiba di gerbang masuk
    @PostMapping("/masuk")
    public ResponseEntity<HasilDeteksiMasukDto> prosesKendaraanMasuk(
        @RequestBody(required = false) Map<String, String> body, // Payload body JSON dari simulasi antarmuka Kiosk
        @RequestParam(required = false) String platNomor, // Parameter query platNomor dari kamera ALPR Python
        @RequestParam(name = "jenisKendaraan", required = false) String jenisKendaraanParam, // Parameter query tipe kendaraan
        @RequestParam(defaultValue = "1.0") double confidence) // Parameter query confidence score akurasi model OCR
    {
        // Mengambil plat nomor dari body JSON jika tersedia, atau dari query param
        String platFinal = (body != null && body.containsKey("platNomor")) ? body.get("platNomor") : platNomor;

        // Mengambil tipe jenis kendaraan dari body JSON jika tersedia, atau dari query param
        String jeniStr = (body != null && body.containsKey("jenisKendaraan")) ? body.get("jenisKendaraan") : jenisKendaraanParam;

        // Deklarasi variabel jenis bertipe enum JenisKendaraan
        JenisKendaraan jenis;

        // Blok try-catch untuk parsing string enum jenis kendaraan
        try 
        {
            // Jika string jenis ada, ubah ke enum JenisKendaraan; jika tidak, gunakan MOBIL secara default
            jenis = (jeniStr != null) ? JenisKendaraan.valueOf(jeniStr.toUpperCase()) : JenisKendaraan.MOBIL;
        } 
        catch (IllegalArgumentException e) 
        {
            // Jika nilai string tidak valid, fallback ke tipe MOBIL
            jenis = JenisKendaraan.MOBIL;
        }

        // Jika nomor plat kosong atau hanya spasi, maka:
        if (platFinal == null || platFinal.isBlank()) 
        {
            // Instansiasi objek HasilDeteksiMasukDto untuk informasi error
            HasilDeteksiMasukDto err = new HasilDeteksiMasukDto();
            // Inisialisasi status respon dengan nilai ERROR
            err.setStatus("ERROR");
            // Inisialisasi pesan keterangan kesalahan
            err.setPesanKeterangan("Parameter platNomor wajib diisi.");
            // Kembalikan respons entitas HTTP 400 Bad Request
            return ResponseEntity.badRequest().body(err);
        }

        // Memanggil service untuk memproses registrasi, alokasi slot, dan pencarian rute A*
        HasilDeteksiMasukDto hasil = deteksiPlatService.prosesKendaraanMasuk(platFinal, jenis, confidence);

        // Jika tingkat keyakinan OCR rendah di bawah ambang batas, maka:
        if ("CONFIDENCE_RENDAH".equals(hasil.getStatus()))
        {
            // Kembalikan status HTTP 422 Unprocessable Entity agar petugas memvalidasi secara manual
            return ResponseEntity.status(HttpStatus.UNPROCESSABLE_ENTITY).body(hasil);
        }

        // Jika kendaraan dengan plat sama masih berada di dalam basement atau kapasitas penuh, maka:
        if ("KENDARAAN_SUDAH_DI_DALAM".equals(hasil.getStatus()) || "BASEMENT_PENUH".equals(hasil.getStatus()))
        {
            // Kembalikan status HTTP 409 Conflict
            return ResponseEntity.status(HttpStatus.CONFLICT).body(hasil);
        }

        // Jika kendaraan berhasil masuk melalui endpoint /masuk saat mode IOT_DIORAMA, langsung buka palang servo masuk
        if ("SUKSES".equalsIgnoreCase(hasil.getStatus()) && iotDioramaService != null)
        {
            iotDioramaService.bukaPalangMasukSetelahAlokasi(jenis, hasil.getPlatNomor(), hasil.getSlotDialokasikan());
        }

        // Pemrosesan berhasil: kembalikan status HTTP 200 OK dengan membawa data alokasi rute
        return ResponseEntity.ok(hasil);
    }

    // =====================================================================
    // Endpoint POST: Override manual oleh petugas (saat confidence rendah)
    // =====================================================================

    // Method POST overridePlatManual untuk input koreksi manual plat nomor oleh petugas
    @PostMapping("/masuk/override-manual")
    public ResponseEntity<HasilDeteksiMasukDto> overridePlatManual(
        @RequestParam String platNomor, // Parameter nomor plat hasil koreksi petugas
        @RequestParam JenisKendaraan jenisKendaraan) // Parameter jenis kendaraan yang divalidasi
    {
        // Menjalankan alur alokasi dengan tingkat keyakinan penuh 1.0 karena telah dikoreksi manusia
        HasilDeteksiMasukDto hasil = deteksiPlatService.prosesKendaraanMasuk(platNomor, jenisKendaraan, 1.0);

        // Jika kendaraan sudah di dalam basement atau basement penuh, kembalikan HTTP 409 Conflict
        if ("KENDARAAN_SUDAH_DI_DALAM".equals(hasil.getStatus()) || "BASEMENT_PENUH".equals(hasil.getStatus()))
        {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(hasil);
        }

        // Kembalikan status HTTP 200 OK
        return ResponseEntity.ok(hasil);
    }

    // =====================================================================
    // Endpoint GET: Memeriksa Status Koneksi & Alamat Live Stream Edge ALPR
    // =====================================================================

    // Method GET getAlprStatus untuk menyajikan status aktif dan URL stream MJPEG kamera gerbang ke Dashboard Web
    @GetMapping("/alpr-status")
    public ResponseEntity<Map<String, Object>> getAlprStatus(
        @RequestParam(required = false) String laptopUrl) // Parameter opsional alamat IP Edge ALPR laptop
    {
        // Memanggil layanan cekStatusMicroserviceAlpr dan mengembalikan respons HTTP 200 OK
        return ResponseEntity.ok(deteksiPlatService.cekStatusMicroserviceAlpr(laptopUrl));
    }

    // =====================================================================
    // Endpoint GET: Mengambil riwayat log deteksi plat
    // =====================================================================

    // Method GET getAllLogDeteksi untuk menyajikan daftar seluruh pembacaan plat nomor
    @GetMapping("/log")
    public ResponseEntity<?> getAllLogDeteksi()
    {
        // Mengambil seluruh log deteksi dari basis data dan mengurutkannya dari waktu terbaru
        return ResponseEntity.ok(
            logDeteksiPlatRepository.findAll()
                .stream()
                .sorted(Comparator.comparing(
                    LogDeteksiPlat::getWaktuDeteksi,
                    Comparator.reverseOrder()
                ))
                .collect(Collectors.toList())
        );
    }

    // =====================================================================
    // Endpoint POST: Menerima data kendaraan KELUAR
    // =====================================================================

    // Method POST prosesKendaraanKeluar untuk memproses transaksi keluar dan checkout saldo pembayaran
    @PostMapping("/keluar")
    public ResponseEntity<HasilDeteksiKeluarDto> prosesKendaraanKeluar(
        @RequestBody(required = false) Map<String, Object> body, // Payload request body JSON
        @RequestParam(required = false) String platNomor, // Parameter plat nomor
        @RequestParam(required = false) BigDecimal saldoEwallet, // Parameter saldo dompet digital
        @RequestParam(name = "jenisKendaraan", required = false) String jenisKendaraanParam) // Parameter jenis kendaraan
    {
        // Menentukan nomor plat akhir dari body JSON atau query param
        String platFinal = (body != null && body.containsKey("platNomor") && body.get("platNomor") != null) 
            ? String.valueOf(body.get("platNomor")) 
            : platNomor;
        
        // Inisialisasi variabel saldoFinal
        BigDecimal saldoFinal = saldoEwallet;

        // Memeriksa keberadaan saldo di dalam payload body
        if (body != null && body.containsKey("saldoEwallet") && body.get("saldoEwallet") != null) 
        {
            try 
            {
                // Konversi nilai saldo menjadi objek BigDecimal
                saldoFinal = new BigDecimal(body.get("saldoEwallet").toString());
            } 
            catch (Exception ex) 
            {
                // Menampilkan log galat parsing saldo
                System.err.println("[GATE KELUAR] Format saldoEwallet di body tidak valid: " + ex.getMessage());
            }
        }

        // Jika nilai saldo null, berikan saldo simulasi sebesar 50.000 rupiah
        if (saldoFinal == null) 
        {
            saldoFinal = new BigDecimal("50000.00");
        }
        
        // Jika plat tidak dikirim, otomatis alihkan ke antrean FIFO terlama
        if (platFinal == null || platFinal.isBlank()) 
        {
            platFinal = "QUEUE";
        }

        // Inisialisasi variabel durasi menit simulasi
        Integer durasiMenitFinal = null;

        // Memeriksa apakah parameter durasiMenit dikirim di dalam body
        if (body != null && body.containsKey("durasiMenit") && body.get("durasiMenit") != null) 
        {
            try 
            {
                // Parsing nilai durasi menit menjadi Integer
                durasiMenitFinal = Integer.valueOf(body.get("durasiMenit").toString());
            } 
            catch (Exception ex) 
            {
                // Menampilkan log galat format durasi
                System.err.println("[GATE KELUAR] Format durasiMenit di body tidak valid: " + ex.getMessage());
            }
        }

        // Inisialisasi tipe jenis kendaraan gerbang keluar
        JenisKendaraan jenisKeluar = null;

        // Mengambil data jenis kendaraan dari body JSON jika tersedia
        Object jenisRaw = (body != null) ? body.get("jenisKendaraan") : null;
        String jenisKeluarStr = (jenisRaw != null) ? String.valueOf(jenisRaw) : jenisKendaraanParam;

        // Jika string jenis kendaraan terisi, ubah menjadi enum JenisKendaraan
        if (jenisKeluarStr != null && !jenisKeluarStr.isBlank()) 
        {
            try 
            {
                jenisKeluar = JenisKendaraan.valueOf(jenisKeluarStr.trim().toUpperCase());
            } 
            catch (IllegalArgumentException ex) 
            {
                System.err.println("[GATE KELUAR] jenisKendaraan tidak valid: " + jenisKeluarStr);
            }
        }

        // Memanggil service untuk menghitung tagihan, memotong saldo, dan melepaskan slot parkir
        HasilDeteksiKeluarDto hasil = deteksiPlatService.prosesKendaraanKeluar(platFinal, saldoFinal, durasiMenitFinal, jenisKeluar);
        
        // Jika tiket transaksi tidak ditemukan di database, maka:
        if ("KENDARAAN_TIDAK_DITEMUKAN".equals(hasil.getStatus())) 
        {
            // Kembalikan status HTTP 404 Not Found
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(hasil);
        }
        
        // Jika saldo tidak mencukupi untuk pembayaran tagihan, maka:
        if ("SALDO_KURANG".equals(hasil.getStatus())) 
        {
            // Kembalikan status HTTP 402 Payment Required
            return ResponseEntity.status(HttpStatus.PAYMENT_REQUIRED).body(hasil);
        }

        // Jika pembayaran lunas (SUKSES), buka palang servo keluar & matikan LED HIJAU pada mode IOT_DIORAMA
        if ("SUKSES".equalsIgnoreCase(hasil.getStatus()) && iotDioramaService != null)
        {
            JenisKendaraan jenisFinal = jenisKeluar != null ? jenisKeluar : JenisKendaraan.MOBIL;
            iotDioramaService.bukaPalangKeluarSetelahLunas(jenisFinal, hasil.getPlatNomor(), hasil.getTotalBiaya());
        }

        // Transaksi keluar dan pembayaran lunas: kembalikan respons HTTP 200 OK
        return ResponseEntity.ok(hasil);
    }

    // =====================================================================
    // Endpoint GET: Verifikasi Keberadaan Plat Aktif di Database (Exit ALPR)
    // =====================================================================

    // Method GET cekPlatAktif untuk memeriksa apakah plat terdeteksi kamera keluar ada di database parkir aktif
    @GetMapping("/cek-plat")
    public ResponseEntity<Map<String, Object>> cekPlatAktif(
        @RequestParam String platNomor,
        @RequestParam(name = "jenisKendaraan", required = false) String jenisKendaraanParam)
    {
        JenisKendaraan jenisFilter = null;
        if (jenisKendaraanParam != null && !jenisKendaraanParam.isBlank())
        {
            try
            {
                jenisFilter = JenisKendaraan.valueOf(jenisKendaraanParam.trim().toUpperCase());
            }
            catch (IllegalArgumentException ignored)
            {
                jenisFilter = null;
            }
        }

        Map<String, Object> hasil = deteksiPlatService.cekPlatAktifDiDatabase(platNomor, jenisFilter);
        return ResponseEntity.ok(hasil);
    }

    // =====================================================================
    // Endpoint GET: Mengambil antrean kendaraan yang sedang parkir (FIFO)
    // =====================================================================

    // Method GET getAntreanKeluar untuk menyajikan daftar kendaraan yang sedang aktif parkir
    @GetMapping("/antrean-keluar")
    public ResponseEntity<?> getAntreanKeluar(
        @RequestParam(name = "jenisKendaraan", required = false) String jenisKendaraanParam)
    {
        // Inisialisasi filter jenis kendaraan
        JenisKendaraan jenisFilter = null;

        // Jika parameter jenis kendaraan terisi, lakukan parsing enum
        if (jenisKendaraanParam != null && !jenisKendaraanParam.isBlank()) 
        {
            try 
            {
                jenisFilter = JenisKendaraan.valueOf(jenisKendaraanParam.trim().toUpperCase());
            } 
            catch (IllegalArgumentException ex) 
            {
                jenisFilter = null;
            }
        }

        // Mengambil daftar antrean transaksi aktif dan memetakannya ke bentuk Map ringkas
        return ResponseEntity.ok(
            deteksiPlatService.ambilAntreanKendaraanKeluar(jenisFilter)
                .stream()
                .map(t -> Map.of(
                    "idTransaksi", t.getIdTransaksi(), // ID transaksi tiket
                    "platNomor", t.getKendaraan().getPlatNomor(), // Nomor plat kendaraan
                    "jenisKendaraan", t.getKendaraan().getJenisKendaraan().name(), // Tipe kendaraan
                    "idSlot", t.getSlotDipilih() != null ? t.getSlotDipilih().getIdSlot() : "-", // Nomor slot
                    "waktuMasuk", t.getWaktuMasuk().toString() // Waktu masuk sistem
                ))
                .collect(Collectors.toList())
        );
    }

    // =====================================================================
    // Endpoint GET: Proxy Stream MJPEG Same-Origin (Bebas HTTPS Mixed Content)
    // =====================================================================

    // Method GET proxyAlprVideoFeed meneruskan stream MJPEG dari laptop ALPR GPU agar Dashboard Web HTTPS tampil stabil
    @GetMapping("/alpr-video-feed")
    public ResponseEntity<StreamingResponseBody> proxyAlprVideoFeed(
        @RequestParam(required = false) String laptopUrl)
    {
        // Tentukan URL upstream video_feed Edge ALPR Microservice
        String upstreamUrl = deteksiPlatService.resolveAlprBaseUrl(laptopUrl) + "/api/alpr/video_feed";

        StreamingResponseBody body = outputStream -> {
            HttpURLConnection conn = null;
            try
            {
                conn = (HttpURLConnection) URI.create(upstreamUrl).toURL().openConnection();
                conn.setRequestMethod("GET");
                conn.setConnectTimeout(3000);
                conn.setReadTimeout(8000);
                conn.setDoInput(true);
                conn.connect();

                if (conn.getResponseCode() != 200)
                {
                    return;
                }

                try (InputStream in = conn.getInputStream())
                {
                    byte[] buffer = new byte[16384];
                    int bytesRead;
                    while ((bytesRead = in.read(buffer)) != -1)
                    {
                        outputStream.write(buffer, 0, bytesRead);
                        outputStream.flush();
                    }
                }
            }
            catch (Exception ignored)
            {
                // Normal apabila browser menutup tab atau memutus koneksi MJPEG
            }
            finally
            {
                if (conn != null)
                {
                    conn.disconnect();
                }
            }
        };

        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.parseMediaType("multipart/x-mixed-replace; boundary=frame"));
        headers.setCacheControl("no-store, no-cache, must-revalidate, max-age=0");
        headers.setPragma("no-cache");

        return new ResponseEntity<>(body, headers, HttpStatus.OK);
    }

    // =====================================================================
    // Endpoint GET: Proxy Snapshot JPEG Cepat Same-Origin (Anti-Stuck HTTPS)
    // =====================================================================

    // Method GET proxyAlprFrame mengembalikan 1 frame JPEG terbaru dari Edge ALPR tanpa menahan koneksi MJPEG
    @GetMapping("/alpr-frame")
    public ResponseEntity<byte[]> proxyAlprFrame(
        @RequestParam(required = false) String laptopUrl)
    {
        byte[] jpegBytes = deteksiPlatService.ambilFrameAlprJpeg(laptopUrl);
        if (jpegBytes == null || jpegBytes.length == 0)
        {
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).build();
        }

        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.IMAGE_JPEG);
        headers.setContentLength(jpegBytes.length);
        headers.setCacheControl("no-store, no-cache, must-revalidate, max-age=0");
        headers.setPragma("no-cache");
        return new ResponseEntity<>(jpegBytes, headers, HttpStatus.OK);
    }
}
