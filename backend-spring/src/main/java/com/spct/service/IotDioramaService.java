package com.spct.service; // Nama package modul layanan logika bisnis sistem SPCT IoT

// Import Jackson ObjectMapper dan TypeReference untuk parsing serta serialisasi JSON MQTT
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
// Import DTO hasil alokasi dan transaksi gerbang masuk/keluar
import com.spct.dto.HasilDeteksiKeluarDto;
import com.spct.dto.HasilDeteksiMasukDto;
import com.spct.dto.TitikRuteDto;
// Import entitas model dan enum sistem
import com.spct.model.JenisKendaraan;
import com.spct.model.LogOperasionalIoT;
import com.spct.model.MetodePembayaran;
import com.spct.model.SensorIoT;
import com.spct.model.SlotParkir;
import com.spct.model.StatusPembayaran;
import com.spct.model.StatusResolusi;
import com.spct.model.StatusSlot;
import com.spct.model.TransaksiParkir;
// Import repositori JPA yang dibutuhkan untuk sinkronisasi slot, sensor, transaksi, dan log
import com.spct.repository.LogOperasionalIoTRepository;
import com.spct.repository.SensorIoTRepository;
import com.spct.repository.SlotParkirRepository;
import com.spct.repository.TransaksiParkirRepository;
// Import anotasi siklus hidup bean PostConstruct dan PreDestroy
import jakarta.annotation.PostConstruct;
import jakarta.annotation.PreDestroy;
// Import pustaka Eclipse Paho MQTT Client v3
import org.eclipse.paho.client.mqttv3.IMqttDeliveryToken;
import org.eclipse.paho.client.mqttv3.MqttCallbackExtended;
import org.eclipse.paho.client.mqttv3.MqttClient;
import org.eclipse.paho.client.mqttv3.MqttConnectOptions;
import org.eclipse.paho.client.mqttv3.MqttMessage;
import org.eclipse.paho.client.mqttv3.persist.MemoryPersistence;
// Import anotasi dan helper Spring Framework
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Lazy;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

// Import utilitas Java standar untuk waktu, pemetaan, dan concurrency asinkron
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.text.NumberFormat;
import java.time.Duration;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

// Kelas layanan publik IotDioramaService sebagai jembatan MQTT ESP32, pengelola mode FULL_APP <-> IOT_DIORAMA, dan logika Auto-Full
@Service // Menandai kelas ini sebagai komponen Spring Service
public class IotDioramaService
{
    // =====================================================================
    // Konstanta Kontrak Pemetaan Diorama 4 Slot & 4 Gerbang Fisik
    // =====================================================================

    // Daftar urutan 4 slot fisik diorama yang terhubung ke sensor ultrasonik us1..us4 dan LED MKH 1..4
    // Pemetaan fisik terkalibrasi: us1/LED1=Motor 2 (M1-02), us2/LED2=Motor 1 (M1-01), us3/LED3=Mobil 2 (B1-02), us4/LED4=Mobil 1 (B1-01)
    public static final String[] DIORAMA_SLOTS = { "M1-02", "M1-01", "B1-02", "B1-01" };
    // Daftar urutan 4 gerbang fisik diorama yang terhubung ke Push Button, Servo, dan OLED kanal 0..3
    public static final String[] DIORAMA_GATES = { "PG-IN-MOB", "PG-IN-MOT", "PG-OUT-MOB", "PG-OUT-MOT" };

    // Konstanta mode simulasi sistem utama dan mode diorama hardware
    public static final String MODE_FULL_APP = "FULL_APP";
    public static final String MODE_IOT_DIORAMA = "IOT_DIORAMA";

    // Konstanta kode warna string LED MKH sesuai kontrak protokol tim
    public static final String LED_OFF = "OFF";
    public static final String LED_KUNING = "KUNING";
    public static final String LED_HIJAU = "HIJAU";
    public static final String LED_MERAH_KEDIP = "MERAH_KEDIP";

    // Jumlah siklus telemetri berturut-turut (~1 detik pada interval 500ms) untuk debounce sensor fisik
    private static final int DEBOUNCE_CYCLES = 2;

    // =====================================================================
    // Injeksi Repository, Service Utama, & Konfigurasi Properti
    // =====================================================================

    @Autowired
    private SlotParkirRepository slotParkirRepository; // Akses tabel slot_parkir

    @Autowired
    private LogOperasionalIoTRepository logOperasionalIoTRepository; // Akses tabel log_operasional_iot

    @Autowired
    private SensorIoTRepository sensorIoTRepository; // Akses tabel sensor_iot

    @Autowired
    private TransaksiParkirRepository transaksiParkirRepository; // Akses tabel transaksi_parkir

    @Lazy // Mencegah circular dependency antara IotDioramaService dan MonitoringFisikService
    @Autowired
    private MonitoringFisikService monitoringFisikService; // Pemroses telemetri & siaran WebSocket denah

    @Lazy // Mencegah circular dependency antara IotDioramaService dan DeteksiPlatService
    @Autowired
    private DeteksiPlatService deteksiPlatService; // Orkestrator ALPR & transaksi masuk/keluar

    @Lazy // Mencegah circular dependency antara IotDioramaService dan TransaksiPembayaranService
    @Autowired
    private TransaksiPembayaranService transaksiPembayaranService; // Kalkulator tarif resmi & pembebasan slot

    @Autowired(required = false)
    private SimpMessagingTemplate messagingTemplate; // Pengirim broadcast WebSocket ke Dashboard Web

    @Autowired
    private PaymentGatewayQrisService paymentGatewayQrisService; // Layanan pembangkit QRIS EMVCo & bitmap QR Code OLED

    @Autowired
    private MidtransQrisService midtransQrisService; // Layanan integrasi Midtrans Sandbox Core API (charge, polling, & webhook)

    // Konfigurasi properti awal dari application.properties
    @Value("${spct.iot.mode:FULL_APP}")
    private String configuredMode;

    @Value("${spct.iot.mqtt.enabled:true}")
    private boolean mqttEnabled;

    @Value("${spct.iot.mqtt.broker:tcp://192.168.100.17:1883}")
    private String mqttBrokerUrl;

    @Value("${spct.iot.mqtt.base-topic:esp32/parkir/proyek4}")
    private String mqttBaseTopic;

    @Value("${spct.iot.ultrasonic-threshold-cm:6.0}")
    private double ultrasonicThresholdCm;

    @Value("${spct.iot.servo-autoclose-ms:5000}")
    private int servoAutoCloseMs;

    // =====================================================================
    // State Runtime Thread-Safe (Telemetri, MQTT, Debounce, Event Kiosk)
    // =====================================================================

    // Objek Jackson ObjectMapper untuk membaca dan menulis payload JSON MQTT
    private final ObjectMapper objectMapper = new ObjectMapper();
    // Executor multi-thread ringan untuk memproses event tombol, subscribe MQTT, & HTTP ALPR tanpa saling memblokir
    private final ExecutorService eventExecutor = Executors.newFixedThreadPool(4, r -> {
        Thread t = new Thread(r, "spct-iot-event-worker");
        t.setDaemon(true);
        return t;
    });
    // Penjadwal ringan untuk mengembalikan OLED ke tampilan awal secara otomatis saat durasi buka palang berakhir
    private final ScheduledExecutorService oledResetScheduler = Executors.newSingleThreadScheduledExecutor(r -> {
        Thread t = new Thread(r, "spct-oled-reset-scheduler");
        t.setDaemon(true);
        return t;
    });
    // Lock cepat khusus array state in-memory (telemetri & debounce) agar thread callback MQTT tidak pernah tertahan query DB
    private final Object stateLock = new Object();
    // Lock terpisah khusus operasi query database Auto-Full agar tidak memblokir telemetri MQTT
    private final Object autoFullLock = new Object();
    // Lock khusus pelunasan QRIS agar auto-polling Midtrans, webhook, dan konfirmasi manual tidak pernah bentrok ganda
    private final Object midtransConfirmLock = new Object();

    // Klien MQTT Eclipse Paho
    private volatile MqttClient mqttClient;
    // Penanda agar pesan kegagalan koneksi broker MQTT tidak memenuhi log konsol saat broker mati
    private volatile boolean offlineLoggedOnce = false;

    // Mode simulasi aktif saat ini ('FULL_APP' atau 'IOT_DIORAMA')
    private volatile String modeAktif = MODE_FULL_APP;
    // Flag status penuh untuk masing-masing kategori kendaraan pada mode IOT_DIORAMA
    private volatile boolean fullMobil = false;
    private volatile boolean fullMotor = false;

    // Array data telemetri langsung dari topik telemetry ESP32 (4 sensor ultrasonik, LED, servo, OLED)
    private final double[] jarakSensorCm = new double[] { 0.0, 0.0, 0.0, 0.0 };
    private final String[] statusSensorUs = new String[] { "WAIT", "WAIT", "WAIT", "WAIT" };
    private final String[] statusLedTerakhir = new String[] { LED_OFF, LED_OFF, LED_OFF, LED_OFF };
    // Warna LED aktual yang dilaporkan balik oleh ESP32 melalui paket telemetri untuk mekanisme self-healing LED
    private final String[] ledAktualEsp32 = new String[] { LED_OFF, LED_OFF, LED_OFF, LED_OFF };
    private final int[] sudutServoDeg = new int[] { 90, 90, 90, 90 };
    private final boolean[] servoTerbuka = new boolean[] { false, false, false, false };
    private final String[] oledTextTerakhir = new String[] { "STANDBY", "STANDBY", "STANDBY", "STANDBY" };
    private final String[] lastOledSignature = new String[] { "", "", "", "" };
    private final long[] oledCustomUntilMs = new long[] { 0L, 0L, 0L, 0L };
    // Penanda apakah layar OLED pada gerbang 1..4 sedang menampilkan QR Code QRIS menunggu konfirmasi petugas
    private final boolean[] oledQrAktif = new boolean[] { false, false, false, false };

    // Pelacak debounce 2 siklus berturut-turut per sensor fisik (indeks 0..3)
    private final boolean[] prevRawTerdeteksi = new boolean[] { false, false, false, false };
    private final int[] streakSama = new int[] { 0, 0, 0, 0 };
    private final String[] statusStabilTerkirim = new String[] { "KOSONG", "KOSONG", "KOSONG", "KOSONG" };

    // Stempel waktu diterimanya telemetri MQTT terakhir dari ESP32
    private volatile LocalDateTime lastTelemetryAt = null;
    // Cache event gerbang masuk terakhir untuk dibaca Kiosk Masuk (GET /api/iot/last-entry)
    private volatile Map<String, Object> lastEntryEvent = buatEmptyEntryEvent();
    // Cache sesi pembayaran keluar aktif untuk dibaca Kiosk Keluar & Dashboard Petugas (GET /api/iot/pending-exit)
    private volatile Map<String, Object> pendingExitSession = buatEmptyPendingExit();
    // Cache transaksi keluar QRIS/E-Money terakhir yang baru dilunasi agar Kiosk Keluar langsung beralih ke layar sukses
    private volatile Map<String, Object> lastConfirmedExit = null;
    // Cache transaksi keluar E-Money terakhir yang gagal saldo kurang agar Kiosk Keluar langsung beralih ke layar gagal
    private volatile Map<String, Object> lastFailedExit = null;
    // Cache daftar status LED terakhir yang dikirim untuk mencegah duplikasi publikasi MQTT berlebihan
    private String lastPublishedLedsSignature = "";

    // =====================================================================
    // Lifecycle Inisialisasi & Penutupan Koneksi MQTT (Boot-Safe)
    // =====================================================================

    // Method init dijalankan otomatis setelah Spring selesai merakit dependensi IotDioramaService
    @PostConstruct
    public void init()
    {
        // Tetapkan mode awal dari konfigurasi properties dengan fallback aman ke FULL_APP
        this.modeAktif = MODE_IOT_DIORAMA.equalsIgnoreCase(configuredMode) ? MODE_IOT_DIORAMA : MODE_FULL_APP;

        // Jika layanan MQTT diaktifkan, jalankan percobaan koneksi di background thread agar tidak menghambat startup Spring Boot
        if (mqttEnabled)
        {
            eventExecutor.submit(this::hubungkanMqttAman);
        }
        else
        {
            System.out.println("[IOT-MQTT] Layanan MQTT dinonaktifkan melalui konfigurasi (spct.iot.mqtt.enabled=false).");
        }
    }

    // Scheduler berkala setiap 5 detik untuk menjaga dan menyambungkan ulang koneksi broker MQTT secara otomatis
    @Scheduled(fixedDelay = 5000, initialDelay = 5000)
    public void jagaKoneksiMqtt()
    {
        // Abaikan penjadwalan bila integrasi MQTT tidak diaktifkan
        if (!mqttEnabled)
        {
            return;
        }
        // Periksa apakah client belum dibuat atau sedang terputus dari broker MQTT
        if (mqttClient == null || !mqttClient.isConnected())
        {
            hubungkanMqttAman();
        }
    }

    // Scheduler berkala setiap 2 detik saat mode IOT_DIORAMA aktif untuk memastikan LED MKH & OLED pulih seketika pasca resolusi anomali
    @Scheduled(fixedDelay = 2000, initialDelay = 5000)
    public void sinkronkanPeriodikDiorama()
    {
        if (MODE_IOT_DIORAMA.equals(modeAktif))
        {
            sinkronkanLedDanOledKeEsp32();
        }
    }

    // Method destroy untuk memutus koneksi MQTT dan menghentikan worker thread secara bersih saat aplikasi dimatikan
    @PreDestroy
    public void destroy()
    {
        // Hentikan eksekutor event background dan penjadwal reset OLED
        eventExecutor.shutdownNow();
        oledResetScheduler.shutdownNow();
        // Tutup koneksi client MQTT bila masih aktif
        if (mqttClient != null)
        {
            try
            {
                if (mqttClient.isConnected())
                {
                    mqttClient.disconnect();
                }
                mqttClient.close();
            }
            catch (Exception ignored)
            {
                // Abaikan galat saat proses shutdown server
            }
        }
    }

    // Method hubungkanMqttAman untuk melakukan koneksi ke broker MQTT tanpa melemparkan exception keluar
    private synchronized void hubungkanMqttAman()
    {
        // Jika klien sudah terhubung, tidak perlu menginisiasi koneksi ulang
        if (mqttClient != null && mqttClient.isConnected())
        {
            return;
        }

        try
        {
            // Tutup instansi klien MQTT lama yang terputus sebelum membuat klien baru agar tidak terjadi bentrok reconnect
            if (mqttClient != null)
            {
                try
                {
                    mqttClient.close();
                }
                catch (Exception ignored)
                {
                    // Abaikan galat saat menutup instansi klien lama
                }
                mqttClient = null;
            }

            // Buat client ID unik dengan MemoryPersistence agar tidak membuat file lock paho di folder kerja
            String clientId = "spct-backend-" + UUID.randomUUID().toString().substring(0, 8);
            MqttClient client = new MqttClient(mqttBrokerUrl, clientId, new MemoryPersistence());

            // Atur opsi koneksi MQTT dengan keep-alive 60 detik agar tidak mudah terputus saat query DB LAN sibuk
            MqttConnectOptions options = new MqttConnectOptions();
            options.setCleanSession(true);
            options.setAutomaticReconnect(true);
            options.setConnectionTimeout(5);
            options.setKeepAliveInterval(60);

            // Pasang callback penerima pesan dan status koneksi MQTT
            client.setCallback(new MqttCallbackExtended()
            {
                @Override
                public void connectComplete(boolean reconnect, String serverURI)
                {
                    offlineLoggedOnce = false;
                    // Reset cache OLED & LED agar seluruh 4 layar OLED dan LED langsung tersinkron saat terhubung/reconnect
                    lastPublishedLedsSignature = "";
                    Arrays.fill(lastOledSignature, "");
                    System.out.println("[IOT-MQTT] " + (reconnect ? "Tersambung kembali" : "Terhubung") + " ke broker MQTT: " + serverURI);
                    // Jalankan subscribe secara asinkron di luar callback thread Paho untuk mencegah deadlock/Connection lost
                    eventExecutor.submit(() -> {
                        subscribeTopikEsp32(client);
                        if (MODE_IOT_DIORAMA.equals(modeAktif))
                        {
                            sinkronkanLedDanOledKeEsp32();
                        }
                    });
                }

                @Override
                public void connectionLost(Throwable cause)
                {
                    if (!offlineLoggedOnce)
                    {
                        System.out.println("[IOT-MQTT] Koneksi ke broker MQTT terputus (" + (cause != null ? cause.getMessage() : "unknown") + "). Mencoba reconnect otomatis...");
                        offlineLoggedOnce = true;
                    }
                }

                @Override
                public void messageArrived(String topic, MqttMessage message)
                {
                    // Konversi payload biner MQTT menjadi string UTF-8 lalu proses sesuai nama topik
                    String payload = new String(message.getPayload(), StandardCharsets.UTF_8);
                    tanganiPesanMqttMasuk(topic, payload);
                }

                @Override
                public void deliveryComplete(IMqttDeliveryToken token)
                {
                    // Tidak diperlukan aksi khusus setelah pengiriman pesan MQTT selesai
                }
            });

            // Eksekusi koneksi ke broker MQTT lokal
            client.connect(options);
            this.mqttClient = client;
        }
        catch (Exception ex)
        {
            // Catat peringatan hanya sekali agar konsol Spring Boot tetap bersih saat broker mati
            if (!offlineLoggedOnce)
            {
                System.out.println("[IOT-MQTT] Broker MQTT (" + mqttBrokerUrl + ") belum aktif (" + ex.getMessage() + "). Sistem utama tetap berjalan normal di mode " + modeAktif + ".");
                offlineLoggedOnce = true;
            }
        }
    }

    // Method pembantu subscribeTopikEsp32 untuk berlangganan topik telemetry dan event dari ESP32
    private void subscribeTopikEsp32(MqttClient client)
    {
        try
        {
            String base = normalisasiBaseTopic();
            client.subscribe(base + "/telemetry", 0);
            client.subscribe(base + "/event", 1);
            System.out.println("[IOT-MQTT] Subscribe aktif pada " + base + "/telemetry & " + base + "/event");
        }
        catch (Exception ex)
        {
            System.err.println("[IOT-MQTT] Gagal subscribe topik ESP32: " + ex.getMessage());
        }
    }

    // =====================================================================
    // Pemrosesan Pesan MQTT Masuk (/telemetry & /event)
    // =====================================================================

    // Method tanganiPesanMqttMasuk untuk mengarahkan pesan JSON berdasarkan topik MQTT
    private void tanganiPesanMqttMasuk(String topic, String payload)
    {
        try
        {
            Map<String, Object> json = objectMapper.readValue(payload, new TypeReference<Map<String, Object>>() {});
            String base = normalisasiBaseTopic();

            // Jika pesan berasal dari topik telemetry interval 500 ms
            if (topic.equals(base + "/telemetry"))
            {
                prosesTelemetryMqtt(json);
            }
            // Jika pesan berasal dari topik event instan (tekan tombol fisik gerbang)
            else if (topic.equals(base + "/event"))
            {
                // Jalankan pemrosesan tombol fisik secara asinkron dengan logging error agar kegagalan tidak pernah tertelan diam-diam
                eventExecutor.submit(() -> {
                    try
                    {
                        prosesEventTombolFisik(json);
                    }
                    catch (Throwable t)
                    {
                        System.err.println("[IOT-EVENT ERROR] Gagal memproses event tombol fisik: " + t.getMessage());
                        t.printStackTrace();
                    }
                });
            }
        }
        catch (Exception ex)
        {
            System.err.println("[IOT-MQTT] Gagal mengurai payload JSON dari topik " + topic + ": " + ex.getMessage());
        }
    }

    // Method prosesTelemetryMqtt untuk memperbarui cache telemetri 4 HC-SR04 dan mengeksekusi debounce sensor
    private void prosesTelemetryMqtt(Map<String, Object> json)
    {
        this.lastTelemetryAt = LocalDateTime.now();

        boolean perluSinkronDiorama = false;

        synchronized (stateLock)
        {
            // Ekstrak pembacaan 4 sensor ultrasonik, status LED, dan sudut servo dari JSON telemetri ESP32
            for (int i = 0; i < 4; i++)
            {
                int idx = i + 1;
                Object jarakObj = json.get("us" + idx + "_cm");
                if (jarakObj instanceof Number num)
                {
                    jarakSensorCm[i] = Math.round(num.doubleValue() * 10.0) / 10.0;
                }

                Object statusObj = json.get("us" + idx + "_status");
                if (statusObj != null)
                {
                    statusSensorUs[i] = String.valueOf(statusObj).toUpperCase();
                }

                Object ledObj = json.get("led" + idx);
                if (ledObj != null)
                {
                    String ledEsp = String.valueOf(ledObj).toUpperCase();
                    statusLedTerakhir[i] = ledEsp;
                    ledAktualEsp32[i] = ledEsp;
                }

                Object servoObj = json.get("s" + idx + "_deg");
                if (servoObj instanceof Number numDeg)
                {
                    int deg = numDeg.intValue();
                    sudutServoDeg[i] = deg;
                    // Posisi terbuka (NAIK) berada di sekitar 90°, sedangkan tertutup (TURUN) di 180° (masuk) atau 0° (keluar)
                    servoTerbuka[i] = (deg >= 60 && deg <= 120);
                }

                // Evaluasi perubahan status keterisian fisik hanya ketika mode IOT_DIORAMA sedang aktif
                if (MODE_IOT_DIORAMA.equals(modeAktif))
                {
                    String statusUs = statusSensorUs[i];
                    double jarak = jarakSensorCm[i];

                    // Pembacaan OK jarak <= threshold berarti ada halangan; jarak > threshold atau TIMEOUT/DI LUAR JANGKAUAN berarti kosong
                    boolean pembacaanValid = ("OK".equalsIgnoreCase(statusUs) && jarak > 0)
                        || "TIMEOUT".equalsIgnoreCase(statusUs)
                        || "DI LUAR JANGKAUAN".equalsIgnoreCase(statusUs);

                    if (pembacaanValid)
                    {
                        // Deteksi kendaraan / anomali ketat apabila jarak sensor HC-SR04 di bawah threshold (< 6.0 cm)
                        boolean terdeteksi = "OK".equalsIgnoreCase(statusUs) && jarak > 0 && jarak < ultrasonicThresholdCm;
                        // Hitung jumlah pembacaan identik beruntun untuk debounce anti-noise
                        if (terdeteksi == prevRawTerdeteksi[i])
                        {
                            streakSama[i]++;
                        }
                        else
                        {
                            prevRawTerdeteksi[i] = terdeteksi;
                            streakSama[i] = 1;
                        }

                        // Jika sudah stabil minimal 2 siklus (~1 detik), cek apakah berbeda dengan status terakhir
                        if (streakSama[i] >= DEBOUNCE_CYCLES)
                        {
                            String statusBaru = terdeteksi ? "TERISI" : "KOSONG";
                            if (!statusBaru.equals(statusStabilTerkirim[i]))
                            {
                                statusStabilTerkirim[i] = statusBaru;
                                final String idSlotTarget = DIORAMA_SLOTS[i];
                                perluSinkronDiorama = true;
                                // Kirim sinyal telemetri ke service utama MonitoringFisikService di worker thread
                                eventExecutor.submit(() -> {
                                    // Cek apakah slot sedang DIPESAN sebelum menjadi TERISI agar OLED menampilkan info kendaraan selama 5 detik lalu kembali ke default
                                    String platMenempati = null;
                                    boolean transisiDipesanKeTerisi = false;
                                    if ("TERISI".equals(statusBaru))
                                    {
                                        SlotParkir slotSebelum = slotParkirRepository.findById(idSlotTarget).orElse(null);
                                        if (slotSebelum != null && slotSebelum.getStatusSlot() == StatusSlot.DIPESAN)
                                        {
                                            transisiDipesanKeTerisi = true;
                                            if (slotSebelum.getKendaraanAktif() != null)
                                            {
                                                platMenempati = slotSebelum.getKendaraanAktif().getPlatNomor();
                                            }
                                        }
                                    }

                                    monitoringFisikService.prosesTelemetriSensor(idSlotTarget, statusBaru);

                                    if (transisiDipesanKeTerisi)
                                    {
                                        int gateMasuk = idSlotTarget.startsWith("M") ? 2 : 1;
                                        kirimOledSementara(
                                            gateMasuk,
                                            platMenempati != null ? platMenempati : idSlotTarget,
                                            "SLOT: " + idSlotTarget,
                                            "PARKIR TERISI",
                                            5000
                                        );
                                    }

                                    sinkronkanAutoFullDiorama();
                                    sinkronkanLedDanOledKeEsp32();
                                });
                            }
                        }
                    }
                }
            }
        }

        // Log ringan hanya saat ada transisi stabil terdeteksi
        if (perluSinkronDiorama)
        {
            System.out.println("[IOT-DIORAMA] Transisi stabil sensor HC-SR04 terdeteksi pada mode IOT_DIORAMA.");
        }
    }

    // =====================================================================
    // Handler Event Push Button Fisik Gerbang 1..4
    // =====================================================================

    // Method prosesEventTombolFisik untuk menangani event ESP_ONLINE dan penekanan tombol fisik gerbang Masuk (1,2) & Keluar (3,4)
    private void prosesEventTombolFisik(Map<String, Object> json)
    {
        String eventName = String.valueOf(json.getOrDefault("event", ""));

        // Saat ESP32 baru terhubung / reconnect ke broker MQTT, langsung dorong sinkronisasi LED MKH & OLED terbaru
        if ("ESP_ONLINE".equalsIgnoreCase(eventName))
        {
            System.out.println("[IOT-EVENT] ESP32 Diorama online (IP=" + json.getOrDefault("ip", "-") + ") -> sinkronisasi instan LED & OLED.");
            lastPublishedLedsSignature = "";
            Arrays.fill(lastOledSignature, "");
            if (MODE_IOT_DIORAMA.equals(modeAktif))
            {
                sinkronkanLedDanOledKeEsp32();
            }
            // Jika ada sesi pembayaran QRIS yang sedang menunggu konfirmasi, kirim ulang QR Code ke layar OLED keluar
            kirimUlangQrisJikaAdaSesiAktif();
            return;
        }

        // Saat ESP32 melaporkan palang gerbang selesai menutup (GATE_CLOSED), kembalikan layar OLED gerbang ke tampilan awal
        if ("GATE_CLOSED".equalsIgnoreCase(eventName))
        {
            Object gateClosedObj = json.get("gate");
            int gateClosed = (gateClosedObj instanceof Number numClosed) ? numClosed.intValue() : -1;
            if (gateClosed >= 1 && gateClosed <= 4)
            {
                int idxClosed = gateClosed - 1;
                servoTerbuka[idxClosed] = false;
                sudutServoDeg[idxClosed] = (idxClosed < 2) ? 180 : 0;
                oledQrAktif[idxClosed] = false;
                oledCustomUntilMs[idxClosed] = 0L;
                lastOledSignature[idxClosed] = "";
                System.out.println("[IOT-EVENT] Palang Gate " + gateClosed + " telah tertutup -> mengembalikan OLED ke tampilan awal.");
                kembalikanOledKeTampilanAwal(gateClosed);
            }
            return;
        }

        if (!"BTN_PRESS".equalsIgnoreCase(eventName))
        {
            return;
        }

        Object gateObj = json.get("gate");
        int gate = (gateObj instanceof Number num) ? num.intValue() : -1;
        if (gate < 1 || gate > 4)
        {
            return;
        }

        // Event tombol gerbang fisik hanya memicu alur database/ALPR otomatis saat berada di mode IOT_DIORAMA
        if (!MODE_IOT_DIORAMA.equals(modeAktif))
        {
            System.out.println("[IOT-EVENT] Tombol Gate " + gate + " ditekan, tetapi sistem sedang pada mode FULL_APP (diabaikan).");
            return;
        }

        System.out.println("[IOT-EVENT] Menerima BTN_PRESS Gate " + gate + " -> menjalankan pemindaian ALPR...");

        // Gate 1 = Masuk Mobil, Gate 2 = Masuk Motor, Gate 3 = Keluar Mobil, Gate 4 = Keluar Motor
        if (gate == 1 || gate == 2)
        {
            tanganiTombolMasuk(gate, gate == 2 ? JenisKendaraan.MOTOR : JenisKendaraan.MOBIL);
        }
        else
        {
            tanganiTombolKeluar(gate, gate == 4 ? JenisKendaraan.MOTOR : JenisKendaraan.MOBIL);
        }
    }

    // Method tanganiTombolMasuk untuk memproses permintaan masuk dari Push Button Gate 1 (Mobil) atau Gate 2 (Motor)
    private void tanganiTombolMasuk(int gate, JenisKendaraan jenis)
    {
        // Langsung cek 2 slot fisik diorama secara cepat (< 5 ms) tanpa menahan ALPR dengan query 96 slot auto-full
        if (!apakahAdaSlotFisikKosong(jenis))
        {
            kirimOledSementara(gate, "PARKIR PENUH", "SLOT: 0/2", "MOHON TUNGGU", 5000);
            simpanLastEntryEvent(gate, "BASEMENT_PENUH", null, jenis.name(), null, null, null,
                "PARKIR PENUH (0/2 slot " + jenis.name().toLowerCase() + " tersedia). Mohon tunggu kendaraan keluar.");
            return;
        }

        // Terbitkan status SCANNING seketika agar Kiosk Masuk langsung membekukan frame kamera & menampilkan indikator pemindaian
        simpanLastEntryEvent(gate, "SCANNING", null, jenis.name(), null, null, null,
            "Memotret dan memindai plat nomor dari tombol fisik gerbang masuk...");

        // Panggil Edge ALPR Microservice melalui DeteksiPlatService untuk memindai plat nomor masuk
        Map<String, Object> scanResult = deteksiPlatService.triggerAlprScan("MASUK", jenis, null, null, null);
        String status = String.valueOf(scanResult.getOrDefault("status", "ERROR"));
        String pesan = String.valueOf(scanResult.getOrDefault("pesan", ""));

        if ("SUKSES".equalsIgnoreCase(status) && scanResult.get("data") instanceof HasilDeteksiMasukDto dtoMasuk)
        {
            String plat = dtoMasuk.getPlatNomor();
            String idSlot = dtoMasuk.getSlotDialokasikan();
            Integer lantai = dtoMasuk.getLantaiSlot();
            List<TitikRuteDto> rute = dtoMasuk.getJalurRuteGraf();

            // Langsung buka palang servo gerbang masuk terkait, perbarui OLED, dan nyalakan LED KUNING slot tujuan
            bukaPalangMasukSetelahAlokasi(jenis, plat, idSlot);
            // Simpan event masuk untuk dibaca Kiosk Masuk (GET /api/iot/last-entry)
            simpanLastEntryEvent(gate, "SUKSES", plat, jenis.name(), idSlot, lantai, rute, dtoMasuk.getPesanKeterangan());
        }
        else
        {
            // Ekstrak nomor plat jika tersedia dari objek DTO penolakan (misal duplikasi plat masuk)
            String platTolak = null;
            if (scanResult.get("data") instanceof HasilDeteksiMasukDto dtoTolak)
            {
                platTolak = dtoTolak.getPlatNomor();
                if (pesan.isEmpty() && dtoTolak.getPesanKeterangan() != null)
                {
                    pesan = dtoTolak.getPesanKeterangan();
                }
            }

            // Tentukan teks penolakan singkat yang muat pada layar OLED 128x64
            String line1Oled = "SCAN GAGAL";
            if ("KENDARAAN_SUDAH_DI_DALAM".equalsIgnoreCase(status))
            {
                line1Oled = "PLAT SUDAH MASUK";
            }
            else if ("BASEMENT_PENUH".equalsIgnoreCase(status))
            {
                line1Oled = "PARKIR PENUH";
            }
            else if ("KAMERA_OFFLINE".equalsIgnoreCase(status))
            {
                line1Oled = "KAMERA OFFLINE";
            }
            else if ("TIMEOUT".equalsIgnoreCase(status))
            {
                line1Oled = "WAKTU HABIS";
            }

            // Servo tetap tertutup pada semua kondisi penolakan, kirim pesan ke OLED & Kiosk Masuk
            kirimOledSementara(gate, line1Oled, platTolak != null ? platTolak : "AKSES DITOLAK", "SILAKAN CEK KIOSK", 5000);
            simpanLastEntryEvent(gate, status, platTolak, jenis.name(), null, null, null, pesan);
        }
    }

    // Method tanganiTombolKeluar untuk memvalidasi plat keluar & menyiapkan sesi pembayaran Kiosk Keluar tanpa memotong saldo langsung
    private void tanganiTombolKeluar(int gate, JenisKendaraan jenis)
    {
        // Terbitkan status scanning keluar seketika agar Kiosk Keluar langsung membekukan frame kamera saat tombol fisik ditekan
        simpanStatusScanKeluar(gate, jenis.name(), true, null);

        // Pindai plat nomor kendaraan melalui ALPR tanpa langsung menagih saldo (kecuali jika lolos grace period)
        Map<String, Object> scanResult = deteksiPlatService.scanPlatAlprSaja("KELUAR", jenis, null);
        String scanStatus = String.valueOf(scanResult.getOrDefault("status", "ERROR"));

        if (!"SUKSES".equalsIgnoreCase(scanStatus))
        {
            String line1 = "KAMERA_OFFLINE".equalsIgnoreCase(scanStatus) ? "KAMERA OFFLINE" : "SCAN GAGAL";
            String pesanGagal = String.valueOf(scanResult.getOrDefault("pesan",
                "KAMERA_OFFLINE".equalsIgnoreCase(scanStatus)
                    ? "Kamera ALPR gerbang keluar sedang non-aktif."
                    : "Gagal membaca plat nomor pada gerbang keluar (" + scanStatus + "). Silakan coba lagi."));
            kirimOledSementara(gate, line1, "GERBANG KELUAR", "COBA LAGI / KIOSK", 5000);
            simpanStatusScanKeluar(gate, jenis.name(), false, pesanGagal);
            return;
        }

        String platNomor = String.valueOf(scanResult.getOrDefault("platNomor", ""));
        // Verifikasi apakah plat nomor benar-benar sedang berada di dalam basement & sesuai jenis kendaraan gerbang
        Map<String, Object> cekDb = deteksiPlatService.cekPlatAktifDiDatabase(platNomor, jenis);
        if (!Boolean.TRUE.equals(cekDb.get("ditemukan")))
        {
            String statusCek = String.valueOf(cekDb.getOrDefault("status", "KENDARAAN_TIDAK_DITEMUKAN"));
            String line1 = "JENIS_KENDARAAN_MISMATCH".equalsIgnoreCase(statusCek) ? "GERBANG SALAH" : "PLAT TIDAK COCOK";
            String pesanTolak = String.valueOf(cekDb.getOrDefault("pesan",
                "Plat " + platNomor + " tidak ditemukan pada daftar parkir aktif."));
            kirimOledSementara(gate, line1, platNomor, "TIDAK DITEMUKAN", 5000);
            simpanStatusScanKeluar(gate, jenis.name(), false, pesanTolak);
            return;
        }

        // Ambil entitas transaksi aktif BELUM_LUNAS untuk menghitung durasi dan nominal tarif resmi
        String platResmi = String.valueOf(cekDb.getOrDefault("platNomor", platNomor));
        String platTanpaSpasi = platResmi.replace(" ", "");
        TransaksiParkir transaksi = transaksiParkirRepository
            .findFirstByKendaraan_PlatNomorAndStatusPembayaranOrderByWaktuMasukDesc(platResmi, StatusPembayaran.BELUM_LUNAS)
            .or(() -> transaksiParkirRepository.findFirstByKendaraan_PlatNomorAndStatusPembayaranOrderByWaktuMasukDesc(
                platTanpaSpasi, StatusPembayaran.BELUM_LUNAS))
            .orElse(null);

        if (transaksi == null)
        {
            kirimOledSementara(gate, "TIDAK DITEMUKAN", platResmi, "BELUM ADA TIKET", 5000);
            simpanStatusScanKeluar(gate, jenis.name(), false,
                "Transaksi aktif untuk plat " + platResmi + " tidak ditemukan.");
            return;
        }

        // Hitung durasi parkir dalam menit hingga waktu keluar riil saat ini menggunakan rumus resmi TransaksiPembayaranService
        LocalDateTime waktuMasuk = transaksi.getWaktuMasuk();
        long durasiMenit = Math.max(0L, Duration.between(waktuMasuk, LocalDateTime.now()).toMinutes());

        // Bangun sesi pembayaran QRIS lengkap beserta bitmap QR Code lalu tampilkan langsung pada layar OLED gerbang keluar
        bangunDanTampilkanSesiQrisKeluar(transaksi, gate, jenis, durasiMenit, null);
    }

    // =====================================================================
    // Payment Gateway QRIS: Inisiasi, Kirim ke OLED, Konfirmasi Petugas, & Pembatalan
    // =====================================================================

    // Method inisiasiPembayaranQrisKeluar untuk dipanggil setelah kamera ANPR Kiosk berhasil memindai plat kendaraan keluar
    public Map<String, Object> inisiasiPembayaranQrisKeluar(String platNomor, JenisKendaraan jenisKendaraan, Integer durasiMenitOpsional)
    {
        if (platNomor == null || platNomor.isBlank())
        {
            return Map.of(
                "status", "GAGAL",
                "pesan", "Nomor plat kendaraan wajib diisi untuk menampilkan QRIS pembayaran."
            );
        }

        JenisKendaraan jenisFilter = jenisKendaraan != null ? jenisKendaraan : JenisKendaraan.MOBIL;
        // Validasi keberadaan plat nomor aktif di database agar sesuai gerbang keluar
        Map<String, Object> cekDb = deteksiPlatService.cekPlatAktifDiDatabase(platNomor, jenisFilter);
        if (!Boolean.TRUE.equals(cekDb.get("ditemukan")))
        {
            return Map.of(
                "status", String.valueOf(cekDb.getOrDefault("status", "KENDARAAN_TIDAK_DITEMUKAN")),
                "pesan", String.valueOf(cekDb.getOrDefault("pesan", "Kendaraan tidak ditemukan pada daftar parkir aktif."))
            );
        }

        // Mengambil entitas transaksi aktif BELUM_LUNAS dari PostgreSQL
        String platResmi = String.valueOf(cekDb.getOrDefault("platNomor", platNomor));
        String platTanpaSpasi = platResmi.replace(" ", "");
        TransaksiParkir transaksi = transaksiParkirRepository
            .findFirstByKendaraan_PlatNomorAndStatusPembayaranOrderByWaktuMasukDesc(platResmi, StatusPembayaran.BELUM_LUNAS)
            .or(() -> transaksiParkirRepository.findFirstByKendaraan_PlatNomorAndStatusPembayaranOrderByWaktuMasukDesc(
                platTanpaSpasi, StatusPembayaran.BELUM_LUNAS))
            .orElse(null);

        if (transaksi == null)
        {
            return Map.of(
                "status", "KENDARAAN_TIDAK_DITEMUKAN",
                "pesan", "Transaksi parkir aktif untuk plat " + platResmi + " tidak ditemukan."
            );
        }

        // Menentukan kategori gerbang keluar (Gate 3 = Keluar Mobil, Gate 4 = Keluar Motor)
        JenisKendaraan jenisAktual = transaksi.getKendaraan() != null && transaksi.getKendaraan().getJenisKendaraan() != null
            ? transaksi.getKendaraan().getJenisKendaraan()
            : jenisFilter;
        int gate = (jenisAktual == JenisKendaraan.MOTOR) ? 4 : 3;

        // Menghitung durasi parkir menit (gunakan simulasi jika dikirim > 0, atau selisih waktu riil sekarang)
        LocalDateTime waktuMasuk = transaksi.getWaktuMasuk();
        long durasiMenit = (durasiMenitOpsional != null && durasiMenitOpsional > 0)
            ? durasiMenitOpsional.longValue()
            : Math.max(0L, Duration.between(waktuMasuk, LocalDateTime.now()).toMinutes());

        // Membangkitkan sesi keluar: jika Grace Period Rp 0 langsung buka palang otomatis tanpa menampilkan QR Code
        Map<String, Object> sesi = bangunDanTampilkanSesiQrisKeluar(transaksi, gate, jenisAktual, durasiMenit, durasiMenitOpsional);

        if (Boolean.TRUE.equals(sesi.get("autoGracePeriod")))
        {
            Map<String, Object> respGratis = new LinkedHashMap<>();
            respGratis.put("status", "GRATIS_OTOMATIS");
            respGratis.put("autoGracePeriod", true);
            respGratis.put("servoOpened", Boolean.TRUE.equals(sesi.get("servoOpened")));
            respGratis.put("data", sesi);
            respGratis.put("pesan", sesi.getOrDefault("pesan",
                "Gratis (Grace Period <= 10 menit) — Palang Gerbang " + gate + " Terbuka Otomatis!"));
            return respGratis;
        }

        Map<String, Object> resp = new LinkedHashMap<>();
        resp.put("status", "SUKSES");
        resp.put("session", sesi);
        resp.put("oledQrSent", sesi.get("oledQrSent"));
        resp.put("pesan", "QR Code QRIS untuk " + platResmi + " telah ditampilkan di OLED Gerbang Keluar " + gate + ". Menunggu pembayaran.");
        return resp;
    }

    // Method pembantu bangunDanTampilkanSesiQrisKeluar untuk menyusun sesi keluar QRIS atau langsung membuka palang saat Grace Period Rp 0
    private Map<String, Object> bangunDanTampilkanSesiQrisKeluar(
        TransaksiParkir transaksi,
        int gate,
        JenisKendaraan jenis,
        long durasiMenit,
        Integer durasiSimulasiOpsional)
    {
        String platResmi = transaksi.getKendaraan() != null ? transaksi.getKendaraan().getPlatNomor() : "-";
        String idSlot = transaksi.getSlotDipilih() != null ? transaksi.getSlotDipilih().getIdSlot() : "-";
        LocalDateTime waktuMasuk = transaksi.getWaktuMasuk();

        // Hitung nominal tagihan resmi menggunakan rumus tunggal TransaksiPembayaranService (Single Source of Truth)
        BigDecimal nominalTagihan = transaksiPembayaranService.hitungTarif((int) durasiMenit);

        // Jika sebelumnya sudah ada transaksi Midtrans pending untuk sesi lama, batalkan secara asinkron agar rapi
        Map<String, Object> sesiLama = this.pendingExitSession;
        if (sesiLama != null && Boolean.TRUE.equals(sesiLama.get("active")) && sesiLama.get("midtransOrderId") != null)
        {
            final String orderLama = String.valueOf(sesiLama.get("midtransOrderId"));
            eventExecutor.submit(() -> midtransQrisService.batalkanTransaksiMidtrans(orderLama));
        }

        // GRACE PERIOD (<= 10 MENIT / Rp 0): Langsung selesaikan transaksi bebas biaya dan buka palang tanpa tampilkan UI/OLED QRIS
        if (nominalTagihan.compareTo(BigDecimal.ZERO) == 0)
        {
            return selesaikanKeluarGratisOtomatis(platResmi, gate, jenis, durasiSimulasiOpsional);
        }

        // Bangkitkan paket QRIS lengkap (EMVCo payload + compact QR bitmap untuk OLED SSD1306 128x64)
        Map<String, Object> paketQris = paymentGatewayQrisService.buatPaketPembayaranQris(
            platResmi, jenis.name(), idSlot, nominalTagihan
        );
        String invoiceId = String.valueOf(paketQris.get("qrisInvoiceId"));
        int qrSize = ((Number) paketQris.get("qrSize")).intValue();
        String qrHex = String.valueOf(paketQris.get("qrHex"));

        // Coba buat transaksi QRIS dinamis ke Midtrans Sandbox apabila nominal > Rp 0 dan Server Key sudah terpasang
        String paymentProvider = "LOCAL_QRIS";
        String paymentGatewayStatus = "MENUNGGU_KONFIRMASI_PETUGAS";
        String midtransOrderId = null;
        String midtransTransactionId = null;
        String midtransTransactionStatus = null;
        String midtransExpiryTime = null;
        String midtransQrImageUrl = null;
        String midtransQrString = null;
        String midtransError = null;
        boolean autoPollingActive = false;

        if (nominalTagihan.compareTo(BigDecimal.ZERO) == 0)
        {
            paymentProvider = "GRACE_PERIOD_FREE";
            paymentGatewayStatus = "GRACE_PERIOD_GRATIS";
        }
        else if (midtransQrisService.isMidtransAktif())
        {
            Map<String, Object> mtRes = midtransQrisService.buatTransaksiQrisMidtrans(
                invoiceId, nominalTagihan, platResmi, jenis.name(), idSlot
            );
            if (Boolean.TRUE.equals(mtRes.get("sukses")))
            {
                paymentProvider = "MIDTRANS_SANDBOX";
                paymentGatewayStatus = "MENUNGGU_PEMBAYARAN_MIDTRANS";
                midtransOrderId = String.valueOf(mtRes.getOrDefault("orderId", invoiceId));
                midtransTransactionId = mtRes.get("transactionId") != null ? String.valueOf(mtRes.get("transactionId")) : null;
                midtransTransactionStatus = String.valueOf(mtRes.getOrDefault("transactionStatus", "pending"));
                midtransExpiryTime = mtRes.get("expiryTime") != null ? String.valueOf(mtRes.get("expiryTime")) : null;
                midtransQrImageUrl = mtRes.get("qrImageUrl") != null ? String.valueOf(mtRes.get("qrImageUrl")) : null;
                midtransQrString = mtRes.get("qrString") != null ? String.valueOf(mtRes.get("qrString")) : null;
                autoPollingActive = true;
            }
            else
            {
                midtransError = String.valueOf(mtRes.getOrDefault("pesan", "Gagal membuat transaksi Midtrans Sandbox."));
                System.err.println("[MIDTRANS-QRIS] Fallback ke LOCAL_QRIS: " + midtransError);
            }
        }

        // Kirim QR Code QRIS ke layar OLED gerbang keluar terkait via MQTT /cmd
        boolean oledQrSent = kirimPerintahOledQris(gate, qrSize, qrHex, platResmi, nominalTagihan);

        // Susun objek sesi keluar aktif yang dibaca serentak oleh Kiosk Keluar & Dashboard Web Petugas
        String sessionId = UUID.randomUUID().toString();
        Map<String, Object> session = new LinkedHashMap<>();
        session.put("sessionId", sessionId);
        session.put("active", true);
        session.put("scanning", false);
        session.put("scanningGate", null);
        session.put("scanningJenis", null);
        session.put("scanError", null);
        session.put("scanEventId", null);
        session.put("gate", gate);
        session.put("idKamera", DIORAMA_GATES[gate - 1]);
        session.put("platNomor", platResmi);
        session.put("jenisKendaraan", jenis.name());
        session.put("idSlot", idSlot);
        session.put("waktuMasuk", waktuMasuk != null ? waktuMasuk.toString() : null);
        session.put("durasiMenit", durasiMenit);
        session.put("durasiSimulasi", durasiSimulasiOpsional);
        session.put("nominalTagihan", nominalTagihan);
        session.put("statusPembayaran", "BELUM_LUNAS");
        session.put("paymentProvider", paymentProvider);
        session.put("paymentGatewayStatus", paymentGatewayStatus);
        session.put("metodePembayaran", MetodePembayaran.QRIS.name());
        session.put("qrisInvoiceId", invoiceId);
        session.put("shortCode", paketQris.get("shortCode"));
        session.put("scanUrl", paketQris.get("scanUrl"));
        session.put("detectedLanIp", paketQris.get("detectedLanIp"));
        session.put("merchantName", paketQris.get("merchantName"));
        session.put("merchantCity", paketQris.get("merchantCity"));
        session.put("merchantNmid", paketQris.get("merchantNmid"));
        session.put("qrisPayload", midtransQrString != null && !midtransQrString.isBlank() ? midtransQrString : paketQris.get("qrisPayload"));
        session.put("qrisCompactPayload", paketQris.get("qrisCompactPayload"));
        session.put("qrSize", qrSize);
        session.put("qrHex", qrHex);
        session.put("midtransOrderId", midtransOrderId);
        session.put("midtransTransactionId", midtransTransactionId);
        session.put("midtransTransactionStatus", midtransTransactionStatus);
        session.put("midtransExpiryTime", midtransExpiryTime);
        session.put("midtransQrImageUrl", midtransQrImageUrl);
        session.put("midtransQrString", midtransQrString);
        session.put("midtransSimulatorUrl", MidtransQrisService.MIDTRANS_QRIS_SIMULATOR_URL);
        session.put("midtransError", midtransError);
        session.put("autoPollingActive", autoPollingActive);
        session.put("oledQrActive", true);
        session.put("oledQrSent", oledQrSent);
        session.put("createdAt", LocalDateTime.now().toString());
        session.put("pesan", "MIDTRANS_SANDBOX".equals(paymentProvider)
            ? "QRIS Midtrans Sandbox aktif untuk " + platResmi + " (" + formatRupiahRingkas(nominalTagihan)
                + "). Palang akan terbuka otomatis segera setelah pembayaran berstatus settlement."
            : "QR Code QRIS untuk " + platResmi + " (" + formatRupiahRingkas(nominalTagihan)
                + ") tampil di OLED Gerbang Keluar " + gate + ". Silakan scan QRIS lalu tunggu konfirmasi petugas.");

        this.pendingExitSession = session;
        kirimEventPaymentGatewayWebSocket("QRIS_DISPLAYED", session);
        System.out.println("[PAYMENT-QRIS] QRIS " + invoiceId + " (" + paymentProvider + ") untuk " + platResmi
            + " (" + formatRupiahRingkas(nominalTagihan) + ") dikirim ke OLED Gate " + gate + " (size=" + qrSize + "x" + qrSize + ", mqtt=" + oledQrSent + ").");
        return session;
    }

    // Method selesaikanKeluarGratisOtomatis untuk melunasi Grace Period (Rp 0) dan langsung membuka palang tanpa menampilkan UI payment
    private Map<String, Object> selesaikanKeluarGratisOtomatis(
        String platResmi,
        int gate,
        JenisKendaraan jenis,
        Integer durasiSimulasiOpsional)
    {
        synchronized (midtransConfirmLock)
        {
            // Eksekusi transaksi keluar bebas biaya melalui service inti agar status GRACE_PERIOD_FREE & pembebasan slot terjaga
            HasilDeteksiKeluarDto hasilKeluar = deteksiPlatService.prosesKendaraanKeluar(
                platResmi,
                BigDecimal.ZERO,
                durasiSimulasiOpsional,
                jenis,
                MetodePembayaran.QRIS
            );

            // Langsung buka palang servo gerbang keluar & tampilkan GRATIS - KELUAR di OLED (tanpa QR Code)
            bukaPalangKeluarSetelahLunas(jenis, platResmi, BigDecimal.ZERO, true);

            String freeEventId = UUID.randomUUID().toString();
            Map<String, Object> confirmed = new LinkedHashMap<>();
            confirmed.put("status", "SUKSES");
            confirmed.put("sessionId", freeEventId);
            confirmed.put("autoGracePeriod", true);
            confirmed.put("autoSettled", true);
            confirmed.put("paymentProvider", "GRACE_PERIOD_FREE");
            confirmed.put("gate", gate);
            confirmed.put("platNomor", hasilKeluar.getPlatNomor() != null ? hasilKeluar.getPlatNomor() : platResmi);
            confirmed.put("jenisKendaraan", jenis.name());
            confirmed.put("waktuMasuk", hasilKeluar.getWaktuMasuk());
            confirmed.put("waktuKeluar", hasilKeluar.getWaktuKeluar());
            confirmed.put("durasiJam", hasilKeluar.getDurasiJam());
            confirmed.put("totalBiaya", BigDecimal.ZERO);
            confirmed.put("nominalTagihan", BigDecimal.ZERO);
            confirmed.put("idSlotDibebaskan", hasilKeluar.getIdSlotDibebaskan());
            confirmed.put("metodePembayaran", "GRACE_PERIOD_FREE");
            confirmed.put("confirmedBy", "Sistem Otomatis (Grace Period <= 10 Menit)");
            confirmed.put("confirmedAt", LocalDateTime.now().toString());
            confirmed.put("servoOpened", true);
            confirmed.put("autoCloseMs", servoAutoCloseMs);
            confirmed.put("pesan", "Gratis (Grace Period <= 10 menit) — Palang Gerbang " + gate + " Terbuka Otomatis!");

            // Simpan sinyal bebas biaya ke pendingExitSession (active=false) agar tombol fisik ESP32 langsung memindahkan Kiosk ke /exit/success
            Map<String, Object> signal = buatEmptyPendingExit();
            signal.put("autoGracePeriod", true);
            signal.put("graceEventId", freeEventId);
            signal.put("gate", gate);
            signal.put("jenisKendaraan", jenis.name());
            signal.put("graceExitData", confirmed);
            this.pendingExitSession = signal;
            this.lastConfirmedExit = confirmed;

            kirimEventPaymentGatewayWebSocket("GRACE_PERIOD_AUTO_OPEN", confirmed);
            System.out.println("[GRACE-FREE] " + platResmi + " keluar gratis (Rp 0) -> palang Gate " + gate + " langsung terbuka otomatis tanpa UI payment.");
            return confirmed;
        }
    }

    // Scheduler berkala tiap 2 detik untuk mendeteksi pelunasan otomatis Midtrans Sandbox (settlement -> auto-open palang!)
    @Scheduled(fixedDelayString = "${spct.payment.midtrans.poll-interval-ms:2000}")
    public void pantauStatusPembayaranMidtransOtomatis()
    {
        Map<String, Object> sesi = this.pendingExitSession;
        if (sesi == null || !Boolean.TRUE.equals(sesi.get("active")))
        {
            return;
        }
        if (!"MIDTRANS_SANDBOX".equals(sesi.get("paymentProvider")) || !Boolean.TRUE.equals(sesi.get("autoPollingActive")))
        {
            return;
        }
        Object orderObj = sesi.get("midtransOrderId");
        if (orderObj == null || String.valueOf(orderObj).isBlank())
        {
            return;
        }

        String orderId = String.valueOf(orderObj);
        String sessionId = String.valueOf(sesi.get("sessionId"));
        Map<String, Object> statusRes = midtransQrisService.cekStatusTransaksiMidtrans(orderId);
        if (!Boolean.TRUE.equals(statusRes.get("sukses")))
        {
            return;
        }

        String txStatus = String.valueOf(statusRes.getOrDefault("transactionStatus", "pending"));
        String settlementTime = statusRes.get("settlementTime") != null ? String.valueOf(statusRes.get("settlementTime")) : null;

        // Jika Midtrans melaporkan settlement / capture -> langsung lunasi transaksi dan buka palang servo keluar!
        if (midtransQrisService.isStatusLunas(txStatus))
        {
            System.out.println("[MIDTRANS-POLL] Order " + orderId + " terdeteksi LUNAS (" + txStatus + ") -> membuka palang otomatis!");
            konfirmasiPembayaranQrisInternal(
                sessionId,
                "Midtrans Sandbox (Otomatis)",
                null,
                true,
                orderId,
                txStatus,
                settlementTime
            );
            return;
        }

        // Jika transaksi kedaluwarsa atau dibatalkan di Midtrans, hentikan polling otomatis dan beri tahu UI
        if (midtransQrisService.isStatusBatalAtauKadaluarsa(txStatus))
        {
            sesi.put("midtransTransactionStatus", txStatus);
            sesi.put("paymentGatewayStatus", "MIDTRANS_" + txStatus.toUpperCase(Locale.ROOT));
            sesi.put("autoPollingActive", false);
            sesi.put("pesan", "Transaksi QRIS Midtrans (" + orderId + ") berstatus " + txStatus.toUpperCase(Locale.ROOT) + ". Silakan scan ulang.");
            kirimEventPaymentGatewayWebSocket("QRIS_MIDTRANS_" + txStatus.toUpperCase(Locale.ROOT), sesi);
        }
    }

    // Method cekStatusMidtransSekarang untuk endpoint POST /api/iot/payment-gateway/midtrans/check-now (cek instan manual)
    public Map<String, Object> cekStatusMidtransSekarang()
    {
        Map<String, Object> sesi = this.pendingExitSession;
        if (sesi == null || !Boolean.TRUE.equals(sesi.get("active")))
        {
            return Map.of(
                "status", "TIDAK_ADA_SESI",
                "lunas", false,
                "pesan", "Tidak ada sesi pembayaran QRIS yang sedang aktif."
            );
        }
        Object orderObj = sesi.get("midtransOrderId");
        if (orderObj == null || String.valueOf(orderObj).isBlank())
        {
            return Map.of(
                "status", "BUKAN_MIDTRANS",
                "lunas", false,
                "pesan", "Sesi aktif berjalan dalam mode QRIS lokal (bukan transaksi Midtrans Sandbox)."
            );
        }

        String orderId = String.valueOf(orderObj);
        String sessionId = String.valueOf(sesi.get("sessionId"));
        Map<String, Object> statusRes = midtransQrisService.cekStatusTransaksiMidtrans(orderId);
        String txStatus = String.valueOf(statusRes.getOrDefault("transactionStatus", "unknown"));
        String settlementTime = statusRes.get("settlementTime") != null ? String.valueOf(statusRes.get("settlementTime")) : null;

        if (Boolean.TRUE.equals(statusRes.get("sukses")) && midtransQrisService.isStatusLunas(txStatus))
        {
            return konfirmasiPembayaranQrisInternal(
                sessionId,
                "Midtrans Sandbox (Otomatis)",
                null,
                true,
                orderId,
                txStatus,
                settlementTime
            );
        }

        Map<String, Object> resp = new LinkedHashMap<>();
        resp.put("status", "MENUNGGU");
        resp.put("lunas", false);
        resp.put("orderId", orderId);
        resp.put("transactionStatus", txStatus);
        resp.put("pesan", "Status transaksi Midtrans (" + orderId + ") saat ini: " + txStatus.toUpperCase(Locale.ROOT) + ".");
        return resp;
    }

    // Method tanganiWebhookMidtrans untuk memproses HTTP Notification Callback resmi dari Midtrans (opsional via ngrok/public URL)
    public Map<String, Object> tanganiWebhookMidtrans(Map<String, Object> body)
    {
        if (body == null)
        {
            return Map.of("status", "GAGAL", "pesan", "Payload webhook Midtrans kosong.");
        }
        String orderId = body.get("order_id") != null ? String.valueOf(body.get("order_id")) : "";
        String statusCode = body.get("status_code") != null ? String.valueOf(body.get("status_code")) : "";
        String grossAmount = body.get("gross_amount") != null ? String.valueOf(body.get("gross_amount")) : "";
        String signatureKey = body.get("signature_key") != null ? String.valueOf(body.get("signature_key")) : "";
        String txStatus = body.get("transaction_status") != null ? String.valueOf(body.get("transaction_status")) : "";
        String settlementTime = body.get("settlement_time") != null ? String.valueOf(body.get("settlement_time")) : null;

        // Verifikasi tanda tangan SHA-512 resmi Midtrans
        if (!midtransQrisService.verifikasiSignatureWebhook(orderId, statusCode, grossAmount, signatureKey))
        {
            return Map.of("status", "INVALID_SIGNATURE", "pesan", "Signature webhook Midtrans tidak valid.");
        }

        Map<String, Object> sesi = this.pendingExitSession;
        if (sesi != null && Boolean.TRUE.equals(sesi.get("active"))
            && orderId.equals(String.valueOf(sesi.get("midtransOrderId")))
            && midtransQrisService.isStatusLunas(txStatus))
        {
            String sessionId = String.valueOf(sesi.get("sessionId"));
            return konfirmasiPembayaranQrisInternal(
                sessionId,
                "Midtrans Webhook (Otomatis)",
                null,
                true,
                orderId,
                txStatus,
                settlementTime
            );
        }

        return Map.of(
            "status", "DITERIMA",
            "orderId", orderId,
            "transactionStatus", txStatus,
            "pesan", "Notifikasi webhook Midtrans diterima."
        );
    }

    // Method konfirmasiPembayaranQrisOlehPetugas untuk melunasi sesi QRIS secara manual/override oleh petugas lapangan
    public Map<String, Object> konfirmasiPembayaranQrisOlehPetugas(String sessionId, String namaPetugas, Integer durasiMenitOpsional)
    {
        return konfirmasiPembayaranQrisInternal(sessionId, namaPetugas, durasiMenitOpsional, false, null, null, null);
    }

    // Method internal konfirmasiPembayaranQrisInternal yang thread-safe (anti double-settlement antara polling, webhook, & petugas)
    private Map<String, Object> konfirmasiPembayaranQrisInternal(
        String sessionId,
        String namaKonfirmator,
        Integer durasiMenitOpsional,
        boolean autoSettled,
        String midtransOrderIdSettled,
        String midtransTxStatus,
        String settlementTime)
    {
        synchronized (midtransConfirmLock)
        {
            Map<String, Object> currentSession = this.pendingExitSession;
            if (currentSession == null || !Boolean.TRUE.equals(currentSession.get("active")))
            {
                return Map.of(
                    "status", "TIDAK_ADA_SESI",
                    "servoOpened", false,
                    "pesan", "Tidak ada sesi pembayaran QRIS gerbang keluar yang sedang menunggu konfirmasi."
                );
            }

            String activeSessionId = String.valueOf(currentSession.get("sessionId"));
            if (sessionId != null && !sessionId.isBlank() && !activeSessionId.equals(sessionId))
            {
                return Map.of(
                    "status", "SESI_KEDALUWARSA",
                    "servoOpened", false,
                    "pesan", "Sesi pembayaran QRIS tidak cocok atau sudah selesai dikonfirmasi."
                );
            }

            String platNomor = String.valueOf(currentSession.get("platNomor"));
            String jenisStr = String.valueOf(currentSession.get("jenisKendaraan"));
            JenisKendaraan jenis = "MOTOR".equalsIgnoreCase(jenisStr) ? JenisKendaraan.MOTOR : JenisKendaraan.MOBIL;
            int gate = (currentSession.get("gate") instanceof Number num) ? num.intValue() : (jenis == JenisKendaraan.MOTOR ? 4 : 3);
            String petugasLabel = (namaKonfirmator != null && !namaKonfirmator.isBlank()) ? namaKonfirmator.trim() : "Petugas Lapangan";

            // Gunakan durasi simulasi yang dikirim saat konfirmasi atau yang tersimpan di sesi jika ada
            Integer durasiFinal = durasiMenitOpsional;
            if (durasiFinal == null && currentSession.get("durasiSimulasi") instanceof Number numDur)
            {
                durasiFinal = numDur.intValue();
            }

            // Kirim nominal pelunasan mencukupi ke service inti karena pembayaran QRIS telah terverifikasi (otomatis Midtrans / petugas)
            BigDecimal tagihanSesi = currentSession.get("nominalTagihan") instanceof BigDecimal bd
                ? bd
                : BigDecimal.valueOf(currentSession.get("nominalTagihan") instanceof Number n ? n.longValue() : 0L);
            BigDecimal saldoLunasQris = tagihanSesi.max(BigDecimal.valueOf(100000));

            // Eksekusi pelunasan resmi & pembebasan slot parkir melalui DeteksiPlatService dengan kanal MetodePembayaran.QRIS
            HasilDeteksiKeluarDto hasilKeluar = deteksiPlatService.prosesKendaraanKeluar(
                platNomor,
                saldoLunasQris,
                durasiFinal,
                jenis,
                MetodePembayaran.QRIS
            );

            if (!"SUKSES".equalsIgnoreCase(hasilKeluar.getStatus()))
            {
                return Map.of(
                    "status", hasilKeluar.getStatus(),
                    "platNomor", platNomor,
                    "servoOpened", false,
                    "pesan", hasilKeluar.getPesan() != null ? hasilKeluar.getPesan() : "Gagal mengonfirmasi pembayaran QRIS."
                );
            }

            // Buka palang servo gerbang keluar, ganti tampilan OLED menjadi LUNAS, dan jadwalkan kembali ke tampilan awal saat palang tertutup
            bukaPalangKeluarSetelahLunas(jenis, platNomor, hasilKeluar.getTotalBiaya(), true);

            boolean isGratis = hasilKeluar.getTotalBiaya() == null || hasilKeluar.getTotalBiaya().compareTo(BigDecimal.ZERO) == 0;
            String finalOrderId = midtransOrderIdSettled != null
                ? midtransOrderIdSettled
                : (currentSession.get("midtransOrderId") != null ? String.valueOf(currentSession.get("midtransOrderId")) : null);

            Map<String, Object> confirmed = new LinkedHashMap<>();
            confirmed.put("status", "SUKSES");
            confirmed.put("sessionId", activeSessionId);
            confirmed.put("qrisInvoiceId", currentSession.get("qrisInvoiceId"));
            confirmed.put("shortCode", currentSession.get("shortCode"));
            confirmed.put("scanUrl", currentSession.get("scanUrl"));
            confirmed.put("paymentProvider", currentSession.get("paymentProvider"));
            confirmed.put("midtransOrderId", finalOrderId);
            confirmed.put("midtransTransactionStatus", midtransTxStatus != null ? midtransTxStatus : (autoSettled ? "settlement" : "manual_confirmed"));
            confirmed.put("settlementTime", settlementTime);
            confirmed.put("autoSettled", autoSettled);
            confirmed.put("gate", gate);
            confirmed.put("platNomor", hasilKeluar.getPlatNomor());
            confirmed.put("jenisKendaraan", jenis.name());
            confirmed.put("waktuMasuk", hasilKeluar.getWaktuMasuk());
            confirmed.put("waktuKeluar", hasilKeluar.getWaktuKeluar());
            confirmed.put("durasiJam", hasilKeluar.getDurasiJam());
            confirmed.put("totalBiaya", hasilKeluar.getTotalBiaya());
            confirmed.put("nominalTagihan", hasilKeluar.getTotalBiaya());
            confirmed.put("idSlotDibebaskan", hasilKeluar.getIdSlotDibebaskan());
            confirmed.put("metodePembayaran", MetodePembayaran.QRIS.name());
            confirmed.put("confirmedBy", petugasLabel);
            confirmed.put("confirmedAt", LocalDateTime.now().toString());
            confirmed.put("servoOpened", true);
            confirmed.put("autoCloseMs", servoAutoCloseMs);
            confirmed.put("pesan", autoSettled
                ? "Pembayaran QRIS Midtrans terdeteksi LUNAS otomatis (" + finalOrderId + ") — Palang Gerbang " + gate + " Terbuka!"
                : (isGratis
                    ? "Dikonfirmasi oleh " + petugasLabel + " (Grace Period Rp 0) — Palang Gerbang " + gate + " Terbuka!"
                    : "Pembayaran QRIS Lunas dikonfirmasi oleh " + petugasLabel + " — Palang Gerbang " + gate + " Terbuka!"));

            this.lastConfirmedExit = confirmed;
            this.lastFailedExit = null;
            kirimEventPaymentGatewayWebSocket(autoSettled ? "QRIS_AUTO_SETTLED" : "QRIS_CONFIRMED", confirmed);
            return confirmed;
        }
    }

    // Method kirimUlangQrisKeOled untuk mengirim ulang bitmap QR Code QRIS aktif ke OLED gerbang keluar via MQTT
    public Map<String, Object> kirimUlangQrisKeOled()
    {
        Map<String, Object> currentSession = this.pendingExitSession;
        if (currentSession == null || !Boolean.TRUE.equals(currentSession.get("active")))
        {
            return Map.of(
                "status", "TIDAK_ADA_SESI",
                "oledQrSent", false,
                "pesan", "Tidak ada sesi pembayaran QRIS yang sedang aktif."
            );
        }

        int gate = (currentSession.get("gate") instanceof Number num) ? num.intValue() : 3;
        int qrSize = (currentSession.get("qrSize") instanceof Number numSize) ? numSize.intValue() : 0;
        String qrHex = currentSession.get("qrHex") != null ? String.valueOf(currentSession.get("qrHex")) : "";
        String plat = String.valueOf(currentSession.getOrDefault("platNomor", "-"));
        BigDecimal nominal = currentSession.get("nominalTagihan") instanceof BigDecimal bd
            ? bd
            : BigDecimal.valueOf(currentSession.get("nominalTagihan") instanceof Number n ? n.longValue() : 0L);

        if (qrSize <= 0 || qrHex.isBlank())
        {
            return Map.of(
                "status", "GAGAL",
                "oledQrSent", false,
                "pesan", "Data bitmap QR Code tidak tersedia pada sesi aktif."
            );
        }

        lastOledSignature[gate - 1] = "";
        boolean sent = kirimPerintahOledQris(gate, qrSize, qrHex, plat, nominal);
        return Map.of(
            "status", "SUKSES",
            "gate", gate,
            "oledQrSent", sent,
            "mqttConnected", isMqttConnected(),
            "pesan", sent
                ? "QR Code QRIS berhasil dikirim ulang ke OLED Gerbang " + gate + "."
                : "Perintah dicatat, namun broker MQTT sedang tidak terhubung."
        );
    }

    // Method batalkanSesiQrisKeluar untuk membatalkan sesi QRIS aktif dan langsung mengembalikan OLED keluar ke tampilan awal
    public Map<String, Object> batalkanSesiQrisKeluar()
    {
        Map<String, Object> currentSession = this.pendingExitSession;
        int gate = (currentSession != null && currentSession.get("gate") instanceof Number num) ? num.intValue() : 3;
        if (currentSession != null && currentSession.get("midtransOrderId") != null)
        {
            final String orderBatal = String.valueOf(currentSession.get("midtransOrderId"));
            eventExecutor.submit(() -> midtransQrisService.batalkanTransaksiMidtrans(orderBatal));
        }
        this.pendingExitSession = buatEmptyPendingExit();

        if (gate >= 1 && gate <= 4)
        {
            oledQrAktif[gate - 1] = false;
            oledCustomUntilMs[gate - 1] = 0L;
            lastOledSignature[gate - 1] = "";
            kembalikanOledKeTampilanAwal(gate);
        }

        kirimEventPaymentGatewayWebSocket("QRIS_CANCELLED", this.pendingExitSession);
        return Map.of(
            "status", "SUKSES",
            "gate", gate,
            "pesan", "Sesi pembayaran QRIS dibatalkan dan layar OLED Gerbang " + gate + " dikembalikan ke tampilan awal."
        );
    }

    // Method getDetailPembayaranMobile untuk mengambil rincian tagihan berdasarkan kode pendek 6 karakter yang dipindai dari QR OLED
    public Map<String, Object> getDetailPembayaranMobile(String shortCode)
    {
        if (shortCode == null || shortCode.isBlank())
        {
            return Map.of("status", "TIDAK_DITEMUKAN", "pesan", "Kode transaksi QR tidak valid.");
        }
        String codeNorm = shortCode.trim().toUpperCase(Locale.ROOT);

        // 1. Cek apakah cocok dengan sesi keluar aktif yang sedang menunggu pembayaran
        Map<String, Object> sesi = this.pendingExitSession;
        if (sesi != null && Boolean.TRUE.equals(sesi.get("active"))
            && codeNorm.equalsIgnoreCase(String.valueOf(sesi.getOrDefault("shortCode", ""))))
        {
            Map<String, Object> resp = new LinkedHashMap<>();
            resp.put("status", "MENUNGGU_PEMBAYARAN");
            resp.put("shortCode", codeNorm);
            resp.put("sessionId", sesi.get("sessionId"));
            resp.put("qrisInvoiceId", sesi.get("qrisInvoiceId"));
            resp.put("merchantName", sesi.get("merchantName"));
            resp.put("merchantCity", sesi.get("merchantCity"));
            resp.put("platNomor", sesi.get("platNomor"));
            resp.put("jenisKendaraan", sesi.get("jenisKendaraan"));
            resp.put("gate", sesi.get("gate"));
            resp.put("idSlot", sesi.get("idSlot"));
            resp.put("durasiMenit", sesi.get("durasiMenit"));
            resp.put("nominalTagihan", sesi.get("nominalTagihan"));
            resp.put("paymentProvider", sesi.get("paymentProvider"));
            resp.put("midtransOrderId", sesi.get("midtransOrderId"));
            resp.put("midtransQrImageUrl", sesi.get("midtransQrImageUrl"));
            resp.put("midtransSimulatorUrl", sesi.get("midtransSimulatorUrl"));
            resp.put("pesan", "Tagihan parkir ditemukan. Silakan selesaikan pembayaran untuk membuka palang.");
            return resp;
        }

        // 2. Cek apakah transaksi dengan kode pendek ini baru saja dilunasi (agar reload halaman HP tetap menampilkan struk LUNAS)
        Map<String, Object> conf = this.lastConfirmedExit;
        if (conf != null && codeNorm.equalsIgnoreCase(String.valueOf(conf.getOrDefault("shortCode", ""))))
        {
            Map<String, Object> resp = new LinkedHashMap<>();
            resp.put("status", "LUNAS");
            resp.put("shortCode", codeNorm);
            resp.put("qrisInvoiceId", conf.get("qrisInvoiceId"));
            resp.put("platNomor", conf.get("platNomor"));
            resp.put("jenisKendaraan", conf.get("jenisKendaraan"));
            resp.put("gate", conf.get("gate"));
            resp.put("idSlot", conf.get("idSlotDibebaskan"));
            resp.put("totalBiaya", conf.get("totalBiaya"));
            resp.put("metodePembayaran", conf.get("metodePembayaran"));
            resp.put("confirmedBy", conf.get("confirmedBy"));
            resp.put("confirmedAt", conf.get("confirmedAt"));
            resp.put("pesan", conf.get("pesan"));
            return resp;
        }

        return Map.of(
            "status", "TIDAK_DITEMUKAN",
            "shortCode", codeNorm,
            "pesan", "Sesi pembayaran QR tidak ditemukan, sudah kedaluwarsa, atau telah dibatalkan."
        );
    }

    // Method prosesPembayaranDariHp untuk melunasi sesi QRIS langsung dari browser HP pengendara setelah memindai QR OLED
    public Map<String, Object> prosesPembayaranDariHp(String shortCode, String namaWallet)
    {
        if (shortCode == null || shortCode.isBlank())
        {
            return Map.of("status", "TIDAK_DITEMUKAN", "pesan", "Kode transaksi QR tidak valid.");
        }
        String codeNorm = shortCode.trim().toUpperCase(Locale.ROOT);
        Map<String, Object> sesi = this.pendingExitSession;

        if (sesi == null || !Boolean.TRUE.equals(sesi.get("active"))
            || !codeNorm.equalsIgnoreCase(String.valueOf(sesi.getOrDefault("shortCode", ""))))
        {
            Map<String, Object> conf = this.lastConfirmedExit;
            if (conf != null && codeNorm.equalsIgnoreCase(String.valueOf(conf.getOrDefault("shortCode", ""))))
            {
                return conf;
            }
            return Map.of(
                "status", "SESI_KEDALUWARSA",
                "servoOpened", false,
                "pesan", "Kode pembayaran QR sudah kedaluwarsa atau tidak lagi aktif."
            );
        }

        String walletLabel = (namaWallet != null && !namaWallet.isBlank()) ? namaWallet.trim() : "QRIS Mobile";
        String sessionId = String.valueOf(sesi.get("sessionId"));
        String orderId = sesi.get("midtransOrderId") != null ? String.valueOf(sesi.get("midtransOrderId")) : null;

        return konfirmasiPembayaranQrisInternal(
            sessionId,
            "Scan QR HP (" + walletLabel + ")",
            null,
            true,
            orderId,
            "mobile_qr_paid",
            LocalDateTime.now().toString()
        );
    }

    // Method getStatusPaymentGatewayQris untuk mengembalikan sesi QRIS aktif beserta status konfigurasi Midtrans & konfirmasi terakhir
    public Map<String, Object> getStatusPaymentGatewayQris()
    {
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("mode", this.modeAktif);
        result.put("mqttConnected", isMqttConnected());
        result.put("servoAutoCloseMs", this.servoAutoCloseMs);
        result.put("midtransConfigured", midtransQrisService.isMidtransAktif());
        result.put("midtransSandbox", midtransQrisService.isMidtransSandbox());
        result.put("midtransSimulatorUrl", MidtransQrisService.MIDTRANS_QRIS_SIMULATOR_URL);
        result.put("detectedLanIp", paymentGatewayQrisService.deteksiHostLanUtama());
        result.put("lanIpCandidates", paymentGatewayQrisService.deteksiDaftarIpLan());
        result.put("session", this.pendingExitSession);
        result.put("lastConfirmedExit", this.lastConfirmedExit);
        result.put("lastFailedExit", this.lastFailedExit);
        return result;
    }

    // Method pembantu kirimUlangQrisJikaAdaSesiAktif saat ESP32 baru kembali online (ESP_ONLINE)
    private void kirimUlangQrisJikaAdaSesiAktif()
    {
        Map<String, Object> currentSession = this.pendingExitSession;
        if (currentSession != null && Boolean.TRUE.equals(currentSession.get("active"))
            && currentSession.get("qrHex") != null && !String.valueOf(currentSession.get("qrHex")).isBlank())
        {
            kirimUlangQrisKeOled();
        }
    }

    // =====================================================================
    // Konfirmasi Pembayaran Keluar dari UI Kiosk (POST /api/iot/confirm-exit-payment)
    // =====================================================================

    // Method konfirmasiPembayaranKeluarDiorama untuk memproses pembayaran E-Toll/QRIS dan membuka servo keluar
    public Map<String, Object> konfirmasiPembayaranKeluarDiorama(String sessionId, String metodePembayaran, BigDecimal saldoEwallet, Integer durasiMenitOpsional)
    {
        Map<String, Object> currentSession = this.pendingExitSession;
        if (currentSession == null || !Boolean.TRUE.equals(currentSession.get("active")))
        {
            return Map.of(
                "status", "TIDAK_ADA_SESI",
                "servoOpened", false,
                "pesan", "Tidak ada sesi pembayaran gerbang keluar fisik yang sedang aktif."
            );
        }

        String activeSessionId = String.valueOf(currentSession.get("sessionId"));
        if (sessionId != null && !sessionId.isBlank() && !activeSessionId.equals(sessionId))
        {
            return Map.of(
                "status", "SESI_KEDALUWARSA",
                "servoOpened", false,
                "pesan", "ID sesi pembayaran tidak cocok atau sudah selesai diproses."
            );
        }

        String platNomor = String.valueOf(currentSession.get("platNomor"));
        String jenisStr = String.valueOf(currentSession.get("jenisKendaraan"));
        JenisKendaraan jenis = "MOTOR".equalsIgnoreCase(jenisStr) ? JenisKendaraan.MOTOR : JenisKendaraan.MOBIL;
        int gate = (currentSession.get("gate") instanceof Number num) ? num.intValue() : (jenis == JenisKendaraan.MOTOR ? 4 : 3);
        MetodePembayaran metodeEnum = konversiMetodePembayaran(metodePembayaran);

        // Eksekusi pelunasan dan pembebasan slot melalui DeteksiPlatService
        HasilDeteksiKeluarDto hasilKeluar = deteksiPlatService.prosesKendaraanKeluar(
            platNomor,
            saldoEwallet != null ? saldoEwallet : BigDecimal.ZERO,
            durasiMenitOpsional,
            jenis,
            metodeEnum
        );

        if ("SALDO_KURANG".equalsIgnoreCase(hasilKeluar.getStatus()))
        {
            // Servo tetap tertutup dan sesi tetap aktif agar pengendara dapat mengganti saldo/durasi atau membayar QRIS
            kirimOledSementara(gate, "SALDO KURANG", "TARIF " + formatRupiahRingkas(hasilKeluar.getTotalBiaya()), "COBA LAGI DI KIOSK", 6000);
            Map<String, Object> gagal = new LinkedHashMap<>();
            gagal.put("eventId", "FAIL-" + System.currentTimeMillis());
            gagal.put("sessionId", activeSessionId);
            gagal.put("gate", gate);
            gagal.put("jenisKendaraan", jenis.name());
            gagal.put("status", "SALDO_KURANG");
            gagal.put("platNomor", hasilKeluar.getPlatNomor());
            gagal.put("waktuMasuk", hasilKeluar.getWaktuMasuk());
            gagal.put("waktuKeluar", hasilKeluar.getWaktuKeluar());
            gagal.put("durasiJam", hasilKeluar.getDurasiJam());
            gagal.put("totalBiaya", hasilKeluar.getTotalBiaya());
            gagal.put("nominalTagihan", hasilKeluar.getTotalBiaya());
            gagal.put("saldoEwallet", saldoEwallet != null ? saldoEwallet : BigDecimal.ZERO);
            gagal.put("idSlotDibebaskan", hasilKeluar.getIdSlotDibebaskan());
            gagal.put("metodePembayaran", metodeEnum.name());
            gagal.put("servoOpened", false);
            gagal.put("failedAt", LocalDateTime.now().toString());
            gagal.put("pesan", hasilKeluar.getPesan());
            this.lastFailedExit = gagal;
            kirimEventPaymentGatewayWebSocket("EXIT_PAYMENT_FAILED", gagal);
            return gagal;
        }

        if ("SUKSES".equalsIgnoreCase(hasilKeluar.getStatus()))
        {
            // Tutup sesi pending exit, buka palang servo keluar, dan matikan LED HIJAU slot setelah pembayaran lunas
            bukaPalangKeluarSetelahLunas(jenis, platNomor, hasilKeluar.getTotalBiaya(), true);

            boolean isGratis = hasilKeluar.getTotalBiaya() == null || hasilKeluar.getTotalBiaya().compareTo(BigDecimal.ZERO) == 0;
            Map<String, Object> sukses = new LinkedHashMap<>();
            sukses.put("sessionId", activeSessionId);
            sukses.put("gate", gate);
            sukses.put("jenisKendaraan", jenis.name());
            sukses.put("status", "SUKSES");
            sukses.put("platNomor", hasilKeluar.getPlatNomor());
            sukses.put("waktuMasuk", hasilKeluar.getWaktuMasuk());
            sukses.put("waktuKeluar", hasilKeluar.getWaktuKeluar());
            sukses.put("durasiJam", hasilKeluar.getDurasiJam());
            sukses.put("totalBiaya", hasilKeluar.getTotalBiaya());
            sukses.put("nominalTagihan", hasilKeluar.getTotalBiaya());
            sukses.put("idSlotDibebaskan", hasilKeluar.getIdSlotDibebaskan());
            sukses.put("metodePembayaran", metodeEnum.name());
            sukses.put("confirmedAt", LocalDateTime.now().toString());
            sukses.put("servoOpened", true);
            sukses.put("pesan", isGratis
                ? "Gratis (Grace Period <= 10 menit) — Palang Servo Gerbang " + gate + " Terbuka!"
                : "Pembayaran Lunas (" + metodeEnum.name() + ") — Palang Servo Gerbang " + gate + " Terbuka!");
            this.lastConfirmedExit = sukses;
            this.lastFailedExit = null;
            kirimEventPaymentGatewayWebSocket("EXIT_PAYMENT_CONFIRMED", sukses);
            return sukses;
        }

        return Map.of(
            "status", hasilKeluar.getStatus(),
            "platNomor", hasilKeluar.getPlatNomor() != null ? hasilKeluar.getPlatNomor() : platNomor,
            "nominalTagihan", hasilKeluar.getTotalBiaya() != null ? hasilKeluar.getTotalBiaya() : BigDecimal.ZERO,
            "servoOpened", false,
            "pesan", hasilKeluar.getPesan() != null ? hasilKeluar.getPesan() : ""
        );
    }

    // Method bukaPalangMasukSetelahAlokasi untuk membuka cepat servo gerbang masuk, menampilkan plat/slot di OLED, dan menyalakan LED KUNING
    public void bukaPalangMasukSetelahAlokasi(JenisKendaraan jenis, String platNomor, String idSlot)
    {
        if (!MODE_IOT_DIORAMA.equals(modeAktif))
        {
            return;
        }
        int gate = (jenis == JenisKendaraan.MOTOR) ? 2 : 1;
        // Prioritaskan pengiriman perintah servo BUKA paling pertama agar palang langsung terangkat (< 1 detik total)
        kirimPerintahServo(gate, "BUKA", servoAutoCloseMs);
        kirimOledSementara(
            gate,
            platNomor != null ? platNomor : "MASUK",
            "SLOT: " + (idSlot != null ? idSlot : "-"),
            "SILAKAN MASUK",
            5000
        );
        // Jalankan sinkronisasi auto-full 96 slot & LED di background worker agar tidak menahan respons Kiosk maupun servo
        lastPublishedLedsSignature = "";
        eventExecutor.submit(() -> {
            sinkronkanAutoFullDiorama();
            sinkronkanLedDanOledKeEsp32();
        });
    }

    // Method bukaPalangKeluarSetelahLunas untuk membuka servo gerbang keluar, menampilkan OLED lunas/gratis, dan mematikan LED HIJAU
    public void bukaPalangKeluarSetelahLunas(JenisKendaraan jenis, String platNomor, BigDecimal totalBiaya)
    {
        bukaPalangKeluarSetelahLunas(jenis, platNomor, totalBiaya, false);
    }

    // Overload bukaPalangKeluarSetelahLunas dengan opsi paksaKirimHardware agar konfirmasi QRIS tetap membuka palang saat MQTT aktif
    public void bukaPalangKeluarSetelahLunas(JenisKendaraan jenis, String platNomor, BigDecimal totalBiaya, boolean paksaKirimHardware)
    {
        int gate = (jenis == JenisKendaraan.MOTOR) ? 4 : 3;
        int idx = gate - 1;
        // Selalu tutup sesi pending exit & matikan penguncian QRIS meskipun broker MQTT sedang terputus
        this.pendingExitSession = buatEmptyPendingExit();
        this.oledQrAktif[idx] = false;

        boolean isDiorama = MODE_IOT_DIORAMA.equals(modeAktif);
        if (!isDiorama && !(paksaKirimHardware && isMqttConnected()))
        {
            return;
        }

        boolean isGratis = (totalBiaya == null || totalBiaya.compareTo(BigDecimal.ZERO) == 0);
        // Prioritaskan pengiriman perintah servo BUKA pertama kali agar palang keluar langsung terangkat
        kirimPerintahServo(gate, "BUKA", servoAutoCloseMs);
        // Ganti tampilan QR Code di OLED menjadi status LUNAS selama palang terbuka
        kirimOledSementara(
            gate,
            platNomor != null ? platNomor : "KELUAR",
            isGratis ? "GRATIS - KELUAR" : "LUNAS - HATI2",
            "SILAKAN KELUAR",
            servoAutoCloseMs
        );

        // Jadwalkan pemulihan tampilan OLED ke tampilan awal sebagai fallback apabila event GATE_CLOSED tertunda
        oledResetScheduler.schedule(() -> {
            if (!oledQrAktif[idx])
            {
                servoTerbuka[idx] = false;
                sudutServoDeg[idx] = 0;
                oledCustomUntilMs[idx] = 0L;
                lastOledSignature[idx] = "";
                kembalikanOledKeTampilanAwal(gate);
            }
        }, servoAutoCloseMs + 700L, TimeUnit.MILLISECONDS);

        if (isDiorama)
        {
            // Jalankan sinkronisasi DB auto-full & LED di background agar servo keluar dan respons Kiosk langsung meluncur
            lastPublishedLedsSignature = "";
            eventExecutor.submit(() -> {
                sinkronkanAutoFullDiorama();
                sinkronkanLedDanOledKeEsp32();
                sinkronkanStatusStabilDariDb();
            });
        }
    }

    // =====================================================================
    // Manajemen Switch Mode (FULL_APP <-> IOT_DIORAMA) & Reset Diorama
    // =====================================================================

    // Method switchMode untuk memindahkan sistem antara Mode 1 (FULL_APP) dan Mode 2 (IOT_DIORAMA)
    public Map<String, Object> switchMode(String modeBaru, Double thresholdCmOpsional)
    {
        if (modeBaru == null || (!MODE_FULL_APP.equalsIgnoreCase(modeBaru.trim()) && !MODE_IOT_DIORAMA.equalsIgnoreCase(modeBaru.trim())))
        {
            throw new IllegalArgumentException("Nilai mode harus 'FULL_APP' atau 'IOT_DIORAMA'.");
        }

        String normalizedMode = MODE_IOT_DIORAMA.equalsIgnoreCase(modeBaru.trim()) ? MODE_IOT_DIORAMA : MODE_FULL_APP;

        synchronized (stateLock)
        {
            if (thresholdCmOpsional != null && thresholdCmOpsional > 0)
            {
                this.ultrasonicThresholdCm = thresholdCmOpsional;
            }
            this.modeAktif = normalizedMode;
            // Reset streak debounce saat berganti mode
            Arrays.fill(streakSama, 0);
        }

        if (MODE_FULL_APP.equals(normalizedMode))
        {
            // Kembalikan seluruh slot filler diorama menjadi KOSONG & tutup sesi exit fisik
            int cleared = bersihkanSlotFillerDiorama(null);
            this.pendingExitSession = buatEmptyPendingExit();
            Arrays.fill(oledQrAktif, false);
            this.fullMobil = false;
            this.fullMotor = false;
            kirimBatchLedMqtt(new String[] { LED_OFF, LED_OFF, LED_OFF, LED_OFF });
            Arrays.fill(oledCustomUntilMs, 0L);
            for (int g = 1; g <= 4; g++)
            {
                kirimPerintahOled(g, "MODE FULL APP", "SIMULASI AKTIF", "SIAP DIGUNAKAN");
            }
            System.out.println("[IOT-MODE] Beralih ke mode FULL_APP (filler dibersihkan: " + cleared + " slot).");
        }
        else
        {
            // Reset cache OLED & LED agar keempat OLED langsung menampilkan tampilan default masing-masing
            Arrays.fill(oledCustomUntilMs, 0L);
            Arrays.fill(lastOledSignature, "");
            lastPublishedLedsSignature = "";
            // Sinkronkan cache status sensor awal dengan DB lalu jalankan auto-full dan update LED/OLED
            sinkronkanStatusStabilDariDb();
            sinkronkanAutoFullDiorama();
            sinkronkanLedDanOledKeEsp32();
            System.out.println("[IOT-MODE] Beralih ke mode IOT_DIORAMA (4 slot fisik aktif, threshold=" + ultrasonicThresholdCm + " cm).");
        }

        Map<String, Object> resp = new LinkedHashMap<>();
        resp.put("status", "SUKSES");
        resp.put("mode", this.modeAktif);
        resp.put("ultrasonicThresholdCm", this.ultrasonicThresholdCm);
        resp.put("pesan", MODE_IOT_DIORAMA.equals(this.modeAktif)
            ? "Sistem beralih ke Mode Diorama IoT 4 Slot (B1-01, B1-02, M1-01, M1-02)."
            : "Sistem kembali ke Mode Simulasi Aplikasi Penuh (48 Mobil + 48 Motor aktif normal).");
        return resp;
    }

    // Method resetDiorama untuk membersihkan 4 slot fisik, slot filler, log anomali diorama, sesi Kiosk, dan LED/OLED
    public Map<String, Object> resetDiorama()
    {
        // Tutup transaksi aktif BELUM_LUNAS yang menempel pada 4 slot fisik agar plat dapat diuji ulang di demo berikutnya
        List<String> slotList = Arrays.asList(DIORAMA_SLOTS);
        List<TransaksiParkir> transaksiAktif = transaksiParkirRepository.findByStatusPembayaranOrderByWaktuMasukAsc(StatusPembayaran.BELUM_LUNAS);
        LocalDateTime sekarang = LocalDateTime.now();
        for (TransaksiParkir trx : transaksiAktif)
        {
            if (trx.getSlotDipilih() != null && slotList.contains(trx.getSlotDipilih().getIdSlot()))
            {
                trx.setWaktuKeluar(sekarang);
                trx.setDurasiTotalMenit(0);
                trx.setNominalTagihan(BigDecimal.ZERO);
                trx.setStatusPembayaran(StatusPembayaran.GRACE_PERIOD_FREE);
                transaksiParkirRepository.save(trx);
            }
        }

        // Kosongkan 4 slot fisik diorama & tutup log anomali aktif pada 4 slot tersebut
        for (String idSlot : DIORAMA_SLOTS)
        {
            slotParkirRepository.findById(idSlot).ifPresent(slot -> {
                slot.setStatusSlot(StatusSlot.KOSONG);
                slot.setKendaraanAktif(null);
                slot.setWaktuDipesan(null);
                slotParkirRepository.save(slot);
                kirimPembaruanDenahWebSocket(idSlot, "KOSONG", "INFO");
            });

            List<LogOperasionalIoT> logsSlot = logOperasionalIoTRepository.findBySlotTerkait_IdSlotOrderByWaktuKejadianDesc(idSlot);
            for (LogOperasionalIoT log : logsSlot)
            {
                if (log.getStatusResolusi() == StatusResolusi.BELUM_DITANGANI)
                {
                    log.setStatusResolusi(StatusResolusi.SELESAI_DIVALIDASI);
                    log.setJenisAnomali("RESET_DIORAMA");
                    log.setCatatanDetail((log.getCatatanDetail() != null ? log.getCatatanDetail() : "") + " [Direset via Kontrol Diorama]");
                    logOperasionalIoTRepository.save(log);
                }
            }
        }

        // Kembalikan seluruh slot filler non-fisik kembali menjadi KOSONG
        int fillerCleared = bersihkanSlotFillerDiorama(null);

        synchronized (stateLock)
        {
            Arrays.fill(streakSama, 0);
            Arrays.fill(prevRawTerdeteksi, false);
            Arrays.fill(statusStabilTerkirim, "KOSONG");
            Arrays.fill(oledCustomUntilMs, 0L);
            Arrays.fill(oledQrAktif, false);
            this.fullMobil = false;
            this.fullMotor = false;
        }

        this.pendingExitSession = buatEmptyPendingExit();
        this.lastConfirmedExit = null;
        this.lastFailedExit = null;
        this.lastEntryEvent = buatEmptyEntryEvent();
        this.lastPublishedLedsSignature = "";
        Arrays.fill(this.lastOledSignature, "");

        // Tutup semua servo dan matikan seluruh LED MKH lalu perbarui tampilan OLED
        for (int g = 1; g <= 4; g++)
        {
            kirimPerintahServo(g, "TUTUP", 0);
        }
        kirimBatchLedMqtt(new String[] { LED_OFF, LED_OFF, LED_OFF, LED_OFF });
        sinkronkanLedDanOledKeEsp32();

        Map<String, Object> resp = new LinkedHashMap<>();
        resp.put("status", "SUKSES");
        resp.put("fillerCleared", fillerCleared);
        resp.put("pesan", "Diorama berhasil di-reset bersih (4 slot fisik & " + fillerCleared + " slot filler dikosongkan, semua LED OFF).");
        return resp;
    }

    // =====================================================================
    // Logika Auto-Full Diorama & Sinkronisasi Sistem Utama
    // =====================================================================

    // Method sinkronkanDariSistemUtama dipanggil oleh hook service utama setelah perubahan status slot, alokasi, atau pembayaran
    public void sinkronkanDariSistemUtama()
    {
        if (MODE_IOT_DIORAMA.equals(modeAktif))
        {
            // Jalankan secara asinkron agar tidak memblokir perintah buka servo gerbang di alur transaksi masuk/keluar
            eventExecutor.submit(() -> {
                sinkronkanAutoFullDiorama();
                sinkronkanLedDanOledKeEsp32();
            });
        }
    }

    // Method sinkronkanAutoFullDiorama untuk mengisi/mengosongkan slot filler secara otomatis sesuai status slot ke-2 diorama
    public void sinkronkanAutoFullDiorama()
    {
        if (!MODE_IOT_DIORAMA.equals(modeAktif))
        {
            return;
        }

        synchronized (autoFullLock)
        {
            // Evaluasi Auto-Full kategori MOBIL: B1-02 TERISI & B1-01 tidak KOSONG -> isi penuh B1-03..B3-16
            this.fullMobil = terapkanAutoFullPerKategori(JenisKendaraan.MOBIL, "B1-01", "B1-02");
            // Evaluasi Auto-Full kategori MOTOR: M1-02 TERISI & M1-01 tidak KOSONG -> isi penuh M1-03..M3-16
            this.fullMotor = terapkanAutoFullPerKategori(JenisKendaraan.MOTOR, "M1-01", "M1-02");
        }
    }

    // Method pembantu terapkanAutoFullPerKategori untuk menyelaraskan seluruh slot filler satu kategori kendaraan
    private boolean terapkanAutoFullPerKategori(JenisKendaraan kategori, String idSlot1, String idSlot2)
    {
        SlotParkir s1 = slotParkirRepository.findById(idSlot1).orElse(null);
        SlotParkir s2 = slotParkirRepository.findById(idSlot2).orElse(null);

        boolean slot1TerisiAtauDipesan = s1 != null && (s1.getStatusSlot() == StatusSlot.TERISI || s1.getStatusSlot() == StatusSlot.DIPESAN);
        boolean slot2Terisi = s2 != null && s2.getStatusSlot() == StatusSlot.TERISI;
        boolean harusPenuh = slot2Terisi && slot1TerisiAtauDipesan;

        // Ambil seluruh slot pada kategori kendaraan terkait di semua lantai (1..3)
        List<SlotParkir> semuaSlotKategori = new ArrayList<>();
        for (int lantai = 1; lantai <= 3; lantai++)
        {
            semuaSlotKategori.addAll(slotParkirRepository.findByLantaiAndJenisKendaraan(lantai, kategori));
        }

        List<SlotParkir> yangDiubah = new ArrayList<>();
        for (SlotParkir slot : semuaSlotKategori)
        {
            String id = slot.getIdSlot();
            // Lewati 2 slot fisik diorama utama (B1-01/B1-02 atau M1-01/M1-02)
            if (idSlot1.equals(id) || idSlot2.equals(id))
            {
                continue;
            }

            // Hanya ubah slot filler yang kendaraanAktif == null agar data transaksi nyata tidak pernah tertimpa
            if (slot.getKendaraanAktif() == null)
            {
                if (harusPenuh && slot.getStatusSlot() != StatusSlot.TERISI && slot.getStatusSlot() != StatusSlot.MAINTENANCE)
                {
                    slot.setStatusSlot(StatusSlot.TERISI);
                    yangDiubah.add(slot);
                }
                else if (!harusPenuh && slot.getStatusSlot() == StatusSlot.TERISI)
                {
                    slot.setStatusSlot(StatusSlot.KOSONG);
                    slot.setWaktuDipesan(null);
                    yangDiubah.add(slot);
                }
            }
        }

        if (!yangDiubah.isEmpty())
        {
            slotParkirRepository.saveAll(yangDiubah);
            // Kirim sinyal perubahan denah ringkas via WebSocket agar peta di Dashboard Web langsung ter-update
            kirimPembaruanDenahWebSocket(yangDiubah.get(0).getIdSlot(), harusPenuh ? "TERISI" : "KOSONG", "INFO");
        }

        return harusPenuh;
    }

    // Method bersihkanSlotFillerDiorama untuk mengembalikan semua slot non-fisik tanpa kendaraan aktif kembali menjadi KOSONG
    private int bersihkanSlotFillerDiorama(JenisKendaraan filterKategori)
    {
        List<String> slotFisikSet = Arrays.asList(DIORAMA_SLOTS);
        List<SlotParkir> terisiList = slotParkirRepository.findByStatusSlot(StatusSlot.TERISI);
        List<SlotParkir> yangDibersihkan = new ArrayList<>();

        for (SlotParkir slot : terisiList)
        {
            if (slotFisikSet.contains(slot.getIdSlot()))
            {
                continue;
            }
            if (filterKategori != null && slot.getJenisKendaraan() != filterKategori)
            {
                continue;
            }
            if (slot.getKendaraanAktif() == null)
            {
                slot.setStatusSlot(StatusSlot.KOSONG);
                slot.setWaktuDipesan(null);
                yangDibersihkan.add(slot);
            }
        }

        if (!yangDibersihkan.isEmpty())
        {
            slotParkirRepository.saveAll(yangDibersihkan);
        }
        return yangDibersihkan.size();
    }

    // Method apakahAdaSlotFisikKosong untuk memeriksa ketersediaan minimal 1 dari 2 slot fisik diorama di kategori terkait
    private boolean apakahAdaSlotFisikKosong(JenisKendaraan kategori)
    {
        String s1Id = (kategori == JenisKendaraan.MOTOR) ? "M1-01" : "B1-01";
        String s2Id = (kategori == JenisKendaraan.MOTOR) ? "M1-02" : "B1-02";

        SlotParkir s1 = slotParkirRepository.findById(s1Id).orElse(null);
        SlotParkir s2 = slotParkirRepository.findById(s2Id).orElse(null);

        boolean s1Kosong = s1 != null && s1.getStatusSlot() == StatusSlot.KOSONG;
        boolean s2Kosong = s2 != null && s2.getStatusSlot() == StatusSlot.KOSONG;
        return s1Kosong || s2Kosong;
    }

    // =====================================================================
    // Sinkronisasi LED MKH & OLED Dinamis ke ESP32 via MQTT /cmd
    // =====================================================================

    // Method sinkronkanLedDanOledKeEsp32 untuk menghitung warna LED MKH terbaru & menyinkronkan otomatis jika ESP32 belum cocok
    public void sinkronkanLedDanOledKeEsp32()
    {
        String[] ledTarget = new String[4];
        boolean adaKetidakcocokanHardware = false;
        for (int i = 0; i < 4; i++)
        {
            ledTarget[i] = tentukanWarnaLedSlot(DIORAMA_SLOTS[i]);
            statusLedTerakhir[i] = ledTarget[i];
            if (!ledTarget[i].equalsIgnoreCase(ledAktualEsp32[i]))
            {
                adaKetidakcocokanHardware = true;
            }
        }

        // Kirim array 4 LED MKH apabila signature berubah ATAU warna LED aktual di ESP32 berbeda (self-healing pasca reboot/reconnect)
        String signature = String.join(",", ledTarget);
        if (isMqttConnected() && (!signature.equals(lastPublishedLedsSignature) || adaKetidakcocokanHardware))
        {
            kirimBatchLedMqtt(ledTarget);
            lastPublishedLedsSignature = signature;
        }

        // Perbarui keempat OLED (Masuk 1..2 & Keluar 3..4) kembali ke tampilan default apabila durasi tampil data kendaraan sudah habis
        if (MODE_IOT_DIORAMA.equals(modeAktif))
        {
            perbaruiOledKapasitasMasuk(1, JenisKendaraan.MOBIL, "B1-01", "B1-02", this.fullMobil);
            perbaruiOledKapasitasMasuk(2, JenisKendaraan.MOTOR, "M1-01", "M1-02", this.fullMotor);
            perbaruiOledDefaultKeluar(3);
            perbaruiOledDefaultKeluar(4);
        }
    }

    // Method tentukanWarnaLedSlot sesuai kontrak mutlak warna LED MKH (OFF / KUNING / HIJAU / MERAH_KEDIP)
    private String tentukanWarnaLedSlot(String idSlot)
    {
        SlotParkir slot = slotParkirRepository.findById(idSlot).orElse(null);
        if (slot == null)
        {
            return LED_OFF;
        }

        // 1. Cek apakah sensor fisik slot berstatus OFF di tabel sensor_iot atau slot MAINTENANCE
        SensorIoT sensor = sensorIoTRepository.findById("SNS-" + idSlot).orElse(null);
        boolean sensorOff = sensor != null && "OFF".equalsIgnoreCase(sensor.getStatusSensor());

        if (sensorOff || slot.getStatusSlot() == StatusSlot.MAINTENANCE)
        {
            return LED_MERAH_KEDIP;
        }

        // 2. Prioritaskan KUNING saat slot sedang DIPESAN secara resmi agar tidak tertimpa log anomali lama
        if (slot.getStatusSlot() == StatusSlot.DIPESAN)
        {
            return LED_KUNING;
        }

        // 3. Cek apakah terdapat log anomali belum ditangani pada slot tersebut
        boolean adaAnomaliBelumDitangani = logOperasionalIoTRepository
            .findBySlotTerkait_IdSlotOrderByWaktuKejadianDesc(idSlot)
            .stream()
            .anyMatch(l -> l.getStatusResolusi() == StatusResolusi.BELUM_DITANGANI);

        if (adaAnomaliBelumDitangani)
        {
            return LED_MERAH_KEDIP;
        }

        // 4. Petakan status slot normal menjadi HIJAU (TERISI) atau OFF (KOSONG)
        if (slot.getStatusSlot() == StatusSlot.TERISI)
        {
            return LED_HIJAU;
        }
        return LED_OFF;
    }

    // Method pembantu perbaruiOledKapasitasMasuk untuk memperbarui teks status sisa slot atau PARKIR PENUH pada OLED gerbang masuk
    private void perbaruiOledKapasitasMasuk(int gate, JenisKendaraan kategori, String id1, String id2, boolean flagPenuh)
    {
        int idx = gate - 1;
        if (System.currentTimeMillis() < oledCustomUntilMs[idx])
        {
            return;
        }

        SlotParkir s1 = slotParkirRepository.findById(id1).orElse(null);
        SlotParkir s2 = slotParkirRepository.findById(id2).orElse(null);
        int sisa = 0;
        if (s1 != null && s1.getStatusSlot() == StatusSlot.KOSONG) sisa++;
        if (s2 != null && s2.getStatusSlot() == StatusSlot.KOSONG) sisa++;

        if (flagPenuh || sisa == 0)
        {
            kirimPerintahOled(gate, "PARKIR PENUH", "SPCT AIoT", "SLOT: 0/2 PENUH");
        }
        else
        {
            kirimPerintahOled(gate, "Selamat Datang", "SPCT AIoT", "SLOT: " + sisa + "/2 TERSEDIA");
        }
    }

    // Method pembantu perbaruiOledDefaultKeluar untuk mengembalikan OLED gerbang keluar ke tampilan default setelah pesan transaksi selesai
    private void perbaruiOledDefaultKeluar(int gate)
    {
        int idx = gate - 1;
        // Jangan menimpa layar OLED gerbang keluar saat QR Code QRIS sedang ditampilkan menunggu konfirmasi petugas
        if (oledQrAktif[idx] || System.currentTimeMillis() < oledCustomUntilMs[idx])
        {
            return;
        }
        kirimPerintahOled(gate, "Sampai Jumpa", "Hati-hati dijalan", "SPCT AIoT");
    }

    // Method kembalikanOledKeTampilanAwal untuk memulihkan layar OLED ke tampilan awal standar begitu palang tertutup
    private void kembalikanOledKeTampilanAwal(int gate)
    {
        if (gate < 1 || gate > 4) return;
        int idx = gate - 1;
        oledQrAktif[idx] = false;
        oledCustomUntilMs[idx] = 0L;
        lastOledSignature[idx] = "";

        if (gate == 1)
        {
            perbaruiOledKapasitasMasuk(1, JenisKendaraan.MOBIL, "B1-01", "B1-02", this.fullMobil);
        }
        else if (gate == 2)
        {
            perbaruiOledKapasitasMasuk(2, JenisKendaraan.MOTOR, "M1-01", "M1-02", this.fullMotor);
        }
        else
        {
            kirimPerintahOled(gate, "Sampai Jumpa", "Hati-hati dijalan", "SPCT AIoT");
        }
    }

    // Method sinkronkanStatusStabilDariDb untuk menyamakan cache debounce awal sensor dengan status database saat ini
    private void sinkronkanStatusStabilDariDb()
    {
        synchronized (stateLock)
        {
            for (int i = 0; i < 4; i++)
            {
                SlotParkir slot = slotParkirRepository.findById(DIORAMA_SLOTS[i]).orElse(null);
                if (slot != null)
                {
                    boolean adaAnomaliAktif = logOperasionalIoTRepository
                        .findBySlotTerkait_IdSlotOrderByWaktuKejadianDesc(DIORAMA_SLOTS[i])
                        .stream()
                        .anyMatch(l -> l.getStatusResolusi() == StatusResolusi.BELUM_DITANGANI);
                    boolean fisikTerisi = slot.getStatusSlot() == StatusSlot.TERISI || adaAnomaliAktif;
                    statusStabilTerkirim[i] = fisikTerisi ? "TERISI" : "KOSONG";
                    prevRawTerdeteksi[i] = fisikTerisi;
                }
            }
        }
    }

    // =====================================================================
    // Pengiriman Perintah MQTT & Kontrol Pengujian Manual (Servo & LED)
    // =====================================================================

    // Method testServo untuk endpoint POST /api/iot/test/servo
    public Map<String, Object> testServo(int servo, String action, Integer autoCloseMsOpsional)
    {
        if (servo < 1 || servo > 4)
        {
            throw new IllegalArgumentException("Nomor servo harus bernilai 1 s.d. 4.");
        }
        String aksiNorm = (action != null && ("TUTUP".equalsIgnoreCase(action.trim()) || "TURUN".equalsIgnoreCase(action.trim())))
            ? "TUTUP"
            : "BUKA";
        int durasiClose = "BUKA".equals(aksiNorm) ? (autoCloseMsOpsional != null ? autoCloseMsOpsional : servoAutoCloseMs) : 0;

        kirimPerintahServo(servo, aksiNorm, durasiClose);

        Map<String, Object> resp = new LinkedHashMap<>();
        resp.put("status", "TERKIRIM");
        resp.put("servo", servo);
        resp.put("action", aksiNorm);
        resp.put("autoCloseMs", durasiClose);
        resp.put("mqttConnected", isMqttConnected());
        resp.put("pesan", "Perintah servo gerbang " + servo + " (" + aksiNorm + ") "
            + (isMqttConnected() ? "telah dikirim via MQTT." : "dicatat (broker MQTT sedang terputus)."));
        return resp;
    }

    // Method testLed untuk endpoint POST /api/iot/test/led
    public Map<String, Object> testLed(int slot, String led)
    {
        if (slot < 1 || slot > 4)
        {
            throw new IllegalArgumentException("Nomor slot harus bernilai 1 s.d. 4.");
        }
        String warna = led != null ? led.trim().toUpperCase() : LED_OFF;
        if (!List.of(LED_OFF, LED_KUNING, LED_HIJAU, LED_MERAH_KEDIP).contains(warna))
        {
            throw new IllegalArgumentException("Nilai LED harus salah satu dari: OFF, KUNING, HIJAU, MERAH_KEDIP.");
        }

        statusLedTerakhir[slot - 1] = warna;
        lastPublishedLedsSignature = "";
        Map<String, Object> cmd = new LinkedHashMap<>();
        cmd.put("slot", slot);
        cmd.put("led", warna);
        kirimMqttCmd(cmd);

        Map<String, Object> resp = new LinkedHashMap<>();
        resp.put("status", "TERKIRIM");
        resp.put("slot", slot);
        resp.put("led", warna);
        resp.put("mqttConnected", isMqttConnected());
        resp.put("pesan", "Perintah LED slot " + slot + " (" + warna + ") "
            + (isMqttConnected() ? "telah dikirim via MQTT." : "dicatat (broker MQTT sedang terputus)."));
        return resp;
    }

    // Method kirimPerintahServo untuk mempublikasikan perintah buka/tutup palang servo gerbang 1..4 ke topik /cmd
    private void kirimPerintahServo(int servo, String action, int autoCloseMs)
    {
        if (servo < 1 || servo > 4) return;
        boolean buka = "BUKA".equalsIgnoreCase(action) || "NAIK".equalsIgnoreCase(action);
        int idx = servo - 1;
        servoTerbuka[idx] = buka;
        // Sudut terbuka = 90 deg, tertutup = 180 deg (gerbang masuk) atau 0 deg (gerbang keluar)
        sudutServoDeg[idx] = buka ? 90 : (idx < 2 ? 180 : 0);

        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("servo", servo);
        payload.put("action", buka ? "BUKA" : "TUTUP");
        if (buka && autoCloseMs > 0)
        {
            payload.put("autoCloseMs", autoCloseMs);
        }
        kirimMqttCmd(payload);
    }

    // Method kirimBatchLedMqtt untuk mempublikasikan array status 4 LED MKH ke topik /cmd
    private void kirimBatchLedMqtt(String[] leds)
    {
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("leds", Arrays.asList(leds));
        kirimMqttCmd(payload);
    }

    // Method kirimOledSementara untuk mengirim pesan khusus pada OLED dengan durasi penguncian sementara
    private void kirimOledSementara(int gate, String line1, String line2, String line3, long holdMs)
    {
        if (gate < 1 || gate > 4) return;
        oledCustomUntilMs[gate - 1] = System.currentTimeMillis() + holdMs;
        lastOledSignature[gate - 1] = ""; // Paksa kirim pesan terbaru
        kirimPerintahOled(gate, line1, line2, line3);
    }

    // Method kirimPerintahOled untuk mempublikasikan 3 baris teks OLED ke gerbang 1..4 via topik /cmd
    private void kirimPerintahOled(int gate, String line1, String line2, String line3)
    {
        if (gate < 1 || gate > 4) return;
        String l1 = line1 != null ? line1 : "";
        String l2 = line2 != null ? line2 : "";
        String l3 = line3 != null ? line3 : "";
        String sig = "TEXT|" + l1 + "|" + l2 + "|" + l3;

        int idx = gate - 1;
        oledQrAktif[idx] = false;
        oledTextTerakhir[idx] = l1 + "|" + l2 + "|" + l3;
        if (sig.equals(lastOledSignature[idx]))
        {
            return;
        }

        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("oled", gate);
        payload.put("mode", "TEXT");
        payload.put("line1", l1);
        payload.put("line2", l2);
        payload.put("line3", l3);
        if (kirimMqttCmd(payload))
        {
            lastOledSignature[idx] = sig;
        }
    }

    // Method kirimPerintahOledQris untuk mengirim matriks QR Code QRIS nyata beserta info plat & nominal ke OLED SSD1306 128x64
    private boolean kirimPerintahOledQris(int gate, int qrSize, String qrHex, String platNomor, BigDecimal nominalTagihan)
    {
        if (gate < 1 || gate > 4) return false;
        int idx = gate - 1;
        String platText = (platNomor != null && !platNomor.isBlank()) ? platNomor.trim() : "QRIS";
        String nominalText = (nominalTagihan == null || nominalTagihan.compareTo(BigDecimal.ZERO) == 0)
            ? "Rp0"
            : formatRupiahRingkas(nominalTagihan);

        // Kunci OLED pada mode QRIS hingga petugas mengonfirmasi pembayaran atau membatalkan sesi
        oledQrAktif[idx] = true;
        oledCustomUntilMs[idx] = Long.MAX_VALUE;
        oledTextTerakhir[idx] = "QRIS|" + platText + "|" + nominalText;
        String sig = "QRIS|" + qrSize + "|" + qrHex + "|" + platText + "|" + nominalText;

        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("oled", gate);
        payload.put("mode", "QRIS");
        payload.put("qrSize", qrSize);
        payload.put("qrHex", qrHex);
        payload.put("line1", platText);
        payload.put("line2", nominalText);
        payload.put("line3", "SCAN QRIS");

        boolean sent = kirimMqttCmd(payload);
        if (sent)
        {
            lastOledSignature[idx] = sig;
        }
        return sent;
    }

    // Method kirimMqttCmd untuk menserialisasi objek map menjadi JSON lalu mempublikasikannya ke topik /cmd
    private boolean kirimMqttCmd(Map<String, Object> payloadMap)
    {
        try
        {
            String jsonStr = objectMapper.writeValueAsString(payloadMap);
            if (mqttClient != null && mqttClient.isConnected())
            {
                MqttMessage msg = new MqttMessage(jsonStr.getBytes(StandardCharsets.UTF_8));
                msg.setQos(1);
                mqttClient.publish(normalisasiBaseTopic() + "/cmd", msg);
                return true;
            }
            return false;
        }
        catch (Exception ex)
        {
            System.err.println("[IOT-MQTT] Gagal mengirim perintah /cmd: " + ex.getMessage());
            return false;
        }
    }

    // =====================================================================
    // Getter Status Lengkap & Endpoint Data Kiosk
    // =====================================================================

    // Method getStatusLengkap untuk membangun payload JSON GET /api/iot/status secara ringan tanpa memblokir MQTT
    public Map<String, Object> getStatusLengkap()
    {
        List<Map<String, Object>> slotSnapshots = new ArrayList<>();
        for (int i = 0; i < 4; i++)
        {
            String idSlot = DIORAMA_SLOTS[i];
            SlotParkir slotDb = slotParkirRepository.findById(idSlot).orElse(null);
            String statusDb = slotDb != null ? slotDb.getStatusSlot().name() : StatusSlot.KOSONG.name();
            String ledSaatIni = tentukanWarnaLedSlot(idSlot);
            boolean isAnomali = LED_MERAH_KEDIP.equals(ledSaatIni);

            Map<String, Object> slotItem = new LinkedHashMap<>();
            slotItem.put("index", i + 1);
            slotItem.put("idSlot", idSlot);
            slotItem.put("jenis", idSlot.startsWith("M") ? "MOTOR" : "MOBIL");
            slotItem.put("jarakCm", jarakSensorCm[i]);
            slotItem.put("usStatus", statusSensorUs[i]);
            slotItem.put("statusSlot", statusDb);
            slotItem.put("led", ledSaatIni);
            slotItem.put("ledHardware", ledAktualEsp32[i]);
            slotItem.put("anomali", isAnomali);
            slotSnapshots.add(slotItem);
        }

        List<Map<String, Object>> gateSnapshots = new ArrayList<>();
        for (int i = 0; i < 4; i++)
        {
            Map<String, Object> gateItem = new LinkedHashMap<>();
            gateItem.put("index", i + 1);
            gateItem.put("idKamera", DIORAMA_GATES[i]);
            gateItem.put("arah", i < 2 ? "MASUK" : "KELUAR");
            gateItem.put("jenis", (i == 0 || i == 2) ? "MOBIL" : "MOTOR");
            gateItem.put("servoDeg", sudutServoDeg[i]);
            gateItem.put("terbuka", servoTerbuka[i]);
            gateItem.put("oledText", oledTextTerakhir[i]);
            gateSnapshots.add(gateItem);
        }

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("mode", this.modeAktif);
        result.put("mqttConnected", isMqttConnected());
        result.put("brokerUrl", this.mqttBrokerUrl);
        result.put("ultrasonicThresholdCm", this.ultrasonicThresholdCm);
        result.put("fullMobil", this.fullMobil);
        result.put("fullMotor", this.fullMotor);
        result.put("slots", slotSnapshots);
        result.put("gates", gateSnapshots);
        result.put("lastTelemetryAt", this.lastTelemetryAt != null ? this.lastTelemetryAt.toString() : null);
        return result;
    }

    // Method getLastEntryEvent untuk endpoint GET /api/iot/last-entry
    public Map<String, Object> getLastEntryEvent()
    {
        return this.lastEntryEvent;
    }

    // Method getPendingExitSession untuk endpoint GET /api/iot/pending-exit
    public Map<String, Object> getPendingExitSession()
    {
        return this.pendingExitSession;
    }

    // =====================================================================
    // Method Pembantu Internal
    // =====================================================================

    private void simpanLastEntryEvent(
        int gate,
        String status,
        String platNomor,
        String jenisKendaraan,
        String slotDialokasikan,
        Integer lantaiSlot,
        List<TitikRuteDto> jalurRuteGraf,
        String pesan
    )
    {
        Map<String, Object> ev = new LinkedHashMap<>();
        ev.put("eventId", UUID.randomUUID().toString());
        ev.put("timestamp", LocalDateTime.now().toString());
        ev.put("gate", gate);
        ev.put("status", status);
        ev.put("platNomor", platNomor);
        ev.put("jenisKendaraan", jenisKendaraan);
        ev.put("slotDialokasikan", slotDialokasikan);
        ev.put("lantaiSlot", lantaiSlot);
        ev.put("jalurRuteGraf", jalurRuteGraf != null ? jalurRuteGraf : List.of());
        ev.put("pesan", pesan);
        this.lastEntryEvent = ev;
    }

    private Map<String, Object> buatEmptyEntryEvent()
    {
        Map<String, Object> empty = new LinkedHashMap<>();
        empty.put("eventId", null);
        empty.put("timestamp", null);
        empty.put("gate", null);
        empty.put("status", null);
        empty.put("platNomor", null);
        empty.put("jenisKendaraan", null);
        empty.put("slotDialokasikan", null);
        empty.put("lantaiSlot", null);
        empty.put("jalurRuteGraf", List.of());
        empty.put("pesan", null);
        return empty;
    }

    // Method simpanStatusScanKeluar untuk memperbarui status scanning atau error sementara pada endpoint pending-exit
    private void simpanStatusScanKeluar(int gate, String jenisKendaraan, boolean scanning, String scanError)
    {
        Map<String, Object> state = buatEmptyPendingExit();
        state.put("scanning", scanning);
        state.put("scanningGate", gate);
        state.put("scanningJenis", jenisKendaraan);
        state.put("scanError", scanError);
        state.put("scanEventId", UUID.randomUUID().toString());
        this.pendingExitSession = state;
    }

    private Map<String, Object> buatEmptyPendingExit()
    {
        Map<String, Object> empty = new LinkedHashMap<>();
        empty.put("sessionId", null);
        empty.put("active", false);
        empty.put("scanning", false);
        empty.put("scanningGate", null);
        empty.put("scanningJenis", null);
        empty.put("scanError", null);
        empty.put("scanEventId", null);
        empty.put("gate", null);
        empty.put("platNomor", null);
        empty.put("jenisKendaraan", null);
        empty.put("idSlot", null);
        empty.put("waktuMasuk", null);
        empty.put("durasiMenit", 0);
        empty.put("nominalTagihan", BigDecimal.ZERO);
        empty.put("statusPembayaran", null);
        empty.put("paymentGatewayStatus", null);
        empty.put("metodePembayaran", null);
        empty.put("qrisInvoiceId", null);
        empty.put("merchantName", null);
        empty.put("merchantCity", null);
        empty.put("merchantNmid", null);
        empty.put("qrisPayload", null);
        empty.put("qrisCompactPayload", null);
        empty.put("qrSize", 0);
        empty.put("qrHex", null);
        empty.put("oledQrActive", false);
        empty.put("oledQrSent", false);
        empty.put("pesan", null);
        return empty;
    }

    // Method kirimEventPaymentGatewayWebSocket untuk menyiarkan perubahan status QRIS ke Dashboard Web Petugas secara real-time
    private void kirimEventPaymentGatewayWebSocket(String eventType, Map<String, Object> data)
    {
        if (messagingTemplate == null) return;
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("event", eventType);
        payload.put("timestamp", LocalDateTime.now().toString());
        payload.put("data", data);
        messagingTemplate.convertAndSend("/topic/payment-gateway", payload);
    }

    private void kirimPembaruanDenahWebSocket(String idSlot, String statusBaru, String tingkatKeparahan)
    {
        if (messagingTemplate == null) return;
        Map<String, String> payload = new LinkedHashMap<>();
        payload.put("idSlot", idSlot);
        payload.put("statusBaru", statusBaru);
        payload.put("tingkatKeparahan", tingkatKeparahan);
        messagingTemplate.convertAndSend("/topic/monitoring", payload);
    }

    private MetodePembayaran konversiMetodePembayaran(String metode)
    {
        if (metode == null || metode.isBlank()) return MetodePembayaran.ETOLL_MANDIRI;
        try
        {
            return MetodePembayaran.valueOf(metode.trim().toUpperCase());
        }
        catch (IllegalArgumentException ex)
        {
            return MetodePembayaran.ETOLL_MANDIRI;
        }
    }

    private String formatRupiahRingkas(BigDecimal nominal)
    {
        long val = nominal != null ? nominal.longValue() : 0L;
        return "Rp" + NumberFormat.getInstance(Locale.forLanguageTag("id-ID")).format(val);
    }

    private String normalisasiBaseTopic()
    {
        String base = mqttBaseTopic != null ? mqttBaseTopic.trim() : "esp32/parkir/proyek4";
        return base.endsWith("/") ? base.substring(0, base.length() - 1) : base;
    }

    private boolean isMqttConnected()
    {
        return mqttClient != null && mqttClient.isConnected();
    }
}
