package com.spct.service; // Nama package dari modul layanan logika bisnis sistem

// Import DTO HasilAlokasiRuteDto dari package dto
import com.spct.dto.HasilAlokasiRuteDto;
// Import DTO HasilDeteksiKeluarDto dari package dto
import com.spct.dto.HasilDeteksiKeluarDto;
// Import DTO HasilDeteksiMasukDto dari package dto
import com.spct.dto.HasilDeteksiMasukDto;
// Import entitas dan enum model sistem
import com.spct.model.*;
// Import repositori DataKendaraanRepository dari package repository
import com.spct.repository.DataKendaraanRepository;
// Import repositori KameraAnprRepository dari package repository
import com.spct.repository.KameraAnprRepository;
// Import repositori LogDeteksiPlatRepository dari package repository
import com.spct.repository.LogDeteksiPlatRepository;
// Import repositori PembayaranRepository dari package repository
import com.spct.repository.PembayaranRepository;
// Import repositori SlotParkirRepository dari package repository
import com.spct.repository.SlotParkirRepository;
// Import repositori TransaksiParkirRepository dari package repository
import com.spct.repository.TransaksiParkirRepository;
// Import anotasi Autowired dari Spring Framework
import org.springframework.beans.factory.annotation.Autowired;
// Import anotasi Value dari Spring Framework untuk membaca properti aplikasi
import org.springframework.beans.factory.annotation.Value;
// Import anotasi Lazy dari Spring Framework untuk mencegah circular dependency saat injeksi layanan diorama
import org.springframework.context.annotation.Lazy;
// Import anotasi Service dari Spring Framework
import org.springframework.stereotype.Service;
// Import anotasi Transactional dari Spring Framework
import org.springframework.transaction.annotation.Transactional;

// Import pustaka Jackson ObjectMapper untuk deserialisasi JSON respon ALPR
import com.fasterxml.jackson.databind.ObjectMapper;

// Import tipe data BigDecimal untuk nominal tarif rupiah
import java.math.BigDecimal;
// Import tipe data Duration untuk kalkulasi durasi waktu
import java.time.Duration;
// Import tipe data waktu LocalDateTime java
import java.time.LocalDateTime;
// Import koleksi LinkedHashMap dari java util untuk respons JSON terurut
import java.util.LinkedHashMap;
// Import koleksi List dari java util
import java.util.List;
// Import koleksi Map dari java util
import java.util.Map;
// Import kelas pembungkus Optional dari java util
import java.util.Optional;

// Kelas layanan publik java DeteksiPlatService untuk mengorkestrasi pemrosesan kendaraan gerbang masuk dan gerbang keluar
@Service // Menandai kelas ini sebagai Spring Service Bean
public class DeteksiPlatService
{
    // =====================================================================
    // Nilai Konstanta Konfigurasi Sistem
    // =====================================================================

    // Batas minimum confidence score dari model OCR/YOLO agar plat dianggap valid secara otomatis (0.70 = 70%)
    private static final double CONFIDENCE_THRESHOLD = 0.70;

    // =====================================================================
    // Deklarasi Atribut Repository dan Service
    // =====================================================================

    // Injeksi otomatis dependensi DataKendaraanRepository
    @Autowired
    private DataKendaraanRepository dataKendaraanRepository; // Deklarasi atribut dataKendaraanRepository

    // Injeksi otomatis dependensi SlotParkirRepository
    @Autowired
    private SlotParkirRepository slotParkirRepository; // Deklarasi atribut slotParkirRepository

    // Injeksi otomatis dependensi TransaksiParkirRepository
    @Autowired
    private TransaksiParkirRepository transaksiParkirRepository; // Deklarasi atribut transaksiParkirRepository

    // Injeksi otomatis dependensi AlokasiRuteService
    @Autowired
    private AlokasiRuteService alokasiRuteService; // Deklarasi atribut alokasiRuteService

    // Injeksi otomatis dependensi PembayaranRepository
    @Autowired
    private PembayaranRepository pembayaranRepository; // Deklarasi atribut pembayaranRepository

    // Injeksi otomatis dependensi TransaksiPembayaranService
    @Autowired
    private TransaksiPembayaranService transaksiPembayaranService; // Deklarasi atribut transaksiPembayaranService

    // Injeksi otomatis dependensi KameraAnprRepository
    @Autowired
    private KameraAnprRepository kameraAnprRepository; // Deklarasi atribut kameraAnprRepository

    // Injeksi otomatis dependensi LogDeteksiPlatRepository untuk mencatat riwayat pembacaan plat ke database
    @Autowired
    private LogDeteksiPlatRepository logDeteksiPlatRepository; // Deklarasi atribut logDeteksiPlatRepository

    // Injeksi opsional layanan diorama IoT secara lazy agar alokasi & keluar kendaraan menyinkronkan LED/Auto-Full
    @Lazy
    @Autowired(required = false)
    private IotDioramaService iotDioramaService; // Deklarasi atribut iotDioramaService

    // Injeksi alamat URL Edge ALPR Microservice dari application.properties
    @Value("${alpr.microservice.url:http://127.0.0.1:5001}")
    private String alprMicroserviceUrl;

    // Injeksi batas waktu timeout komunikasi HTTP ALPR dalam milidetik (default: 20 detik)
    @Value("${alpr.microservice.timeout-ms:20000}")
    private int alprTimeoutMs;

    // Instansi HttpClient tunggal reusable (HTTP/1.1 keep-alive) agar polling status tidak membuka TCP handshake baru tiap detik
    private final java.net.http.HttpClient alprStatusHttpClient = java.net.http.HttpClient.newBuilder()
        .version(java.net.http.HttpClient.Version.HTTP_1_1)
        .connectTimeout(Duration.ofMillis(3000))
        .build();

    // Instansi ObjectMapper tunggal reusable untuk parsing JSON status ALPR
    private final ObjectMapper alprStatusMapper = new ObjectMapper();

    // Cache singkat status ALPR per URL (2 detik) untuk meredam burst polling dari Dashboard & Kiosk bersamaan
    private final Map<String, Map<String, Object>> alprStatusCache = new java.util.concurrent.ConcurrentHashMap<>();
    private final Map<String, Long> alprStatusCacheTime = new java.util.concurrent.ConcurrentHashMap<>();
    private static final long ALPR_STATUS_CACHE_TTL_MS = 2000L;

    // =====================================================================
    // Method Helper: Normalisasi Format Plat Nomor TNKB Indonesia
    // =====================================================================

    // Method helper formatPlatNomorBaku untuk menstandarisasi format plat nomor TNKB Indonesia menjadi [Daerah] [Nomor] [Seri]
    public static String formatPlatNomorBaku(String inputPlat)
    {
        // Jika input kosong atau bernilai null, kembalikan nilai asal
        if (inputPlat == null || inputPlat.trim().isEmpty())
        {
            return inputPlat;
        }

        // Hilangkan spasi berlebih dan konversi string ke huruf kapital
        String bersih = inputPlat.trim().toUpperCase().replaceAll("\\s+", "");
        // Pola regex baku TNKB Indonesia: 1-2 huruf kode daerah, 1-4 digit nomor polisi, 1-3 huruf seri akhir
        java.util.regex.Pattern pattern = java.util.regex.Pattern.compile("^([A-Z]{1,2})([0-9]{1,4})([A-Z]{1,3})$");
        java.util.regex.Matcher matcher = pattern.matcher(bersih);

        // Jika string cocok dengan pola TNKB Indonesia, format dengan spasi pemisah standar
        if (matcher.matches())
        {
            return matcher.group(1) + " " + matcher.group(2) + " " + matcher.group(3);
        }

        // Jika tidak sesuai pola baku, kembalikan teks hasil pembersihan kapital
        return inputPlat.trim().toUpperCase();
    }

    // =====================================================================
    // Method Utama: Mengorkestrasi seluruh alur pemrosesan kendaraan masuk
    // =====================================================================

    // Method prosesKendaraanMasuk untuk memvalidasi plat, alokasi slot, pencatatan transaksi masuk, dan jalur rute
    @Transactional
    public HasilDeteksiMasukDto prosesKendaraanMasuk(String platNomor, JenisKendaraan jenisKendaraan, double confidenceScore)
    {
        // Menstandarisasi format plat nomor ke format baku TNKB [Daerah] [Nomor] [Seri]
        platNomor = formatPlatNomorBaku(platNomor);

        // Jika nilai confidence score di bawah batas ambang 70%, maka:
        if (confidenceScore < CONFIDENCE_THRESHOLD)
        {
            // Catat log deteksi gagal pada kamera gerbang masuk terkait untuk Activity Stream Dashboard
            catatLogDeteksiPlat("MASUK", jenisKendaraan, "GAGAL", confidenceScore, null);
            // Kembalikan DTO dengan status peringatan CONFIDENCE_RENDAH untuk validasi manual petugas
            return new HasilDeteksiMasukDto(
                "CONFIDENCE_RENDAH", // Status peringatan
                platNomor, // Nomor plat yang terbaca
                null, // Waktu masuk belum dibuat
                null, // ID transaksi belum dibuat
                null, // Slot belum dialokasikan
                null, // Lantai belum diketahui
                null, // Rute belum dihitung
                "Confidence OCR terlalu rendah (" + String.format("%.0f", confidenceScore * 100) + "%). Mohon validasi manual oleh petugas."
            );
        }

        // Validasi duplikasi masuk: tolak kendaraan jika plat sama masih berada di dalam basement (belum keluar dan belum lunas)
        List<TransaksiParkir> transaksiAktifList = transaksiParkirRepository.findTransaksiAktifByPlatNormalized(
            platNomor,
            List.of(StatusPembayaran.LUNAS, StatusPembayaran.GRACE_PERIOD_FREE)
        );
        // Jika ditemukan transaksi aktif yang belum selesai di database, maka:
        if (!transaksiAktifList.isEmpty())
        {
            // Ambil transaksi aktif terbaru dari daftar hasil pencarian
            TransaksiParkir transaksiAktif = transaksiAktifList.get(0);
            // Ambil objek slot parkir yang terikat pada transaksi aktif
            SlotParkir slotAktifObj = transaksiAktif.getSlotDipilih();
            // Ambil kode ID slot jika tersedia, atau gunakan tanda hubung '-'
            String slotAktif = (slotAktifObj != null) ? slotAktifObj.getIdSlot() : "-";
            // Ambil nomor lantai slot jika objek slot tersedia
            Integer lantaiAktif = (slotAktifObj != null) ? slotAktifObj.getLantai() : null;
            // Susun keterangan posisi kendaraan berdasarkan status slot (TERISI atau baru DIPESAN)
            String keteranganPosisi = (slotAktifObj != null && slotAktifObj.getStatusSlot() == StatusSlot.TERISI)
                ? "sudah menempati slot " + slotAktif
                : "sedang dialokasikan ke slot " + slotAktif + " (belum menempati slot)";

            // Kembalikan DTO penolakan dengan status KENDARAAN_SUDAH_DI_DALAM tanpa mengalokasikan slot baru
            return new HasilDeteksiMasukDto(
                "KENDARAAN_SUDAH_DI_DALAM", // Status penolakan duplikasi plat
                transaksiAktif.getKendaraan().getPlatNomor(), // Nomor plat kendaraan yang masih aktif
                transaksiAktif.getWaktuMasuk(), // Waktu masuk dari transaksi aktif
                transaksiAktif.getIdTransaksi(), // ID transaksi aktif yang belum selesai
                slotAktif, // Kode slot yang sedang ditempati atau dipesan
                lantaiAktif, // Nomor lantai slot aktif
                null, // Rute tidak dibuat karena akses masuk ditolak
                "Akses ditolak: Kendaraan dengan plat " + transaksiAktif.getKendaraan().getPlatNomor()
                    + " masih berada di dalam basement (" + keteranganPosisi
                    + ", status pembayaran " + transaksiAktif.getStatusPembayaran() + ")." // Pesan penolakan detail
            );
        }

        // Mencari data master kendaraan atau meregistrasikan baru jika belum terdaftar
        DataKendaraan kendaraan = cariAtauDaftarkanKendaraan(platNomor, jenisKendaraan);

        // Memanggil service AlokasiRuteService untuk mencari slot kosong terdekat dan menghitung rute A*
        HasilAlokasiRuteDto hasilAlokasi = alokasiRuteService.prosesAlokasiDanRute(platNomor, jenisKendaraan);

        // Jika seluruh slot parkir penuh, maka:
        if ("BASEMENT_PENUH".equals(hasilAlokasi.getPesanStatus()))
        {
            // Kembalikan DTO dengan status BASEMENT_PENUH
            return new HasilDeteksiMasukDto(
                "BASEMENT_PENUH", // Status basement penuh
                platNomor, // Nomor plat kendaraan
                null, null, null, null, null,
                "Maaf, semua slot parkir penuh. Silakan coba lagi nanti."
            );
        }

        // Mengambil entitas SlotParkir yang dialokasikan dari database
        SlotParkir slotYangDipilih = slotParkirRepository
            .findById(hasilAlokasi.getIdSlotDialokasikan())
            .orElseThrow();

        // Instansiasi entitas TransaksiParkir baru dengan kendaraan dan slot yang dipilih
        TransaksiParkir transaksiParkir = new TransaksiParkir(kendaraan, slotYangDipilih);
        // Menyimpan data tiket transaksi parkir baru ke database
        TransaksiParkir transaksiTersimpan = transaksiParkirRepository.save(transaksiParkir);

        // Catat log deteksi plat berhasil pada kamera gerbang masuk agar tampil pada Operasional Gerbang
        catatLogDeteksiPlat("MASUK", jenisKendaraan, "BERHASIL", confidenceScore, kendaraan);

        // Hook sinkronisasi diorama IoT setelah alokasi slot baru agar LED MKH langsung menyala KUNING
        if (iotDioramaService != null)
        {
            iotDioramaService.sinkronkanDariSistemUtama();
        }

        // Mengembalikan objek DTO HasilDeteksiMasukDto lengkap ke terminal Kiosk
        return new HasilDeteksiMasukDto(
            "SUKSES", // Status operasi berhasil
            platNomor, // Nomor plat kendaraan
            transaksiTersimpan.getWaktuMasuk(), // Waktu kedatangan masuk
            transaksiTersimpan.getIdTransaksi(), // Nomor tiket transaksi
            hasilAlokasi.getIdSlotDialokasikan(), // Slot parkir tujuan
            hasilAlokasi.getLantaiSlot(), // Lantai parkir tujuan
            hasilAlokasi.getUrutan(), // Rute navigasi visual
            "Selamat datang! Silakan menuju slot parkir Anda."
        );
    }

    // =====================================================================
    // Method Pendukung: Cari atau daftarkan kendaraan baru
    // =====================================================================

    // Method cariAtauDaftarkanKendaraan untuk mencari atau mendaftarkan kendaraan baru
    private DataKendaraan cariAtauDaftarkanKendaraan(String platNomor, JenisKendaraan jenisKendaraan)
    {
        // Standarisasi plat nomor ke format baku TNKB
        String platBaku = formatPlatNomorBaku(platNomor);
        // String plat nomor tanpa spasi untuk kompatibilitas pencarian data lama
        String platTanpaSpasi = platBaku.replace(" ", "");

        // Mencari kendaraan di database berdasarkan plat nomor baku atau tanpa spasi
        DataKendaraan terdaftar = dataKendaraanRepository.findByPlatNomor(platBaku)
            .or(() -> dataKendaraanRepository.findByPlatNomor(platTanpaSpasi))
            .orElse(null);

        // Jika kendaraan sudah ada, maka:
        if (terdaftar != null)
        {
            // Jika jenis kendaraan berbeda dengan yang tersimpan, perbarui jenisnya
            if (terdaftar.getJenisKendaraan() != jenisKendaraan)
            {
                terdaftar.setJenisKendaraan(jenisKendaraan);
                terdaftar = dataKendaraanRepository.save(terdaftar);
            }
            return terdaftar;
        }

        // Jika kendaraan baru, instansiasi entitas DataKendaraan baru dan simpan ke database
        return dataKendaraanRepository.save(new DataKendaraan(platBaku, jenisKendaraan));
    }

    // =====================================================================
    // Method: Mengorkestrasi pemrosesan kendaraan keluar
    // =====================================================================

    // Overload method prosesKendaraanKeluar dengan 2 parameter
    @Transactional
    public HasilDeteksiKeluarDto prosesKendaraanKeluar(String platNomor, BigDecimal saldoEwallet)
    {
        return prosesKendaraanKeluar(platNomor, saldoEwallet, null);
    }

    // Overload method prosesKendaraanKeluar dengan 3 parameter
    @Transactional
    public HasilDeteksiKeluarDto prosesKendaraanKeluar(String platNomor, BigDecimal saldoEwallet, Integer durasiMenitSimulasi)
    {
        return prosesKendaraanKeluar(platNomor, saldoEwallet, durasiMenitSimulasi, null);
    }

    // Overload method prosesKendaraanKeluar dengan 4 parameter (metode pembayaran default ETOLL_MANDIRI)
    @Transactional
    public HasilDeteksiKeluarDto prosesKendaraanKeluar(String platNomor, BigDecimal saldoEwallet, Integer durasiMenitSimulasi, JenisKendaraan jenisKendaraan)
    {
        return prosesKendaraanKeluar(platNomor, saldoEwallet, durasiMenitSimulasi, jenisKendaraan, MetodePembayaran.ETOLL_MANDIRI);
    }

    // Method lengkap prosesKendaraanKeluar dengan filter jenis kendaraan gerbang, metode pembayaran, dan validasi berlipat (double validation)
    @Transactional
    public HasilDeteksiKeluarDto prosesKendaraanKeluar(String platNomor, BigDecimal saldoEwallet, Integer durasiMenitSimulasi, JenisKendaraan jenisKendaraan, MetodePembayaran metodePembayaran)
    {
        // Tetapkan kanal pembayaran default ke ETOLL_MANDIRI jika parameter metodePembayaran bernilai null
        MetodePembayaran kanalBayar = (metodePembayaran != null) ? metodePembayaran : MetodePembayaran.ETOLL_MANDIRI;
        // Inisialisasi variabel transaksi dengan nilai awal null
        TransaksiParkir transaksi = null;

        // Evaluasi apakah plat nomor dikirim secara spesifik (bukan antrean otomatis)
        boolean isPlatSpesifik = (platNomor != null && !platNomor.trim().isEmpty() 
                                  && !"QUEUE".equalsIgnoreCase(platNomor.trim()) 
                                  && !"AUTO".equalsIgnoreCase(platNomor.trim()));

        // Jika plat nomor valid dan spesifik, cari transaksi aktifnya di database
        if (isPlatSpesifik) 
        {
            // Standarisasi plat nomor ke format baku TNKB
            String platBaku = formatPlatNomorBaku(platNomor);
            // String plat nomor tanpa spasi untuk kompatibilitas data transaksi lama
            String platTanpaSpasi = platBaku.replace(" ", "");

            // Mencari transaksi aktif berdasarkan format ber-spasi atau tanpa spasi
            transaksi = transaksiParkirRepository.findFirstByKendaraan_PlatNomorAndStatusPembayaranOrderByWaktuMasukDesc(
                    platBaku, StatusPembayaran.BELUM_LUNAS)
                .or(() -> transaksiParkirRepository.findFirstByKendaraan_PlatNomorAndStatusPembayaranOrderByWaktuMasukDesc(
                    platTanpaSpasi, StatusPembayaran.BELUM_LUNAS))
                .orElse(null);

            // Jika plat spesifik dicari namun tidak ditemukan di database kendaraan aktif, tolak transaksi
            if (transaksi == null)
            {
                return new HasilDeteksiKeluarDto(
                    "KENDARAAN_TIDAK_DITEMUKAN", 
                    platBaku, 
                    null, 
                    null, 
                    0, 
                    BigDecimal.ZERO, 
                    "Plat nomor " + platBaku + " tidak ditemukan dalam daftar parkir aktif (mungkin belum masuk atau sudah lunas)."
                );
            }
        }

        // Jika bukan plat spesifik (mode simulasi antrean FIFO), ambil kendaraan terdepan
        if (transaksi == null) 
        {
            transaksi = (jenisKendaraan == null)
                ? transaksiParkirRepository.findFirstByStatusPembayaranOrderByWaktuMasukAsc(StatusPembayaran.BELUM_LUNAS).orElse(null)
                : transaksiParkirRepository.findFirstByStatusPembayaranAndKendaraan_JenisKendaraanOrderByWaktuMasukAsc(
                        StatusPembayaran.BELUM_LUNAS, jenisKendaraan).orElse(null);
        }

        // Jika tidak ada transaksi kendaraan yang aktif sama sekali di database, maka:
        if (transaksi == null) 
        {
            // Kembalikan DTO KENDARAAN_TIDAK_DITEMUKAN
            return new HasilDeteksiKeluarDto("KENDARAAN_TIDAK_DITEMUKAN", platNomor, null, null, 0, BigDecimal.ZERO, "Tidak ada kendaraan di dalam area parkir (semua sudah lunas / basement kosong).");
        }

        // Mengambil plat nomor definitif dari data transaksi kendaraan aktif
        platNomor = transaksi.getKendaraan().getPlatNomor();

        // =====================================================================
        // VALIDASI BERLIPAT (DOUBLE VALIDATION)
        // =====================================================================

        // 1. Validasi Kesesuaian Kategori Kendaraan dengan Gerbang Keluar
        if (jenisKendaraan != null && transaksi.getKendaraan().getJenisKendaraan() != jenisKendaraan)
        {
            return new HasilDeteksiKeluarDto(
                "JENIS_KENDARAAN_MISMATCH",
                platNomor,
                transaksi.getWaktuMasuk(),
                null,
                0,
                BigDecimal.ZERO,
                "Ketidaksesuaian gerbang: Kendaraan " + platNomor + " bertipe " + transaksi.getKendaraan().getJenisKendaraan() + " namun melalui gerbang keluar " + jenisKendaraan + "."
            );
        }

        // 2. Validasi Integritas Slot Parkir: Memastikan slot parkir tercatat valid pada tiket masuk
        SlotParkir slotTersimpan = transaksi.getSlotDipilih();
        if (slotTersimpan == null)
        {
            return new HasilDeteksiKeluarDto(
                "ANOMALI_SLOT_TIDAK_VALID",
                platNomor,
                transaksi.getWaktuMasuk(),
                null,
                0,
                BigDecimal.ZERO,
                "Anomali integritas data: Kendaraan " + platNomor + " tidak memiliki keterikatan slot parkir yang valid."
            );
        }

        // Mengambil identifier kode slot yang akan dilepaskan (misal: B01-M01)
        String idSlotDibebaskan = slotTersimpan.getIdSlot();

        // Mencatat waktu saat ini sebagai waktu keluar kendaraan
        LocalDateTime waktuKeluar = LocalDateTime.now();
        // Mengambil timestamp waktu masuk awal kendaraan
        LocalDateTime waktuMasuk = transaksi.getWaktuMasuk();
        
        // Deklarasi variabel minutes untuk durasi parkir dalam menit
        long minutes;

        // Jika terdapat parameter simulasi durasi menit, maka:
        if (durasiMenitSimulasi != null && durasiMenitSimulasi > 0) 
        {
            minutes = durasiMenitSimulasi; // Gunakan durasi simulasi
            waktuMasuk = waktuKeluar.minusMinutes(minutes); // Mundurkan waktu masuk secara proporsional
            transaksi.setWaktuMasuk(waktuMasuk); // Perbarui waktu masuk pada entitas transaksi
        } 
        else // Jika tidak ada simulasi, hitung selisih durasi nyata:
        {
            Duration duration = Duration.between(waktuMasuk, waktuKeluar); // Hitung interval waktu nyata
            minutes = duration.toMinutes(); // Konversi ke satuan menit
        }

        // Menghitung jumlah jam pembulatan ke atas untuk tampilan kiosk
        long hours = (long) Math.ceil(minutes / 60.0);
        // Memastikan durasi jam minimal 1 jam
        if (hours < 1) hours = 1;
        
        // Menghitung tarif resmi menggunakan rumus TransaksiPembayaranService
        BigDecimal totalBiaya = transaksiPembayaranService.hitungTarif((int) minutes);

        // Jika biaya bernilai 0 (Grace Period <= 10 menit), maka:
        if (totalBiaya.compareTo(BigDecimal.ZERO) == 0)
        {
            transaksi.setWaktuKeluar(waktuKeluar); // Catat timestamp waktu keluar
            transaksi.setDurasiTotalMenit((int) minutes); // Catat total durasi menit
            transaksi.setNominalTagihan(BigDecimal.ZERO); // Tagihan bernilai 0 rupiah
            transaksi.setStatusPembayaran(StatusPembayaran.GRACE_PERIOD_FREE); // Status GRACE_PERIOD_FREE
            transaksiPembayaranService.bebaskanSlotParkir(transaksi); // Lepaskan slot parkir menjadi KOSONG
            transaksiParkirRepository.save(transaksi); // Simpan pembaruan transaksi ke database

            // Catat log deteksi plat berhasil pada kamera gerbang keluar untuk periode bebas tarif
            catatLogDeteksiPlat("KELUAR", transaksi.getKendaraan().getJenisKendaraan(), "BERHASIL", 1.0, transaksi.getKendaraan());

            // Kembalikan respons sukses bebas tarif grace period beserta ID slot yang dibebaskan
            return new HasilDeteksiKeluarDto("SUKSES", platNomor, waktuMasuk, waktuKeluar, hours, BigDecimal.ZERO, "Gratis (Grace Period ≤ 10 menit). Silakan keluar.", idSlotDibebaskan);
        }

        // Jika saldo dompet digital mencukupi untuk membayar tagihan, maka:
        if (saldoEwallet != null && saldoEwallet.compareTo(totalBiaya) >= 0) 
        {
            transaksi.setWaktuKeluar(waktuKeluar); // Catat timestamp waktu keluar
            transaksi.setDurasiTotalMenit((int) minutes); // Catat durasi menit
            transaksi.setNominalTagihan(totalBiaya); // Catat nominal tagihan
            transaksi.setStatusPembayaran(StatusPembayaran.LUNAS); // Status LUNAS
            transaksi.setMetodePembayaran(kanalBayar); // Kanal pembayaran dinamis (QRIS / E-Toll / Cash)
            
            // Mengosongkan slot parkir terkait
            transaksiPembayaranService.bebaskanSlotParkir(transaksi);
            // Menyimpan entitas transaksi ke database
            transaksiParkirRepository.save(transaksi);

            // Membuat rekaman entitas pembayaran finansial baru sesuai kanal pembayaran terpilih
            Pembayaran pembayaran = new Pembayaran(transaksi, totalBiaya, kanalBayar);
            pembayaran.setStatusPembayaran(StatusPembayaran.LUNAS); // Status pembayaran lunas
            pembayaran.setWaktuPembayaran(waktuKeluar); // Waktu pembayaran sukses
            pembayaranRepository.save(pembayaran); // Simpan record pembayaran ke database

            // Catat log deteksi plat berhasil pada kamera gerbang keluar
            catatLogDeteksiPlat("KELUAR", transaksi.getKendaraan().getJenisKendaraan(), "BERHASIL", 1.0, transaksi.getKendaraan());

            // Kembalikan DTO SUKSES keluar gerbang beserta slot yang dibebaskan
            return new HasilDeteksiKeluarDto("SUKSES", platNomor, waktuMasuk, waktuKeluar, hours, totalBiaya, "Pembayaran berhasil. Silakan keluar.", idSlotDibebaskan);
        } 
        else // Jika saldo e-wallet kurang dari total biaya tagihan, maka:
        {
            // Catat log deteksi gerbang keluar berstatus GAGAL (saldo kurang) agar disorot pada Dashboard
            catatLogDeteksiPlat("KELUAR", transaksi.getKendaraan().getJenisKendaraan(), "GAGAL", 1.0, transaksi.getKendaraan());
            // Kembalikan DTO peringatan status SALDO_KURANG
            return new HasilDeteksiKeluarDto("SALDO_KURANG", platNomor, waktuMasuk, waktuKeluar, hours, totalBiaya, "Saldo E-Wallet tidak mencukupi.", idSlotDibebaskan);
        }
    }

    // =====================================================================
    // Method Orkestrasi Microservice ALPR: Pemicu On-Demand Kamera Laptop
    // =====================================================================

    // Method scanPlatAlprSaja untuk memindai plat nomor dari kamera ALPR tanpa langsung memotong saldo atau membuat transaksi
    public Map<String, Object> scanPlatAlprSaja(String gerbang, JenisKendaraan jenisKendaraan, String laptopUrlOverride)
    {
        // Tentukan ID kamera yang sesuai berdasarkan posisi gerbang dan jenis kendaraan
        String targetIdKamera = "PG-" + (gerbang != null && gerbang.equalsIgnoreCase("KELUAR") ? "OUT" : "IN")
                + "-" + (jenisKendaraan == JenisKendaraan.MOTOR ? "MOT" : "MOB");

        // Evaluasi status operasional kamera di database sebelum memicu pemindaian fisik
        Optional<KameraAnpr> kameraOpt = kameraAnprRepository.findById(targetIdKamera);
        if (kameraOpt.isPresent() && !"ON".equalsIgnoreCase(kameraOpt.get().getStatusKamera()))
        {
            return Map.of(
                "status", "KAMERA_OFFLINE",
                "gerbang", gerbang != null ? gerbang.toUpperCase() : "MASUK",
                "idKamera", targetIdKamera,
                "pesan", "Kamera ANPR (" + targetIdKamera + ") pada gerbang " + gerbang + " sedang NON-AKTIF / OFFLINE di Dashboard. Aktifkan kamera untuk memproses pemindaian plat."
            );
        }

        // Menentukan base URL target: gunakan parameter override jika diisi, atau konfigurasi aplikasi
        String baseUrl = (laptopUrlOverride != null && !laptopUrlOverride.isBlank()) ? laptopUrlOverride.trim() : alprMicroserviceUrl;
        if (baseUrl == null || baseUrl.isBlank())
        {
            baseUrl = "http://127.0.0.1:5001";
        }
        if (!baseUrl.startsWith("http://") && !baseUrl.startsWith("https://"))
        {
            baseUrl = "http://" + baseUrl;
        }
        if (baseUrl.endsWith("/"))
        {
            baseUrl = baseUrl.substring(0, baseUrl.length() - 1);
        }
        String endpoint = baseUrl + "/api/alpr/scan";

        // Membentuk payload JSON untuk dikirim ke Edge ALPR Microservice di laptop dengan timeout dinamis sesuai konfigurasi
        int timeoutDetikAlpr = Math.max(15, (alprTimeoutMs - 5000) / 1000);
        String jsonPayload = String.format("{\"gerbang\":\"%s\",\"jenis\":\"%s\",\"timeout\":%d}",
                gerbang != null ? gerbang.toUpperCase() : "MASUK",
                jenisKendaraan != null ? jenisKendaraan.name() : "MOBIL",
                timeoutDetikAlpr);

        try
        {
            // Instansiasi HttpClient Java standar dengan batas waktu koneksi
            java.net.http.HttpClient client = java.net.http.HttpClient.newBuilder()
                    .connectTimeout(Duration.ofMillis(alprTimeoutMs))
                    .build();

            // Membangun request HTTP POST ke endpoint kamera laptop
            java.net.http.HttpRequest request = java.net.http.HttpRequest.newBuilder()
                    .uri(java.net.URI.create(endpoint))
                    .timeout(Duration.ofMillis(alprTimeoutMs))
                    .header("Content-Type", "application/json")
                    .POST(java.net.http.HttpRequest.BodyPublishers.ofString(jsonPayload))
                    .build();

            // Mengirimkan permintaan secara sinkron dan menerima balasan teks JSON
            java.net.http.HttpResponse<String> response = client.send(request, java.net.http.HttpResponse.BodyHandlers.ofString());

            // Jika microservice mengembalikan HTTP 200 OK:
            if (response.statusCode() == 200)
            {
                // Sinkronkan status kamera di database menjadi ON jika sebelumnya mati
                kameraOpt.ifPresent(k -> {
                    if (!"ON".equalsIgnoreCase(k.getStatusKamera())) {
                        k.setStatusKamera("ON");
                        kameraAnprRepository.save(k);
                    }
                });

                // Parsing body respon JSON menggunakan Jackson ObjectMapper
                ObjectMapper mapper = new ObjectMapper();
                @SuppressWarnings("unchecked")
                Map<String, Object> alprRes = mapper.readValue(response.body(), Map.class);
                String statusAlpr = (String) alprRes.get("status");

                // Jika plat nomor sukses terdeteksi, normalkan format plat & kembalikan hasil scan mentah
                if ("SUKSES".equalsIgnoreCase(statusAlpr))
                {
                    String rawPlat = (String) alprRes.getOrDefault("formatted", alprRes.get("platNomor"));
                    if (rawPlat == null) rawPlat = (String) alprRes.get("platNomor");
                    String platNomor = formatPlatNomorBaku(rawPlat);
                    double conf = (alprRes.get("confidence") != null) ? ((Number) alprRes.get("confidence")).doubleValue() : 1.0;

                    Map<String, Object> sukses = new LinkedHashMap<>();
                    sukses.put("status", "SUKSES");
                    sukses.put("gerbang", gerbang != null ? gerbang.toUpperCase() : "MASUK");
                    sukses.put("platNomor", platNomor);
                    sukses.put("confidence", conf);
                    sukses.put("alpr", alprRes);
                    return sukses;
                }
                else
                {
                    return Map.of("status", statusAlpr, "gerbang", gerbang != null ? gerbang : "MASUK", "pesan", alprRes.getOrDefault("pesan", "Kamera ALPR tidak berhasil mendeteksi plat."), "alpr", alprRes);
                }
            }
            else if (response.statusCode() == 408)
            {
                return Map.of("status", "TIMEOUT", "gerbang", gerbang != null ? gerbang : "MASUK", "pesan", "Waktu pemindaian kamera habis (" + timeoutDetikAlpr + " detik). Plat nomor tidak terdeteksi oleh webcam laptop.");
            }
            else
            {
                return Map.of("status", "ERROR", "gerbang", gerbang != null ? gerbang : "MASUK", "pesan", "Microservice ALPR mengembalikan kode respon HTTP " + response.statusCode());
            }
        }
        catch (java.net.ConnectException ce)
        {
            // Sinkronkan status kamera di database menjadi OFF karena microservice fisik belum menyala atau terputus
            kameraOpt.ifPresent(k -> {
                if (!"OFF".equalsIgnoreCase(k.getStatusKamera())) {
                    k.setStatusKamera("OFF");
                    kameraAnprRepository.save(k);
                }
            });

            return Map.of(
                "status", "MICROSERVICE_UNREACHABLE",
                "gerbang", gerbang != null ? gerbang : "MASUK",
                "pesan", "Tidak dapat terhubung ke Edge ALPR Microservice di " + baseUrl + ". Pastikan laptop dan PC berada di Wi-Fi yang sama dan skrip 'alpr_microservice.py' di laptop telah menyala."
            );
        }
        catch (Exception ex)
        {
            return Map.of(
                "status", "ERROR",
                "gerbang", gerbang != null ? gerbang : "MASUK",
                "pesan", "Terjadi kesalahan saat memicu kamera ALPR: " + ex.getMessage()
            );
        }
    }

    // Method triggerAlprScan untuk mengorkestrasi pemindaian kamera Edge ALPR di laptop beserta pemrosesan transaksi gerbang
    public Map<String, Object> triggerAlprScan(String gerbang, JenisKendaraan jenisKendaraan, BigDecimal saldoEwallet, Integer durasiMenit, String laptopUrlOverride)
    {
        // Panggil helper pemindaian ALPR terlebih dahulu tanpa duplikasi kode HTTP client
        Map<String, Object> scanRes = scanPlatAlprSaja(gerbang, jenisKendaraan, laptopUrlOverride);
        String statusScan = String.valueOf(scanRes.getOrDefault("status", "ERROR"));

        // Jika pemindaian tidak menghasilkan status SUKSES, langsung kembalikan respons status gagal/offline/timeout
        if (!"SUKSES".equalsIgnoreCase(statusScan))
        {
            return scanRes;
        }

        String platNomor = String.valueOf(scanRes.get("platNomor"));
        double conf = (scanRes.get("confidence") instanceof Number num) ? num.doubleValue() : 1.0;
        Object alprRes = scanRes.get("alpr");

        // Jika pemindaian dilakukan di gerbang KELUAR:
        if ("KELUAR".equalsIgnoreCase(gerbang))
        {
            HasilDeteksiKeluarDto hasilKeluar = prosesKendaraanKeluar(
                platNomor,
                saldoEwallet != null ? saldoEwallet : BigDecimal.valueOf(50000),
                durasiMenit,
                jenisKendaraan
            );
            return Map.of("status", hasilKeluar.getStatus(), "gerbang", "KELUAR", "data", hasilKeluar, "alpr", alprRes);
        }
        else // Jika pemindaian di gerbang MASUK:
        {
            HasilDeteksiMasukDto hasilMasuk = prosesKendaraanMasuk(platNomor, jenisKendaraan, conf);
            return Map.of(
                "status", hasilMasuk.getStatus(),
                "gerbang", "MASUK",
                "pesan", hasilMasuk.getPesanKeterangan() != null ? hasilMasuk.getPesanKeterangan() : "",
                "data", hasilMasuk,
                "alpr", alprRes
            );
        }
    }

    // =====================================================================
    // Method Helper: Pencatatan Log Deteksi Plat & Cek Status Live ALPR
    // =====================================================================

    // Method helper catatLogDeteksiPlat untuk menyimpan rekam jejak pembacaan plat ke tabel log_deteksi_plat
    private void catatLogDeteksiPlat(String arah, JenisKendaraan jenisKendaraan, String hasilDeteksi, double confidenceScore, DataKendaraan kendaraan)
    {
        try
        {
            // Menentukan ID kamera ANPR berdasarkan arah gerbang (IN/OUT) dan tipe kendaraan (MOB/MOT)
            String arahKode = "KELUAR".equalsIgnoreCase(arah) ? "OUT" : "IN";
            String jenisKode = (jenisKendaraan == JenisKendaraan.MOTOR) ? "MOT" : "MOB";
            String targetIdKamera = "PG-" + arahKode + "-" + jenisKode;

            // Mencari entitas master kamera di basis data
            Optional<KameraAnpr> kameraOpt = kameraAnprRepository.findById(targetIdKamera);
            // Jika entitas kamera ditemukan, simpan rekaman LogDeteksiPlat baru
            if (kameraOpt.isPresent())
            {
                // Batasi rentang nilai confidence pada 0.0 s.d. 1.0 agar aman terhadap presisi kolom desimal
                double clampedConf = Math.max(0.0, Math.min(1.0, confidenceScore));
                LogDeteksiPlat logBaru = new LogDeteksiPlat(
                    kameraOpt.get(), // Objek kamera asal
                    "KELUAR".equalsIgnoreCase(arah) ? "KELUAR" : "MASUK", // Arah pergerakan kendaraan
                    hasilDeteksi, // Status BERHASIL atau GAGAL
                    BigDecimal.valueOf(clampedConf), // Skor keyakinan OCR
                    kendaraan // Referensi data kendaraan (opsional jika gagal)
                );
                logDeteksiPlatRepository.save(logBaru); // Simpan entitas log ke PostgreSQL
            }
        }
        catch (Exception ex)
        {
            // Catat peringatan di konsol tanpa menggagalkan transaksi utama gerbang
            System.err.println("[LOG DETEKSI] Gagal menyimpan log deteksi plat: " + ex.getMessage());
        }
    }

    // Method resolveAlprBaseUrl untuk menormalisasi alamat dasar Edge ALPR Microservice (dari override atau application.properties)
    public String resolveAlprBaseUrl(String laptopUrlOverride)
    {
        String baseUrl = (laptopUrlOverride != null && !laptopUrlOverride.isBlank()) ? laptopUrlOverride.trim() : alprMicroserviceUrl;
        if (!baseUrl.startsWith("http://") && !baseUrl.startsWith("https://"))
        {
            baseUrl = "http://" + baseUrl;
        }
        if (baseUrl.endsWith("/"))
        {
            baseUrl = baseUrl.substring(0, baseUrl.length() - 1);
        }
        return baseUrl;
    }

    // Method ambilFrameAlprJpeg untuk mengambil 1 frame JPEG terbaru dari Edge ALPR memakai HttpClient keep-alive
    public byte[] ambilFrameAlprJpeg(String laptopUrlOverride)
    {
        String frameUrl = resolveAlprBaseUrl(laptopUrlOverride) + "/api/alpr/frame";
        try
        {
            java.net.http.HttpRequest request = java.net.http.HttpRequest.newBuilder()
                .uri(java.net.URI.create(frameUrl))
                .timeout(Duration.ofMillis(2500))
                .GET()
                .build();

            java.net.http.HttpResponse<byte[]> response = alprStatusHttpClient.send(
                request,
                java.net.http.HttpResponse.BodyHandlers.ofByteArray()
            );

            if (response.statusCode() == 200 && response.body() != null && response.body().length > 0)
            {
                return response.body();
            }
        }
        catch (Exception ignored)
        {
            // Abaikan error sementara agar pemanggil dapat mencoba ulang frame berikutnya
        }
        return null;
    }

    // Method cekStatusMicroserviceAlpr untuk memeriksa status hidup dan URL siaran langsung Edge ALPR Microservice
    public Map<String, Object> cekStatusMicroserviceAlpr(String laptopUrlOverride)
    {
        // Menentukan alamat base URL target yang sudah dinormalisasi
        String baseUrl = resolveAlprBaseUrl(laptopUrlOverride);

        // Kembalikan hasil cache singkat apabila status untuk URL yang sama baru saja dicek (< 2 detik lalu)
        Long lastCachedAt = alprStatusCacheTime.get(baseUrl);
        Map<String, Object> cachedPayload = alprStatusCache.get(baseUrl);
        if (lastCachedAt != null && cachedPayload != null && (System.currentTimeMillis() - lastCachedAt) < ALPR_STATUS_CACHE_TTL_MS)
        {
            return cachedPayload;
        }

        // Menyiapkan map respons JSON terurut untuk informasi koneksi dan alamat stream kamera
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("alprBaseUrl", baseUrl); // Alamat dasar microservice ALPR
        result.put("streamUrl", baseUrl + "/api/alpr/video_feed"); // Alamat endpoint MJPEG langsung (untuk Kiosk HTTP)
        result.put("proxyStreamUrl", "/api/gate/alpr-video-feed"); // Alamat proxy same-origin bebas Mixed Content (untuk Dashboard HTTPS)
        result.put("snapshotUrl", baseUrl + "/api/alpr/frame"); // Alamat endpoint snapshot JPEG terbaru

        try
        {
            // Membangun request HTTP GET ke endpoint status Edge ALPR Microservice dengan batas timeout 3 detik (tahan jitter Wi-Fi)
            java.net.http.HttpRequest request = java.net.http.HttpRequest.newBuilder()
                .uri(java.net.URI.create(baseUrl + "/api/alpr/status"))
                .timeout(Duration.ofMillis(3000))
                .GET()
                .build();

            // Mengirimkan permintaan status menggunakan HttpClient keep-alive bersama
            java.net.http.HttpResponse<String> response = alprStatusHttpClient.send(request, java.net.http.HttpResponse.BodyHandlers.ofString());

            // Jika microservice merespons HTTP 200 OK, ekstrak seluruh informasi status kamera
            if (response.statusCode() == 200)
            {
                @SuppressWarnings("unchecked")
                Map<String, Object> alprData = alprStatusMapper.readValue(response.body(), Map.class);

                result.put("online", true); // Menandai layanan microservice ALPR sedang aktif/menyala
                result.put("cameraOpen", Boolean.TRUE.equals(alprData.get("cameraOpen"))); // Status keterbukaan webcam fisik
                result.put("state", alprData.getOrDefault("state", "STANDBY")); // State aktif (STANDBY/SCANNING/SUCCESS/TIMEOUT)
                result.put("activeCameraId", alprData.getOrDefault("activeCameraId", "PG-IN-MOB")); // ID kamera yang sedang aktif
                result.put("activeGate", alprData.getOrDefault("activeGate", "MASUK")); // Arah gerbang aktif
                result.put("activeVehicleType", alprData.getOrDefault("activeVehicleType", "MOBIL")); // Tipe kendaraan aktif
                result.put("device", alprData.getOrDefault("device", "CPU")); // Perangkat komputasi AI (CPU/CUDA)
                result.put("simulationMode", Boolean.TRUE.equals(alprData.get("simulationMode"))); // Mode simulasi AI
                result.put("lastDetection", alprData.get("lastDetection")); // Data plat terakhir dari kamera
                result.put("timestamp", alprData.get("timestamp")); // Stempel waktu status microservice

                alprStatusCache.put(baseUrl, result);
                alprStatusCacheTime.put(baseUrl, System.currentTimeMillis());
                return result;
            }
        }
        catch (Exception ignored)
        {
            // Microservice tidak menyala atau sedang mengalami gangguan jaringan sementara
        }

        // Mengisi payload cadangan saat layanan kamera Edge ALPR sedang mati/offline
        result.put("online", false);
        result.put("cameraOpen", false);
        result.put("state", "OFFLINE");
        result.put("activeCameraId", null);
        result.put("pesan", "Edge ALPR Microservice tidak terjangkau di " + baseUrl);
        alprStatusCache.put(baseUrl, result);
        alprStatusCacheTime.put(baseUrl, System.currentTimeMillis());
        return result;
    }

    // =====================================================================
    // Method Verifikasi Keberadaan Plat Aktif di Database (Pra-Checkout Exit)
    // =====================================================================

    // Method cekPlatAktifDiDatabase untuk memverifikasi apakah plat terdeteksi terdaftar & aktif parkir di database
    public Map<String, Object> cekPlatAktifDiDatabase(String platNomor, JenisKendaraan jenisKendaraan)
    {
        Map<String, Object> result = new LinkedHashMap<>();
        if (platNomor == null || platNomor.isBlank())
        {
            result.put("ditemukan", false);
            result.put("status", "KENDARAAN_TIDAK_DITEMUKAN");
            result.put("pesan", "Plat nomor kosong atau tidak valid.");
            return result;
        }

        String platBaku = formatPlatNomorBaku(platNomor);
        String platTanpaSpasi = platBaku.replace(" ", "");

        TransaksiParkir transaksi = transaksiParkirRepository
            .findFirstByKendaraan_PlatNomorAndStatusPembayaranOrderByWaktuMasukDesc(platBaku, StatusPembayaran.BELUM_LUNAS)
            .or(() -> transaksiParkirRepository.findFirstByKendaraan_PlatNomorAndStatusPembayaranOrderByWaktuMasukDesc(
                platTanpaSpasi, StatusPembayaran.BELUM_LUNAS))
            .orElse(null);

        if (transaksi == null)
        {
            result.put("ditemukan", false);
            result.put("status", "KENDARAAN_TIDAK_DITEMUKAN");
            result.put("platNomor", platBaku);
            result.put("pesan", "Kendaraan dengan plat " + platBaku + " tidak ditemukan di database parkir aktif.");
            return result;
        }

        String platResmi = transaksi.getKendaraan().getPlatNomor();
        JenisKendaraan jenisTercatat = transaksi.getKendaraan().getJenisKendaraan();
        if (jenisKendaraan != null && jenisTercatat != jenisKendaraan)
        {
            result.put("ditemukan", false);
            result.put("status", "JENIS_KENDARAAN_MISMATCH");
            result.put("platNomor", platResmi);
            result.put("jenisKendaraan", jenisTercatat.name());
            result.put("pesan", "Ketidaksesuaian gerbang: Kendaraan " + platResmi + " bertipe " + jenisTercatat + " bukan gerbang keluar " + jenisKendaraan + ".");
            return result;
        }

        SlotParkir slot = transaksi.getSlotDipilih();
        result.put("ditemukan", true);
        result.put("status", "DITEMUKAN");
        result.put("platNomor", platResmi);
        result.put("jenisKendaraan", jenisTercatat.name());
        result.put("idSlot", slot != null ? slot.getIdSlot() : "-");
        result.put("waktuMasuk", transaksi.getWaktuMasuk() != null ? transaksi.getWaktuMasuk().toString() : null);
        result.put("pesan", "Kendaraan ditemukan di database parkir aktif.");
        return result;
    }

    // =====================================================================
    // Method Mengambil Antrean Keluar Kendaraan (FIFO)
    // =====================================================================

    // Method ambilAntreanKendaraanKeluar tanpa filter
    public List<TransaksiParkir> ambilAntreanKendaraanKeluar() 
    {
        return ambilAntreanKendaraanKeluar(null);
    }

    // Method ambilAntreanKendaraanKeluar dengan filter tipe kendaraan
    public List<TransaksiParkir> ambilAntreanKendaraanKeluar(JenisKendaraan jenisKendaraan) 
    {
        // Jika tidak ada filter jenis kendaraan, ambil seluruh antrean aktif
        if (jenisKendaraan == null) 
        {
            return transaksiParkirRepository.findByStatusPembayaranOrderByWaktuMasukAsc(StatusPembayaran.BELUM_LUNAS);
        }
        // Ambil antrean aktif berdasarkan kategori kendaraan tertentu
        return transaksiParkirRepository.findByStatusPembayaranAndKendaraan_JenisKendaraanOrderByWaktuMasukAsc(
            StatusPembayaran.BELUM_LUNAS, jenisKendaraan);
    }
}
