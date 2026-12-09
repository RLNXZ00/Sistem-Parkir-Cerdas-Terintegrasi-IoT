package com.spct.controller; // Nama package pengontrol REST API sistem

import com.spct.model.SlotCameraFrame; // Entitas frame kamera HP bersama di PostgreSQL
import com.spct.repository.SlotCameraFrameRepository; // Repositori tabel slot_camera_frame
import org.springframework.beans.factory.annotation.Autowired; // Injeksi dependensi Spring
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
import java.util.ArrayList; // Daftar dinamis IP LAN
import java.util.Base64; // Dekoder Base64 fallback payload JSON
import java.util.Comparator; // Pengurutan prioritas adapter jaringan
import java.util.Enumeration; // Iterator interface jaringan
import java.util.LinkedHashMap; // Map JSON terurut
import java.util.LinkedHashSet; // Himpunan terurut tanpa duplikasi
import java.util.List; // Koleksi daftar slot aktif
import java.util.Map; // Antarmuka Map
import java.util.Optional; // Pembungkus opsional
import java.util.Set; // Antarmuka Set
import java.util.TreeSet; // Set terurut alfabetis
import java.util.concurrent.ConcurrentHashMap; // Penyimpanan cache frame in-memory thread-safe

// Controller relay kamera HP browser per-slot parkir (Opsi 2: tanpa aplikasi tambahan di HP)
// Menyinkronkan frame terbaru via cache RAM lokal + PostgreSQL bersama agar SELURUH laptop tim
// yang terhubung ke database sama dapat melihat live kamera HP secara real-time lintas perangkat
@RestController
@RequestMapping("/api/slot-camera")
@CrossOrigin(origins = "*")
public class SlotCameraRelayController
{
    // Batas waktu kedaluwarsa frame (10 detik tanpa kiriman frame baru = kamera HP dianggap offline)
    private static final long STALE_TIMEOUT_MS = 10000L;
    // Interval minimal penulisan ke PostgreSQL per slot (~5-6 FPS ke DB bersama agar ringan dan tidak membebani DB)
    private static final long DB_SYNC_MIN_INTERVAL_MS = 180L;

    @Autowired
    private SlotCameraFrameRepository slotCameraFrameRepository;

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

    // Cache RAM lokal per kode slot untuk latensi 0ms pada laptop yang menerima stream langsung
    private final ConcurrentHashMap<String, FrameEntry> slotFrames = new ConcurrentHashMap<>();
    // Penanda stempel waktu sinkronisasi terakhir ke PostgreSQL per slot (throttling)
    private final ConcurrentHashMap<String, Long> lastDbWriteMs = new ConcurrentHashMap<>();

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

    // Menyimpan frame ke cache RAM lokal + menyinkronkan ke PostgreSQL bersama (throttled agar sangat ringan)
    private void storeFrame(String key, byte[] jpegBytes, long now)
    {
        slotFrames.put(key, new FrameEntry(jpegBytes, now));

        long prevWrite = lastDbWriteMs.getOrDefault(key, 0L);
        if (now - prevWrite >= DB_SYNC_MIN_INTERVAL_MS)
        {
            lastDbWriteMs.put(key, now);
            try
            {
                slotCameraFrameRepository.save(new SlotCameraFrame(key, jpegBytes, now));
            }
            catch (Exception ex)
            {
                System.err.println("[SLOT CAMERA DB] Gagal menyinkronkan frame slot " + key + " ke DB: " + ex.getMessage());
            }
        }
    }

    // Mengambil frame segar terbaru: prioritas cache RAM lokal, lalu fallback ke PostgreSQL bersama (untuk laptop tim lain)
    private FrameEntry resolveLatestFreshFrame(String key)
    {
        FrameEntry local = slotFrames.get(key);
        if (isFresh(local))
        {
            return local;
        }

        try
        {
            Optional<SlotCameraFrame> dbOpt = slotCameraFrameRepository.findById(key);
            if (dbOpt.isPresent())
            {
                SlotCameraFrame dbFrame = dbOpt.get();
                long ts = dbFrame.getUpdatedAtMs() != null ? dbFrame.getUpdatedAtMs() : 0L;
                if (dbFrame.getJpegBytes() != null
                    && dbFrame.getJpegBytes().length > 0
                    && (System.currentTimeMillis() - ts) <= STALE_TIMEOUT_MS)
                {
                    return new FrameEntry(dbFrame.getJpegBytes(), ts);
                }
            }
        }
        catch (Exception ignored)
        {
            // Abaikan error sesaat saat membaca DB
        }
        return null;
    }

    // Struktur kandidat IPv4 beserta skor prioritas agar selalu memilih IP Wi-Fi/Ethernet fisik (bukan WSL/vEthernet/VPN)
    private static class IpCandidate
    {
        final String ip;
        final int priority;

        IpCandidate(String ip, int priority)
        {
            this.ip = ip;
            this.priority = priority;
        }
    }

    // Mendeteksi seluruh alamat IPv4 LAN fisik laptop terurut berdasarkan prioritas (Wi-Fi 192.168.x.x tertinggi)
    private List<String> detectLanIpv4Candidates()
    {
        List<IpCandidate> candidates = new ArrayList<>();
        try
        {
            Enumeration<NetworkInterface> ifaces = NetworkInterface.getNetworkInterfaces();
            while (ifaces != null && ifaces.hasMoreElements())
            {
                NetworkInterface iface = ifaces.nextElement();
                if (!iface.isUp() || iface.isLoopback() || iface.isVirtual()) continue;

                String name = ((iface.getDisplayName() != null ? iface.getDisplayName() : "") + " " + iface.getName()).toLowerCase();
                boolean isVirtualAdapter = name.contains("vethernet") || name.contains("virtual")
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
                        if (isVirtualAdapter) score -= 100;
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
            // Fallback ke localhost bila enumerasi jaringan gagal
        }

        candidates.sort(Comparator.comparingInt((IpCandidate c) -> c.priority).reversed());
        Set<String> uniqueIps = new LinkedHashSet<>();
        for (IpCandidate c : candidates)
        {
            // Hanya masukkan IP non-virtual bila tersedia; bila semua virtual tetap simpan sebagai cadangan
            if (c.priority > -50 || uniqueIps.isEmpty())
            {
                uniqueIps.add(c.ip);
            }
        }
        if (uniqueIps.isEmpty())
        {
            uniqueIps.add("127.0.0.1");
        }
        return new ArrayList<>(uniqueIps);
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
        storeFrame(key, jpegBytes, now);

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
            storeFrame(key, decoded, now);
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
        lastDbWriteMs.remove(key);
        try
        {
            if (slotCameraFrameRepository.existsById(key))
            {
                slotCameraFrameRepository.deleteById(key);
            }
        }
        catch (Exception ignored)
        {
            // Abaikan bila baris sudah tidak ada
        }
        return ResponseEntity.ok(Map.of("ok", true, "idSlot", key, "status", "DISCONNECTED"));
    }

    // =====================================================================
    // Endpoint GET: Status kamera HP pada satu slot tertentu (cek RAM lokal + DB bersama)
    // =====================================================================
    @GetMapping("/{idSlot}/status")
    public ResponseEntity<Map<String, Object>> getSlotCameraStatus(@PathVariable String idSlot)
    {
        String key = normalizeSlotId(idSlot);
        long now = System.currentTimeMillis();
        Long lastUpdated = null;

        FrameEntry local = slotFrames.get(key);
        if (local != null)
        {
            lastUpdated = local.updatedAtMs;
        }

        // Cek juga timestamp di PostgreSQL bersama (tanpa mengunduh BYTEA) bila RAM lokal kosong/basi
        if (lastUpdated == null || (now - lastUpdated) > STALE_TIMEOUT_MS)
        {
            try
            {
                Long dbTs = slotCameraFrameRepository.findUpdatedAtMsByIdSlot(key);
                if (dbTs != null && (lastUpdated == null || dbTs > lastUpdated))
                {
                    lastUpdated = dbTs;
                }
            }
            catch (Exception ignored)
            {
                // Abaikan bila tabel belum siap
            }
        }

        boolean online = lastUpdated != null && (now - lastUpdated) <= STALE_TIMEOUT_MS;
        List<String> lanIps = detectLanIpv4Candidates();

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("idSlot", key);
        result.put("online", online);
        result.put("lastFrameAgoMs", lastUpdated != null ? (now - lastUpdated) : null);
        result.put("streamUrl", "/api/slot-camera/" + key + "/stream");
        result.put("frameUrl", "/api/slot-camera/" + key + "/frame");
        result.put("lanIp", lanIps.get(0));
        result.put("lanIps", lanIps);
        return ResponseEntity.ok(result);
    }

    // =====================================================================
    // Endpoint GET: Daftar seluruh slot yang sedang memiliki kamera HP aktif (RAM lokal + DB bersama)
    // =====================================================================
    @GetMapping("/active")
    public ResponseEntity<Map<String, Object>> getActiveSlotCameras()
    {
        long minTs = System.currentTimeMillis() - STALE_TIMEOUT_MS;
        Set<String> activeSet = new TreeSet<>();

        for (Map.Entry<String, FrameEntry> e : slotFrames.entrySet())
        {
            if (isFresh(e.getValue()))
            {
                activeSet.add(e.getKey());
            }
        }

        try
        {
            List<String> dbActive = slotCameraFrameRepository.findActiveSlotIds(minTs);
            if (dbActive != null)
            {
                activeSet.addAll(dbActive);
            }
        }
        catch (Exception ignored)
        {
            // Fallback ke daftar RAM lokal
        }

        List<String> lanIps = detectLanIpv4Candidates();
        Map<String, Object> res = new LinkedHashMap<>();
        res.put("activeSlots", new ArrayList<>(activeSet));
        res.put("count", activeSet.size());
        res.put("lanIp", lanIps.get(0));
        res.put("lanIps", lanIps);
        return ResponseEntity.ok(res);
    }

    // =====================================================================
    // Endpoint GET: Snapshot 1 frame JPEG terbaru untuk slot tertentu
    // =====================================================================
    @GetMapping(value = "/{idSlot}/frame", produces = MediaType.IMAGE_JPEG_VALUE)
    public ResponseEntity<byte[]> getLatestFrame(@PathVariable String idSlot)
    {
        String key = normalizeSlotId(idSlot);
        FrameEntry entry = resolveLatestFreshFrame(key);
        if (entry == null)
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
    // Mendukung streaming langsung dari RAM lokal (10 FPS) maupun lintas laptop via PostgreSQL bersama (~6 FPS)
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
                    FrameEntry local = slotFrames.get(key);
                    boolean fromLocal = isFresh(local);
                    FrameEntry entry = fromLocal ? local : resolveLatestFreshFrame(key);

                    if (entry != null)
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
                        if (idleTicks > 120)
                        {
                            break;
                        }
                    }

                    // Polling cepat 50ms bila dari RAM lokal, atau 160ms bila membaca dari PostgreSQL bersama
                    Thread.sleep(fromLocal ? 50 : 160);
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
