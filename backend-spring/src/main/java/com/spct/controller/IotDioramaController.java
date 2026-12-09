package com.spct.controller; // Nama package modul pengontrol REST API sistem SPCT IoT

// Import kelas layanan IotDioramaService untuk orkestrasi MQTT, mode simulasi, dan kontrol diorama
import com.spct.service.IotDioramaService;
// Import anotasi dan tipe HTTP Spring Web Framework
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

// Import utilitas Java untuk angka desimal dan objek map JSON
import java.math.BigDecimal;
import java.util.Map;

// Kelas REST Controller publik IotDioramaController untuk menyediakan endpoint /api/iot/* bagi CLI, Kiosk, dan Dashboard Web
@RestController // Menandai kelas sebagai controller REST pengembali JSON
@RequestMapping("/api/iot") // Awalan URL dasar seluruh endpoint integrasi diorama IoT
@CrossOrigin(origins = "*") // Mengizinkan akses lintas domain dari Web Dashboard dan Terminal Kiosk
public class IotDioramaController
{
    // Injeksi otomatis layanan IotDioramaService
    @Autowired
    private IotDioramaService iotDioramaService; // Deklarasi atribut iotDioramaService

    // =====================================================================
    // Endpoint 1: Status Mode Simulasi, Koneksi MQTT & Telemetri 4 Slot/Gerbang
    // =====================================================================

    // Method GET /api/iot/status untuk mengambil snapshot lengkap status diorama, sensor ultrasonik, LED MKH, dan gerbang
    @GetMapping("/status")
    public ResponseEntity<Map<String, Object>> getStatus()
    {
        return ResponseEntity.ok(iotDioramaService.getStatusLengkap());
    }

    // =====================================================================
    // Endpoint 2: Switch Mode Simulasi (FULL_APP <-> IOT_DIORAMA)
    // =====================================================================

    // Method POST /api/iot/mode untuk berpindah antara mode simulasi aplikasi penuh dan diorama fisik 4 slot
    @PostMapping("/mode")
    public ResponseEntity<Map<String, Object>> switchMode(@RequestBody Map<String, Object> body)
    {
        try
        {
            String mode = body != null && body.get("mode") != null ? String.valueOf(body.get("mode")) : null;
            Double thresholdCm = null;
            if (body != null && body.get("ultrasonicThresholdCm") instanceof Number num)
            {
                thresholdCm = num.doubleValue();
            }

            Map<String, Object> result = iotDioramaService.switchMode(mode, thresholdCm);
            return ResponseEntity.ok(result);
        }
        catch (IllegalArgumentException ex)
        {
            return ResponseEntity.badRequest().body(Map.of(
                "status", "GAGAL",
                "pesan", ex.getMessage()
            ));
        }
    }

    // =====================================================================
    // Endpoint 3: Reset Bersih Diorama IoT
    // =====================================================================

    // Method POST /api/iot/reset-diorama untuk mengosongkan 4 slot fisik, membersihkan slot filler, dan mematikan LED MKH
    @PostMapping("/reset-diorama")
    public ResponseEntity<Map<String, Object>> resetDiorama()
    {
        return ResponseEntity.ok(iotDioramaService.resetDiorama());
    }

    // =====================================================================
    // Endpoint 4: Event Masuk Terakhir dari Push Button Diorama (Untuk Kiosk Masuk)
    // =====================================================================

    // Method GET /api/iot/last-entry untuk dipolling Kiosk Masuk agar otomatis menampilkan rute A* saat tombol fisik ditekan
    @GetMapping("/last-entry")
    public ResponseEntity<Map<String, Object>> getLastEntry()
    {
        return ResponseEntity.ok(iotDioramaService.getLastEntryEvent());
    }

    // =====================================================================
    // Endpoint 5: Sesi Pembayaran Keluar Aktif dari Push Button (Untuk Kiosk Keluar)
    // =====================================================================

    // Method GET /api/iot/pending-exit untuk dipolling Kiosk Keluar agar menampilkan UI Card Reader / QRIS
    @GetMapping("/pending-exit")
    public ResponseEntity<Map<String, Object>> getPendingExit()
    {
        return ResponseEntity.ok(iotDioramaService.getPendingExitSession());
    }

    // =====================================================================
    // Endpoint 6: Konfirmasi Pembayaran Keluar dari UI Kiosk (Membuka Servo Keluar)
    // =====================================================================

    // Method POST /api/iot/confirm-exit-payment untuk melunasi transaksi keluar fisik dan membuka palang servo gerbang 3/4
    @PostMapping("/confirm-exit-payment")
    public ResponseEntity<Map<String, Object>> confirmExitPayment(@RequestBody Map<String, Object> body)
    {
        String sessionId = body != null && body.get("sessionId") != null ? String.valueOf(body.get("sessionId")) : null;
        String metodePembayaran = body != null && body.get("metodePembayaran") != null ? String.valueOf(body.get("metodePembayaran")) : "ETOLL_MANDIRI";

        BigDecimal saldoEwallet = BigDecimal.ZERO;
        if (body != null && body.get("saldoEwallet") instanceof Number numSaldo)
        {
            saldoEwallet = BigDecimal.valueOf(numSaldo.doubleValue());
        }

        Integer durasiMenit = null;
        if (body != null && body.get("durasiMenit") instanceof Number numDurasi)
        {
            durasiMenit = numDurasi.intValue();
        }

        Map<String, Object> result = iotDioramaService.konfirmasiPembayaranKeluarDiorama(
            sessionId, metodePembayaran, saldoEwallet, durasiMenit
        );
        String status = String.valueOf(result.getOrDefault("status", "ERROR"));

        // Kembalikan HTTP 402 Payment Required apabila saldo E-Wallet/E-Toll tidak mencukupi
        if ("SALDO_KURANG".equalsIgnoreCase(status))
        {
            return ResponseEntity.status(HttpStatus.PAYMENT_REQUIRED).body(result);
        }
        // Kembalikan HTTP 400 Bad Request jika sesi pembayaran tidak ditemukan atau sudah kedaluwarsa
        if ("TIDAK_ADA_SESI".equalsIgnoreCase(status) || "SESI_KEDALUWARSA".equalsIgnoreCase(status))
        {
            return ResponseEntity.badRequest().body(result);
        }

        return ResponseEntity.ok(result);
    }

    // =====================================================================
    // Endpoint 7 & 8: Pengujian Manual Servo & LED MKH (Untuk Web Dashboard & CLI)
    // =====================================================================

    // Method POST /api/iot/test/servo untuk menguji buka/tutup palang servo gerbang 1..4 secara langsung
    @PostMapping("/test/servo")
    public ResponseEntity<Map<String, Object>> testServo(@RequestBody Map<String, Object> body)
    {
        try
        {
            int servo = (body != null && body.get("servo") instanceof Number num) ? num.intValue() : 0;
            String action = (body != null && body.get("action") != null) ? String.valueOf(body.get("action")) : "BUKA";
            Integer autoCloseMs = (body != null && body.get("autoCloseMs") instanceof Number numClose) ? numClose.intValue() : null;

            return ResponseEntity.ok(iotDioramaService.testServo(servo, action, autoCloseMs));
        }
        catch (IllegalArgumentException ex)
        {
            return ResponseEntity.badRequest().body(Map.of(
                "status", "GAGAL",
                "pesan", ex.getMessage()
            ));
        }
    }

    // Method POST /api/iot/test/led untuk menguji nyala warna LED MKH (OFF/KUNING/HIJAU/MERAH_KEDIP) pada slot 1..4
    @PostMapping("/test/led")
    public ResponseEntity<Map<String, Object>> testLed(@RequestBody Map<String, Object> body)
    {
        try
        {
            int slot = (body != null && body.get("slot") instanceof Number num) ? num.intValue() : 0;
            String led = (body != null && body.get("led") != null) ? String.valueOf(body.get("led")) : "OFF";

            return ResponseEntity.ok(iotDioramaService.testLed(slot, led));
        }
        catch (IllegalArgumentException ex)
        {
            return ResponseEntity.badRequest().body(Map.of(
                "status", "GAGAL",
                "pesan", ex.getMessage()
            ));
        }
    }
}
