package com.spct.controller; // Nama package pengontrol REST API sistem

import org.springframework.http.CacheControl; // Kontrol header cache HTTP
import org.springframework.http.HttpHeaders; // Header HTTP standar
import org.springframework.http.MediaType; // Tipe MIME HTTP
import org.springframework.http.ResponseEntity; // Pembungkus respons HTTP
import org.springframework.web.bind.annotation.*; // Anotasi REST Controller Spring Web
import org.springframework.web.servlet.mvc.method.annotation.StreamingResponseBody; // Streaming MJPEG asinkron

import java.net.Inet4Address; // Alamat IPv4 LAN
import java.net.InetAddress; // Representasi alamat IP
import java.net.NetworkInterface; // Enumerasi kartu jaringan lokal
import java.nio.charset.StandardCharsets; // Encoding ASCII/UTF-8 untuk boundary MJPEG
import java.util.Base64; // Dekoder Base64 fallback payload JSON
import java.util.Enumeration; // Iterator interface jaringan
import java.util.LinkedHashMap; // Map JSON terurut
import java.util.List; // Koleksi daftar slot aktif
import java.util.Map; // Antarmuka Map
import java.util.concurrent.ConcurrentHashMap; // Penyimpanan frame kamera in-memory thread-safe
import java.util.stream.Collectors; // Kolektor stream Java

// Controller relay kamera HP browser per-slot parkir (Opsi 2: tanpa aplikasi tambahan di HP)
// Menerima frame JPEG dari browser HP lalu mengalirkannya secara live MJPEG ke pop-up Kamera Pemantau Slot
@RestController
@RequestMapping("/api/slot-camera")
@CrossOrigin(origins = "*")
public class SlotCameraRelayController
{
    // Batas waktu kedaluwarsa frame (6 detik tanpa kiriman frame baru = kamera HP dianggap offline)
    private static final long STALE_TIMEOUT_MS = 6000L;

    // Struktur data ringkas penyimpan byte JPEG terakhir dan stempel waktu pembaruannya
    private static class FrameEntry
    {
        final byte[] jpegBytes;
        final long updatedAtMs;

        FrameEntry(byte[] jpegBytes, long updatedAtMs)
        {
            this.jpegBytes = jpegBytes;
            this.updatedAtMs = updatedAtMs;
        }
    }

    // Penyimpanan frame terbaru per kode slot (contoh: "B1-01", "M1-01")
    private final ConcurrentHashMap<String, FrameEntry> slotFrames = new ConcurrentHashMap<>();

    // Normalisasi kode slot agar konsisten huruf kapital tanpa spasi berlebih
    private String normalizeSlotId(String rawId)
    {
        return rawId == null ? "" : rawId.trim().toUpperCase();
    }

    // Mengecek apakah frame pada slot masih segar (belum melewati STALE_TIMEOUT_MS)
    private boolean isFresh(FrameEntry entry)
    {
        return entry != null
            && entry.jpegBytes != null
            && entry.jpegBytes.length > 0
            && (System.currentTimeMillis() - entry.updatedAtMs) <= STALE_TIMEOUT_MS;
    }

    // Mendeteksi alamat IPv4 LAN aktif laptop (misal 192.168.100.15) agar mudah dibuat QR Code untuk HP
    private String detectLanIpv4()
    {
        String fallback = null;
        try
        {
            Enumeration<NetworkInterface> ifaces = NetworkInterface.getNetworkInterfaces();
            while (ifaces != null && ifaces.hasMoreElements())
            {
                NetworkInterface iface = ifaces.nextElement();
                if (!iface.isUp() || iface.isLoopback() || iface.isVirtual()) continue;
                String name = (iface.getDisplayName() + " " + iface.getName()).toLowerCase();
                boolean isVirtualAdapter = name.contains("virtual") || name.contains("vmware")
                    || name.contains("vbox") || name.contains("wsl") || name.contains("hyper-v")
                    || name.contains("docker") || name.contains("radmin") || name.contains("zerotier");

                Enumeration<InetAddress> addrs = iface.getInetAddresses();
                while (addrs.hasMoreElements())
                {
                    InetAddress addr = addrs.nextElement();
                    if (addr instanceof Inet4Address && !addr.isLoopbackAddress() && !addr.isLinkLocalAddress())
                    {
                        String ip = addr.getHostAddress();
                        if (!isVirtualAdapter && (ip.startsWith("192.168.") || ip.startsWith("10.") || ip.startsWith("172.")))
                        {
                            return ip;
                        }
                        if (fallback == null)
                        {
                            fallback = ip;
                        }
                    }
                }
            }
        }
        catch (Exception ignored)
        {
            // Fallback ke localhost bila enumerasi jaringan gagal
        }
        return fallback != null ? fallback : "127.0.0.1";
    }

    // =====================================================================
    // Endpoint POST: Menerima frame JPEG biner langsung dari browser HP
    // =====================================================================
    @PostMapping(value = "/{idSlot}/frame", consumes = { MediaType.IMAGE_JPEG_VALUE, MediaType.APPLICATION_OCTET_STREAM_VALUE })
    public ResponseEntity<Map<String, Object>> uploadRawFrame(
        @PathVariable String idSlot,
        @RequestBody byte[] jpegBytes)
    {
        String key = normalizeSlotId(idSlot);
        if (key.isEmpty() || jpegBytes == null || jpegBytes.length == 0)
        {
            return ResponseEntity.badRequest().body(Map.of("ok", false, "pesan", "Frame kosong atau ID slot tidak valid."));
        }

        long now = System.currentTimeMillis();
        slotFrames.put(key, new FrameEntry(jpegBytes, now));

        return ResponseEntity.ok(Map.of(
            "ok", true,
            "idSlot", key,
            "size", jpegBytes.length,
            "timestamp", now
        ));
    }

    // =====================================================================
    // Endpoint POST: Alternatif menerima frame JPEG dalam format JSON Base64
    // =====================================================================
    @PostMapping(value = "/{idSlot}/frame", consumes = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Object>> uploadBase64Frame(
        @PathVariable String idSlot,
        @RequestBody Map<String, String> payload)
    {
        String key = normalizeSlotId(idSlot);
        String rawImage = payload != null ? payload.get("image") : null;
        if (key.isEmpty() || rawImage == null || rawImage.isBlank())
        {
            return ResponseEntity.badRequest().body(Map.of("ok", false, "pesan", "Payload gambar base64 kosong."));
        }

        try
        {
            String base64Part = rawImage.contains(",") ? rawImage.substring(rawImage.indexOf(',') + 1) : rawImage;
            byte[] decoded = Base64.getDecoder().decode(base64Part);
            long now = System.currentTimeMillis();
            slotFrames.put(key, new FrameEntry(decoded, now));
            return ResponseEntity.ok(Map.of("ok", true, "idSlot", key, "size", decoded.length, "timestamp", now));
        }
        catch (IllegalArgumentException ex)
        {
            return ResponseEntity.badRequest().body(Map.of("ok", false, "pesan", "Format base64 gambar tidak valid."));
        }
    }

    // =====================================================================
    // Endpoint DELETE: Memutus sesi kamera HP pada slot tertentu secara bersih
    // =====================================================================
    @DeleteMapping("/{idSlot}")
    public ResponseEntity<Map<String, Object>> disconnectSlotCamera(@PathVariable String idSlot)
    {
        String key = normalizeSlotId(idSlot);
        slotFrames.remove(key);
        return ResponseEntity.ok(Map.of("ok", true, "idSlot", key, "status", "DISCONNECTED"));
    }

    // =====================================================================
    // Endpoint GET: Status kamera HP pada satu slot tertentu
    // =====================================================================
    @GetMapping("/{idSlot}/status")
    public ResponseEntity<Map<String, Object>> getSlotCameraStatus(@PathVariable String idSlot)
    {
        String key = normalizeSlotId(idSlot);
        FrameEntry entry = slotFrames.get(key);
        boolean online = isFresh(entry);

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("idSlot", key);
        result.put("online", online);
        result.put("lastFrameAgoMs", entry != null ? (System.currentTimeMillis() - entry.updatedAtMs) : null);
        result.put("streamUrl", "/api/slot-camera/" + key + "/stream");
        result.put("frameUrl", "/api/slot-camera/" + key + "/frame");
        result.put("lanIp", detectLanIpv4());
        return ResponseEntity.ok(result);
    }

    // =====================================================================
    // Endpoint GET: Daftar seluruh slot yang sedang memiliki kamera HP aktif + IP LAN laptop
    // =====================================================================
    @GetMapping("/active")
    public ResponseEntity<Map<String, Object>> getActiveSlotCameras()
    {
        List<String> activeSlots = slotFrames.entrySet().stream()
            .filter(e -> isFresh(e.getValue()))
            .map(Map.Entry::getKey)
            .sorted()
            .collect(Collectors.toList());

        Map<String, Object> res = new LinkedHashMap<>();
        res.put("activeSlots", activeSlots);
        res.put("count", activeSlots.size());
        res.put("lanIp", detectLanIpv4());
        return ResponseEntity.ok(res);
    }

    // =====================================================================
    // Endpoint GET: Snapshot 1 frame JPEG terbaru untuk slot tertentu
    // =====================================================================
    @GetMapping(value = "/{idSlot}/frame", produces = MediaType.IMAGE_JPEG_VALUE)
    public ResponseEntity<byte[]> getLatestFrame(@PathVariable String idSlot)
    {
        String key = normalizeSlotId(idSlot);
        FrameEntry entry = slotFrames.get(key);
        if (!isFresh(entry))
        {
            return ResponseEntity.notFound().build();
        }
        return ResponseEntity.ok()
            .cacheControl(CacheControl.noStore())
            .contentType(MediaType.IMAGE_JPEG)
            .body(entry.jpegBytes);
    }

    // =====================================================================
    // Endpoint GET: Siaran langsung MJPEG untuk ditampilkan di pop-up Kamera Pemantau Slot
    // =====================================================================
    @GetMapping("/{idSlot}/stream")
    public ResponseEntity<StreamingResponseBody> streamSlotCamera(@PathVariable String idSlot)
    {
        String key = normalizeSlotId(idSlot);

        StreamingResponseBody stream = outputStream -> {
            long lastSentTs = 0L;
            int idleTicks = 0;

            try
            {
                while (true)
                {
                    FrameEntry entry = slotFrames.get(key);
                    if (isFresh(entry))
                    {
                        idleTicks = 0;
                        if (entry.updatedAtMs != lastSentTs)
                        {
                            lastSentTs = entry.updatedAtMs;
                            byte[] jpeg = entry.jpegBytes;
                            String header = "--frame\r\n"
                                + "Content-Type: image/jpeg\r\n"
                                + "Content-Length: " + jpeg.length + "\r\n\r\n";
                            outputStream.write(header.getBytes(StandardCharsets.US_ASCII));
                            outputStream.write(jpeg);
                            outputStream.write("\r\n".getBytes(StandardCharsets.US_ASCII));
                            outputStream.flush();
                        }
                    }
                    else
                    {
                        idleTicks++;
                        // Hentikan stream dengan bersih bila kamera HP terputus lebih dari ~8 detik
                        if (idleTicks > 160)
                        {
                            break;
                        }
                    }
                    Thread.sleep(50);
                }
            }
            catch (Exception ignored)
            {
                // Browser menutup pop-up atau koneksi terputus secara normal
            }
        };

        HttpHeaders headers = new HttpHeaders();
        headers.set(HttpHeaders.CONTENT_TYPE, "multipart/x-mixed-replace; boundary=frame");
        headers.setCacheControl("no-store, no-cache, must-revalidate, max-age=0");
        headers.setPragma("no-cache");

        return ResponseEntity.ok().headers(headers).body(stream);
    }
}
