package com.spct.service; // Nama package dari modul layanan logika bisnis sistem SPCT IoT

// Import Jackson ObjectMapper dan TypeReference untuk parsing serta pembentukan JSON Midtrans Core API
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
// Import anotasi konfigurasi dan layanan Spring Framework
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

// Import utilitas Java standar untuk nominal, HTTP client, encoding Base64, hashing SHA-512, dan koleksi
import java.math.BigDecimal;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Duration;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

// Kelas layanan publik MidtransQrisService untuk integrasi Midtrans Sandbox Core API (QRIS charge, polling status, cancel, dan webhook)
@Service // Menandai kelas ini sebagai Spring Service Bean
public class MidtransQrisService
{
    // URL halaman resmi Midtrans QRIS Payment Simulator (Sandbox)
    public static final String MIDTRANS_QRIS_SIMULATOR_URL = "https://simulator.sandbox.midtrans.com/v2/qris/index";

    // Objek Jackson ObjectMapper untuk serialisasi dan deserialisasi JSON API Midtrans
    private final ObjectMapper objectMapper = new ObjectMapper();

    // Flag aktivasi integrasi Midtrans dari application.properties
    @Value("${spct.payment.midtrans.enabled:true}")
    private boolean midtransEnabled;

    // Flag penanda lingkungan Sandbox (true) vs Production (false)
    @Value("${spct.payment.midtrans.sandbox:true}")
    private boolean midtransSandbox;

    // Server Key Midtrans Sandbox dari application-midtrans.properties atau environment variable MIDTRANS_SERVER_KEY
    @Value("${spct.payment.midtrans.server-key:}")
    private String serverKey;

    // Client Key Midtrans Sandbox (opsional)
    @Value("${spct.payment.midtrans.client-key:}")
    private String clientKey;

    // Alamat dasar Core API Midtrans (default Sandbox: https://api.sandbox.midtrans.com)
    @Value("${spct.payment.midtrans.base-url:https://api.sandbox.midtrans.com}")
    private String baseUrl;

    // Batas waktu timeout koneksi HTTP ke server Midtrans dalam milidetik
    @Value("${spct.payment.midtrans.timeout-ms:10000}")
    private int timeoutMs;

    // =====================================================================
    // Pemeriksaan Kesiapan Kredensial Midtrans Sandbox
    // =====================================================================

    // Method isMidtransAktif untuk memeriksa apakah integrasi Midtrans diaktifkan dan Server Key valid sudah diisi
    public boolean isMidtransAktif()
    {
        if (!midtransEnabled || serverKey == null || serverKey.isBlank())
        {
            return false;
        }
        String keyTrim = serverKey.trim();
        // Tolak nilai placeholder default agar tidak memicu request 401 tak perlu ke Midtrans
        if (keyTrim.startsWith("TEMPEL_") || keyTrim.startsWith("GANTI_") || keyTrim.length() < 12)
        {
            return false;
        }
        return true;
    }

    // Method isMidtransSandbox untuk mengetahui apakah konfigurasi menggunakan lingkungan Sandbox
    public boolean isMidtransSandbox()
    {
        return midtransSandbox;
    }

    // =====================================================================
    // Endpoint Core API 1: Membuat Transaksi QRIS Dinamis (POST /v2/charge)
    // =====================================================================

    // Method buatTransaksiQrisMidtrans untuk mendaftarkan tagihan QRIS ke Midtrans Sandbox Core API
    public Map<String, Object> buatTransaksiQrisMidtrans(
        String orderId,
        BigDecimal grossAmount,
        String platNomor,
        String jenisKendaraan,
        String idSlot)
    {
        // Pastikan Server Key Midtrans telah dikonfigurasi sebelum memanggil API eksternal
        if (!isMidtransAktif())
        {
            return Map.of(
                "sukses", false,
                "status", "MIDTRANS_NOT_CONFIGURED",
                "pesan", "Server Key Midtrans Sandbox belum diisi pada application-midtrans.properties."
            );
        }

        // Midtrans mewajibkan gross_amount >= 1 Rupiah; Grace Period (Rp 0) tidak perlu ditagihkan ke Midtrans
        long nominalRupiah = (grossAmount != null) ? grossAmount.longValue() : 0L;
        if (nominalRupiah <= 0)
        {
            return Map.of(
                "sukses", false,
                "status", "GRACE_PERIOD_FREE",
                "pesan", "Nominal tagihan Rp 0 (Grace Period), tidak memerlukan charge Midtrans."
            );
        }

        try
        {
            // Menyusun payload JSON Core API Midtrans untuk metode pembayaran QRIS
            Map<String, Object> txDetails = new LinkedHashMap<>();
            txDetails.put("order_id", orderId);
            txDetails.put("gross_amount", nominalRupiah);

            Map<String, Object> qrisOpts = new LinkedHashMap<>();
            qrisOpts.put("acquirer", "gopay"); // Acquirer GoPay didukung penuh oleh Midtrans Sandbox QRIS Simulator

            Map<String, Object> expiryOpts = new LinkedHashMap<>();
            expiryOpts.put("expiry_duration", 15);
            expiryOpts.put("unit", "minute");

            String itemName = ("Parkir " + (jenisKendaraan != null ? jenisKendaraan : "MOBIL")
                + " " + (platNomor != null ? platNomor.trim() : "-"));
            if (itemName.length() > 50)
            {
                itemName = itemName.substring(0, 50);
            }
            Map<String, Object> itemDetail = new LinkedHashMap<>();
            itemDetail.put("id", "SLOT-" + (idSlot != null ? idSlot : "EXIT"));
            itemDetail.put("price", nominalRupiah);
            itemDetail.put("quantity", 1);
            itemDetail.put("name", itemName);

            Map<String, Object> payload = new LinkedHashMap<>();
            payload.put("payment_type", "qris");
            payload.put("transaction_details", txDetails);
            payload.put("qris", qrisOpts);
            payload.put("custom_expiry", expiryOpts);
            payload.put("item_details", List.of(itemDetail));

            String requestBody = objectMapper.writeValueAsString(payload);
            String endpoint = normalisasiBaseUrl() + "/v2/charge";

            // Membangun HttpClient & permintaan POST dengan autentikasi Basic Auth (Base64(serverKey + ":"))
            HttpClient client = HttpClient.newBuilder()
                .connectTimeout(Duration.ofMillis(timeoutMs))
                .build();

            HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create(endpoint))
                .timeout(Duration.ofMillis(timeoutMs))
                .header("Accept", "application/json")
                .header("Content-Type", "application/json")
                .header("Authorization", buatHeaderBasicAuth())
                .POST(HttpRequest.BodyPublishers.ofString(requestBody, StandardCharsets.UTF_8))
                .build();

            HttpResponse<String> response = client.send(request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            Map<String, Object> parsed = objectMapper.readValue(
                response.body(),
                new TypeReference<Map<String, Object>>() {}
            );

            String statusCode = String.valueOf(parsed.getOrDefault("status_code", String.valueOf(response.statusCode())));
            String statusMessage = String.valueOf(parsed.getOrDefault("status_message", ""));
            String txStatus = String.valueOf(parsed.getOrDefault("transaction_status", ""));

            // Kode status "201" menandakan transaksi QRIS berhasil dibuat di server Midtrans Sandbox
            if ("201".equals(statusCode) || "200".equals(statusCode))
            {
                String qrImageUrl = ekstrakUrlQrDariActions(parsed.get("actions"));
                String qrString = parsed.get("qr_string") != null ? String.valueOf(parsed.get("qr_string")) : "";

                Map<String, Object> result = new LinkedHashMap<>();
                result.put("sukses", true);
                result.put("status", "SUKSES");
                result.put("statusCode", statusCode);
                result.put("statusMessage", statusMessage);
                result.put("orderId", String.valueOf(parsed.getOrDefault("order_id", orderId)));
                result.put("transactionId", String.valueOf(parsed.getOrDefault("transaction_id", "")));
                result.put("transactionStatus", txStatus);
                result.put("expiryTime", parsed.get("expiry_time") != null ? String.valueOf(parsed.get("expiry_time")) : null);
                result.put("qrImageUrl", qrImageUrl);
                result.put("qrString", qrString);
                result.put("simulatorUrl", MIDTRANS_QRIS_SIMULATOR_URL);
                result.put("pesan", "Transaksi QRIS Midtrans Sandbox berhasil dibuat (" + orderId + ").");
                return result;
            }

            // Kembalikan informasi galat dari Midtrans secara terstruktur agar sistem dapat melakukan fallback aman
            Map<String, Object> err = new LinkedHashMap<>();
            err.put("sukses", false);
            err.put("status", "MIDTRANS_ERROR");
            err.put("statusCode", statusCode);
            err.put("pesan", "Midtrans menolak pembuatan QRIS (" + statusCode + "): " + statusMessage);
            return err;
        }
        catch (Exception ex)
        {
            System.err.println("[MIDTRANS-QRIS] Gagal memanggil /v2/charge: " + ex.getMessage());
            return Map.of(
                "sukses", false,
                "status", "MIDTRANS_UNREACHABLE",
                "pesan", "Gagal terhubung ke Midtrans Sandbox API: " + ex.getMessage()
            );
        }
    }

    // =====================================================================
    // Endpoint Core API 2: Cek Status Transaksi (GET /v2/{orderId}/status)
    // =====================================================================

    // Method cekStatusTransaksiMidtrans untuk memantau secara otomatis apakah pembayaran QRIS sudah berstatus settlement
    public Map<String, Object> cekStatusTransaksiMidtrans(String orderId)
    {
        if (!isMidtransAktif() || orderId == null || orderId.isBlank())
        {
            return Map.of("sukses", false, "transactionStatus", "UNKNOWN");
        }

        try
        {
            String encodedOrder = URLEncoder.encode(orderId.trim(), StandardCharsets.UTF_8);
            String endpoint = normalisasiBaseUrl() + "/v2/" + encodedOrder + "/status";

            HttpClient client = HttpClient.newBuilder()
                .connectTimeout(Duration.ofMillis(timeoutMs))
                .build();

            HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create(endpoint))
                .timeout(Duration.ofMillis(timeoutMs))
                .header("Accept", "application/json")
                .header("Authorization", buatHeaderBasicAuth())
                .GET()
                .build();

            HttpResponse<String> response = client.send(request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            Map<String, Object> parsed = objectMapper.readValue(
                response.body(),
                new TypeReference<Map<String, Object>>() {}
            );

            String statusCode = String.valueOf(parsed.getOrDefault("status_code", String.valueOf(response.statusCode())));
            String txStatus = String.valueOf(parsed.getOrDefault("transaction_status", "unknown"));

            Map<String, Object> result = new LinkedHashMap<>();
            result.put("sukses", "200".equals(statusCode) || "201".equals(statusCode));
            result.put("statusCode", statusCode);
            result.put("orderId", String.valueOf(parsed.getOrDefault("order_id", orderId)));
            result.put("transactionId", parsed.get("transaction_id") != null ? String.valueOf(parsed.get("transaction_id")) : null);
            result.put("transactionStatus", txStatus);
            result.put("settlementTime", parsed.get("settlement_time") != null ? String.valueOf(parsed.get("settlement_time")) : null);
            result.put("grossAmount", parsed.get("gross_amount") != null ? String.valueOf(parsed.get("gross_amount")) : null);
            result.put("paymentType", parsed.get("payment_type") != null ? String.valueOf(parsed.get("payment_type")) : null);
            result.put("lunas", isStatusLunas(txStatus));
            return result;
        }
        catch (Exception ex)
        {
            return Map.of(
                "sukses", false,
                "transactionStatus", "ERROR",
                "lunas", false,
                "pesan", ex.getMessage() != null ? ex.getMessage() : "Gagal cek status Midtrans."
            );
        }
    }

    // =====================================================================
    // Endpoint Core API 3: Batalkan Transaksi Pending (POST /v2/{orderId}/cancel)
    // =====================================================================

    // Method batalkanTransaksiMidtrans untuk membatalkan transaksi QRIS pending di sisi Midtrans saat sesi dibatalkan
    public void batalkanTransaksiMidtrans(String orderId)
    {
        if (!isMidtransAktif() || orderId == null || orderId.isBlank())
        {
            return;
        }
        try
        {
            String encodedOrder = URLEncoder.encode(orderId.trim(), StandardCharsets.UTF_8);
            String endpoint = normalisasiBaseUrl() + "/v2/" + encodedOrder + "/cancel";

            HttpClient client = HttpClient.newBuilder()
                .connectTimeout(Duration.ofMillis(timeoutMs))
                .build();

            HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create(endpoint))
                .timeout(Duration.ofMillis(timeoutMs))
                .header("Accept", "application/json")
                .header("Authorization", buatHeaderBasicAuth())
                .POST(HttpRequest.BodyPublishers.noBody())
                .build();

            client.send(request, HttpResponse.BodyHandlers.discarding());
        }
        catch (Exception ignored)
        {
            // Pembatalan sisi Midtrans bersifat best-effort agar tidak menghambat reset layar OLED lokal
        }
    }

    // =====================================================================
    // Verifikasi Signature Webhook & Helper Evaluasi Status Transaksi
    // =====================================================================

    // Method verifikasiSignatureWebhook untuk memvalidasi tanda tangan SHA-512 resmi notifikasi HTTP dari Midtrans
    public boolean verifikasiSignatureWebhook(String orderId, String statusCode, String grossAmount, String signatureKey)
    {
        if (!isMidtransAktif() || orderId == null || statusCode == null || grossAmount == null || signatureKey == null)
        {
            return false;
        }
        try
        {
            String raw = orderId + statusCode + grossAmount + serverKey.trim();
            MessageDigest md = MessageDigest.getInstance("SHA-512");
            byte[] digest = md.digest(raw.getBytes(StandardCharsets.UTF_8));
            StringBuilder hex = new StringBuilder(digest.length * 2);
            for (byte b : digest)
            {
                hex.append(String.format(Locale.ROOT, "%02x", b & 0xFF));
            }
            return hex.toString().equalsIgnoreCase(signatureKey.trim());
        }
        catch (Exception ex)
        {
            return false;
        }
    }

    // Method isStatusLunas untuk mengevaluasi apakah status transaksi Midtrans sudah dibayar penuh (settlement / capture)
    public boolean isStatusLunas(String transactionStatus)
    {
        if (transactionStatus == null) return false;
        String norm = transactionStatus.trim().toLowerCase(Locale.ROOT);
        return "settlement".equals(norm) || "capture".equals(norm);
    }

    // Method isStatusBatalAtauKadaluarsa untuk mengevaluasi apakah transaksi Midtrans tidak lagi dapat dibayar
    public boolean isStatusBatalAtauKadaluarsa(String transactionStatus)
    {
        if (transactionStatus == null) return false;
        String norm = transactionStatus.trim().toLowerCase(Locale.ROOT);
        return "expire".equals(norm) || "cancel".equals(norm) || "deny".equals(norm) || "failure".equals(norm);
    }

    // =====================================================================
    // Method Pembantu Internal
    // =====================================================================

    // Method buatHeaderBasicAuth untuk menyusun header Authorization HTTP Basic Midtrans (Base64(serverKey + ":"))
    private String buatHeaderBasicAuth()
    {
        String credentials = serverKey.trim() + ":";
        String encoded = Base64.getEncoder().encodeToString(credentials.getBytes(StandardCharsets.UTF_8));
        return "Basic " + encoded;
    }

    // Method ekstrakUrlQrDariActions untuk mengambil URL gambar QR Code (name="generate-qr-code") dari respons Midtrans
    @SuppressWarnings("unchecked")
    private String ekstrakUrlQrDariActions(Object actionsObj)
    {
        if (!(actionsObj instanceof List<?> actions))
        {
            return null;
        }
        for (Object item : actions)
        {
            if (item instanceof Map<?, ?> rawMap)
            {
                Map<String, Object> act = (Map<String, Object>) rawMap;
                String name = String.valueOf(act.getOrDefault("name", ""));
                if ("generate-qr-code".equalsIgnoreCase(name) || "generate-qr-code-v2".equalsIgnoreCase(name))
                {
                    Object url = act.get("url");
                    if (url != null && !String.valueOf(url).isBlank())
                    {
                        return String.valueOf(url);
                    }
                }
            }
        }
        return null;
    }

    // Method normalisasiBaseUrl untuk memastikan URL dasar API Midtrans tidak memiliki garis miring penutup ganda
    private String normalisasiBaseUrl()
    {
        String url = (baseUrl != null && !baseUrl.isBlank()) ? baseUrl.trim() : "https://api.sandbox.midtrans.com";
        return url.endsWith("/") ? url.substring(0, url.length() - 1) : url;
    }
}
