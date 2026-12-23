package com.spct.service; // Nama package dari modul layanan logika bisnis sistem SPCT IoT

// Import pustaka ZXing untuk pembangkitan matriks QR Code standar ISO/IEC 18004
import com.google.zxing.EncodeHintType;
import com.google.zxing.WriterException;
import com.google.zxing.qrcode.decoder.ErrorCorrectionLevel;
import com.google.zxing.qrcode.encoder.ByteMatrix;
import com.google.zxing.qrcode.encoder.Encoder;
import com.google.zxing.qrcode.encoder.QRCode;
// Import anotasi konfigurasi dan layanan Spring Framework
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

// Import utilitas Java untuk nominal desimal, jaringan LAN, waktu, koleksi map, dan ID unik
import java.math.BigDecimal;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.NetworkInterface;
import java.nio.charset.StandardCharsets;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.EnumMap;
import java.util.Enumeration;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

// Kelas layanan publik PaymentGatewayQrisService untuk membangkitkan payload QRIS dan bitmap QR Code bagi OLED ESP32 serta Web Dashboard
@Service // Menandai kelas ini sebagai Spring Service Bean
public class PaymentGatewayQrisService
{
    // Format stempel tanggal ringkas untuk pembuatan kode invoice QRIS
    private static final DateTimeFormatter INVOICE_DATE_FMT = DateTimeFormatter.ofPattern("yyyyMMddHHmm");

    // Nama merchant QRIS dari application.properties (default: SPCT SMART PARKING)
    @Value("${spct.payment.qris.merchant-name:SPCT SMART PARKING}")
    private String merchantName;

    // Kota merchant QRIS dari application.properties (default: YOGYAKARTA)
    @Value("${spct.payment.qris.merchant-city:YOGYAKARTA}")
    private String merchantCity;

    // Nomor National Merchant ID (NMID) QRIS dari application.properties
    @Value("${spct.payment.qris.nmid:ID1025000001234}")
    private String merchantNmid;

    // Nomor Merchant PAN (Primary Account Number) QRIS dari application.properties
    @Value("${spct.payment.qris.merchant-pan:936005030000089824}")
    private String merchantPan;

    // Port server Spring Boot untuk menyusun URL QR pendek yang bisa dipindai langsung dari HP
    @Value("${server.port:8081}")
    private int serverPort;

    // Host/IP publik LAN opsional; bila kosong otomatis mendeteksi IP Wi-Fi fisik laptop
    @Value("${spct.payment.qris.public-host:}")
    private String configuredPublicHost;

    // =====================================================================
    // Method Utama: Bangkitkan Paket Data QRIS Dinamis & Bitmap OLED
    // =====================================================================

    // Method buatPaketPembayaranQris untuk membuat invoice, string EMVCo QRIS, dan matriks QR ringkas untuk layar OLED 128x64
    public Map<String, Object> buatPaketPembayaranQris(String platNomor, String jenisKendaraan, String idSlot, BigDecimal nominalTagihan)
    {
        // Normalisasi nilai plat nomor agar bersih dari spasi ganda dan huruf kecil
        String platBersih = (platNomor != null && !platNomor.isBlank())
            ? platNomor.trim().toUpperCase(Locale.ROOT)
            : "UNKNOWN";
        // Normalisasi nilai nominal tagihan menjadi bilangan bulat Rupiah >= 0
        long nominalRupiah = (nominalTagihan != null && nominalTagihan.compareTo(BigDecimal.ZERO) > 0)
            ? nominalTagihan.longValue()
            : 0L;
        // Normalisasi kode slot parkir
        String slotBersih = (idSlot != null && !idSlot.isBlank()) ? idSlot.trim().toUpperCase(Locale.ROOT) : "-";
        // Membuat kode referensi acak 6 karakter huruf kapital untuk identitas transaksi unik
        String kodeUnik = UUID.randomUUID().toString().replace("-", "").substring(0, 6).toUpperCase(Locale.ROOT);
        // Membentuk nomor invoice resmi transaksi QRIS
        String invoiceId = "QRIS-" + LocalDateTime.now().format(INVOICE_DATE_FMT) + "-" + kodeUnik;

        // 1. Bangun payload EMVCo QRIS dinamis lengkap beserta checksum CRC-16/CCITT-FALSE (standar Bank Indonesia)
        String qrisPayloadEmvco = bangunPayloadEmvcoQris(invoiceId, nominalRupiah);

        // 2. Bangun URL pendek berbasis IP Wi-Fi LAN (misal http://192.168.100.17:8081/p/A7K9M2, ~35 karakter)
        //    agar QR Code di OLED SSD1306 (29x29 skala 2x2 px) dapat BENAR-BENAR DIPINDAI kamera HP!
        String hostLan = deteksiHostLanUtama();
        String scanUrl = "http://" + hostLan + ":" + serverPort + "/p/" + kodeUnik;

        // 3. Encode scanUrl menjadi matriks QR Code nyata (ISO/IEC 18004) menggunakan Google ZXing
        QrBitmapResult bitmapOled = encodeMatriksQrKeHex(scanUrl);

        // 4. Susun map hasil lengkap yang dikonsumsi oleh OLED ESP32, Terminal Payment, dan Halaman Bayar HP
        Map<String, Object> paket = new LinkedHashMap<>();
        paket.put("qrisInvoiceId", invoiceId); // Nomor invoice unik transaksi QRIS
        paket.put("shortCode", kodeUnik); // Kode pendek 6 karakter untuk URL /p/{code}
        paket.put("scanUrl", scanUrl); // URL pendek siap pindai kamera HP (OLED & Terminal)
        paket.put("detectedLanIp", hostLan); // Alamat IP Wi-Fi LAN laptop yang terdeteksi
        paket.put("merchantName", merchantName); // Nama merchant pengelola parkir
        paket.put("merchantCity", merchantCity); // Kota lokasi merchant parkir
        paket.put("merchantNmid", merchantNmid); // Nomor identitas NMID merchant
        paket.put("platNomor", platBersih); // Nomor plat kendaraan terkait
        paket.put("jenisKendaraan", jenisKendaraan != null ? jenisKendaraan : "MOBIL"); // Kategori kendaraan
        paket.put("idSlot", slotBersih); // Kode slot parkir kendaraan
        paket.put("nominalTagihan", BigDecimal.valueOf(nominalRupiah)); // Nominal tagihan resmi dalam Rupiah
        paket.put("qrisPayload", qrisPayloadEmvco); // String EMVCo QRIS penuh untuk arsip
        paket.put("qrisCompactPayload", scanUrl); // URL pendek yang dikodekan langsung ke layar OLED fisik
        paket.put("qrSize", bitmapOled.size()); // Dimensi sisi matriks QR Code (29x29 modul -> 58x58 px pada OLED)
        paket.put("qrHex", bitmapOled.hexBits()); // Data bit-packed heksadesimal matriks QR Code siap kirim via MQTT
        paket.put("generatedAt", LocalDateTime.now().toString()); // Stempel waktu pembuatan QRIS
        return paket;
    }

    // =====================================================================
    // Deteksi Otomatis Alamat IPv4 Wi-Fi LAN Fisik (Anti WSL / VirtualBox / VPN)
    // =====================================================================

    // Record internal kandidat IPv4 beserta skor prioritas adapter fisik
    private record IpCandidate(String ip, int priority) {}

    // Method deteksiHostLanUtama untuk memilih host LAN terbaik (override properti atau IP Wi-Fi aktif)
    public String deteksiHostLanUtama()
    {
        if (configuredPublicHost != null && !configuredPublicHost.isBlank())
        {
            return configuredPublicHost.trim();
        }
        List<String> candidates = deteksiDaftarIpLan();
        return candidates.isEmpty() ? "127.0.0.1" : candidates.get(0);
    }

    // Method deteksiDaftarIpLan untuk mendeteksi seluruh IPv4 LAN fisik laptop terurut dari prioritas Wi-Fi tertinggi
    public List<String> deteksiDaftarIpLan()
    {
        List<IpCandidate> candidates = new ArrayList<>();
        try
        {
            Enumeration<NetworkInterface> ifaces = NetworkInterface.getNetworkInterfaces();
            while (ifaces != null && ifaces.hasMoreElements())
            {
                NetworkInterface iface = ifaces.nextElement();
                if (!iface.isUp() || iface.isLoopback() || iface.isVirtual()) continue;

                String name = ((iface.getDisplayName() != null ? iface.getDisplayName() : "") + " " + iface.getName())
                    .toLowerCase(Locale.ROOT);
                boolean isVirtual = name.contains("vethernet") || name.contains("virtual")
                    || name.contains("vmware") || name.contains("vbox") || name.contains("wsl")
                    || name.contains("hyper-v") || name.contains("docker") || name.contains("radmin")
                    || name.contains("zerotier") || name.contains("tailscale") || name.contains("hamachi")
                    || name.contains("wireguard") || name.contains("bluetooth") || name.contains("tap")
                    || name.contains("tun") || name.contains("npcap") || name.contains("loopback");

                boolean isWifi = name.contains("wi-fi") || name.contains("wifi") || name.contains("wlan") || name.contains("wireless");
                boolean isEthernet = name.contains("ethernet") || name.contains("eth") || name.contains("realtek") || name.contains("intel");

                Enumeration<InetAddress> addrs = iface.getInetAddresses();
                while (addrs.hasMoreElements())
                {
                    InetAddress addr = addrs.nextElement();
                    if (addr instanceof Inet4Address && !addr.isLoopbackAddress() && !addr.isLinkLocalAddress())
                    {
                        String ip = addr.getHostAddress();
                        int score = 0;
                        if (isVirtual) score -= 100;
                        if (isWifi) score += 50;
                        else if (isEthernet) score += 30;
                        if (ip.startsWith("192.168.")) score += 25;
                        else if (ip.startsWith("10.")) score += 15;
                        else if (ip.startsWith("172.")) score += 5;

                        candidates.add(new IpCandidate(ip, score));
                    }
                }
            }
        }
        catch (Exception ignored)
        {
            // Fallback ke 127.0.0.1 bila enumerasi antarmuka jaringan gagal
        }

        candidates.sort(Comparator.comparingInt(IpCandidate::priority).reversed());
        Set<String> uniqueIps = new LinkedHashSet<>();
        for (IpCandidate c : candidates)
        {
            if (c.priority() > -50 || uniqueIps.isEmpty())
            {
                uniqueIps.add(c.ip());
            }
        }
        if (uniqueIps.isEmpty())
        {
            uniqueIps.add("127.0.0.1");
        }
        return new ArrayList<>(uniqueIps);
    }

    // =====================================================================
    // Method Pembantu: Pembentukan String EMVCo QRIS & Checksum CRC-16
    // =====================================================================

    // Method bangunPayloadEmvcoQris untuk menyusun format TLV standar EMVCo QRIS dinamis beserta Tag 63 (CRC-16)
    private String bangunPayloadEmvcoQris(String invoiceId, long nominalRupiah)
    {
        // Sub-tag Merchant Account Information (Tag 26): GUI ID.CO.QRIS + PAN + ID Merchant
        String merchantAccountInfo = formatTlv("00", "ID.CO.QRIS.WWW")
            + formatTlv("01", batasiPanjang(merchantPan, 19))
            + formatTlv("02", batasiPanjang(merchantNmid, 15))
            + formatTlv("03", "UMI");

        // Sub-tag Additional Data Field (Tag 62): Nomor referensi invoice parkir
        String additionalData = formatTlv("01", batasiPanjang(invoiceId, 25));

        // Menyusun rangkaian TLV utama EMVCo QRIS sebelum Tag 63 (CRC)
        StringBuilder sb = new StringBuilder();
        sb.append(formatTlv("00", "01")); // Payload Format Indicator versi 01
        sb.append(formatTlv("01", "12")); // Point of Initiation Method: 12 = QRIS Dinamis (sekali pakai)
        sb.append(formatTlv("26", merchantAccountInfo)); // Informasi akun merchant QRIS
        sb.append(formatTlv("52", "7523")); // Merchant Category Code (7523 = Automobile Parking Lots & Garages)
        sb.append(formatTlv("53", "360")); // Kode mata uang ISO 4217 (360 = IDR Rupiah)
        if (nominalRupiah > 0)
        {
            sb.append(formatTlv("54", String.valueOf(nominalRupiah))); // Nominal transaksi dalam Rupiah
        }
        sb.append(formatTlv("58", "ID")); // Kode negara Indonesia
        sb.append(formatTlv("59", batasiPanjang(merchantName, 25))); // Nama merchant pada struk
        sb.append(formatTlv("60", batasiPanjang(merchantCity, 15))); // Kota merchant
        sb.append(formatTlv("62", additionalData)); // Referensi invoice transaksi parkir
        sb.append("6304"); // Header Tag 63 panjang 4 karakter untuk checksum CRC-16

        // Menghitung nilai CRC-16/CCITT-FALSE (polinomial 0x1021, initial 0xFFFF)
        String crcHex = hitungCrc16Ccitt(sb.toString());
        sb.append(crcHex);
        return sb.toString();
    }

    // Method formatTlv untuk memformat pasangan Tag-Length-Value sesuai spesifikasi EMVCo
    private String formatTlv(String tag, String value)
    {
        String safeVal = value != null ? value : "";
        return String.format(Locale.ROOT, "%s%02d%s", tag, safeVal.length(), safeVal);
    }

    // Method batasiPanjang untuk menjaga panjang teks agar tidak melebihi batas maksimum tag EMVCo
    private String batasiPanjang(String teks, int maxLen)
    {
        if (teks == null) return "";
        String trimmed = teks.trim();
        return trimmed.length() > maxLen ? trimmed.substring(0, maxLen) : trimmed;
    }

    // Method hitungCrc16Ccitt untuk menghitung checksum CRC-16/CCITT-FALSE 4 digit heksadesimal kapital
    private String hitungCrc16Ccitt(String data)
    {
        int crc = 0xFFFF;
        byte[] bytes = data.getBytes(StandardCharsets.UTF_8);
        for (byte b : bytes)
        {
            crc ^= (b & 0xFF) << 8;
            for (int bit = 0; bit < 8; bit++)
            {
                if ((crc & 0x8000) != 0)
                {
                    crc = ((crc << 1) ^ 0x1021) & 0xFFFF;
                }
                else
                {
                    crc = (crc << 1) & 0xFFFF;
                }
            }
        }
        return String.format(Locale.ROOT, "%04X", crc & 0xFFFF);
    }

    // =====================================================================
    // Method Pembantu: Encoding Matriks QR Code ke String Heksadesimal Ringkas
    // =====================================================================

    // Record internal QrBitmapResult untuk membungkus ukuran modul matriks QR dan representasi bit heksadesimal
    public record QrBitmapResult(int size, String hexBits) {}

    // Method encodeMatriksQrKeHex untuk mengubah string payload menjadi matriks QR biner terkompresi heksadesimal
    public QrBitmapResult encodeMatriksQrKeHex(String content)
    {
        try
        {
            // Menyiapkan konfigurasi encoding UTF-8 agar kompatibel lintas karakter
            Map<EncodeHintType, Object> hints = new EnumMap<>(EncodeHintType.class);
            hints.put(EncodeHintType.CHARACTER_SET, "UTF-8");

            // Menghasilkan objek QRCode dengan Error Correction Level L agar dimensi modul tetap ringkas (<= 29x29) bagi OLED 128x64
            QRCode qrCode = Encoder.encode(content, ErrorCorrectionLevel.L, hints);
            ByteMatrix matrix = qrCode.getMatrix();
            int size = matrix.getWidth();
            int totalBits = size * size;
            int totalBytes = (totalBits + 7) / 8;
            byte[] packed = new byte[totalBytes];

            // Memadatkan seluruh modul QR secara row-major (baris per baris, MSB-first tiap byte)
            int bitIndex = 0;
            for (int y = 0; y < size; y++)
            {
                for (int x = 0; x < size; x++)
                {
                    if (matrix.get(x, y) == 1)
                    {
                        int byteIdx = bitIndex / 8;
                        int bitPos = 7 - (bitIndex % 8);
                        packed[byteIdx] |= (byte) (1 << bitPos);
                    }
                    bitIndex++;
                }
            }

            // Mengonversi array byte menjadi string heksadesimal kapital yang aman dikirim melalui JSON MQTT
            StringBuilder hex = new StringBuilder(totalBytes * 2);
            for (byte b : packed)
            {
                hex.append(String.format(Locale.ROOT, "%02X", b & 0xFF));
            }
            return new QrBitmapResult(size, hex.toString());
        }
        catch (WriterException ex)
        {
            // Melempar pengecualian runtime deskriptif apabila proses encoding QR gagal
            throw new IllegalStateException("Gagal membangkitkan matriks QR Code QRIS: " + ex.getMessage(), ex);
        }
    }
}
