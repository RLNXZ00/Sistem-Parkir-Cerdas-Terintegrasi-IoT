// =================================================================================================
// [MODUL ANTARMUKA: DASHBOARD MANAJER / ADMIN] — Rute: /dashboard-management
// Catatan Pengubahan Teks UI:
//   Sebagian besar tulisan tampilan pada halaman ini mengambil teks dari `src/i18n/translations.js`
//   dengan awalan kunci `'mgmt.*'`. Ubah teks utama di `translations.js` agar bahasa ID & EN ikut berubah.
// =================================================================================================
// Import hook useState, useEffect, dan useRef dari React untuk manajemen state, efek samping siklus hidup, dan referensi elemen DOM
import { useState, useEffect, useRef } from 'react';
// Import ikon SVG standar modern (Lucide) untuk tampilan analitik manajemen eksekutif
import {
  AlertCircle,
  AlertTriangle,
  Banknote,
  BarChart3,
  Bike,
  CarFront,
  Cctv,
  CheckCircle2,
  ChevronRight,
  Cpu,
  Filter,
  Info,
  Layers,
  LayoutGrid,
  Leaf,
  Map as MapIcon,
  Radio,
  Receipt,
  Router,
  Wifi,
  X,
} from 'lucide-react';
// Import komponen tata letak AppLayout dari '../components/AppLayout' sebagai wadah antarmuka utama halaman pengawasan manajemen
import AppLayout from '../components/AppLayout';
// Import komponen denah parkir 2D arsitektural presisi
import ParkingFloorPlan from '../components/ParkingFloorPlan';
// Import pustaka Chart dari 'chart.js/auto' untuk visualisasi grafik analitik interaktif berbasis canvas HTML5
import Chart from 'chart.js/auto';
// Import hook useLanguage dari '../context/LanguageContext' untuk dukungan multi-bahasa (internasionalisasi i18n)
import { useLanguage } from '../context/LanguageContext';
// Import helper penerjemahan log IoT dan status resolusi untuk sinkronisasi kartu dan modal dalam bahasa ID/EN
import {
  translateLogEventType,
  translateLogDetail,
  translateResolutionStatus,
} from '../i18n/i18nHelpers';
// Import helper preferensi tema per akun untuk mendeteksi mode terang/gelap grafik sesuai akun aktif
import { getCurrentUserTheme } from '../utils/userPreferences';

// Alamat dasar server backend Spring Boot (otomatis memakai proxy Vite '/api' saat berjalan di HTTPS)
const API_BASE =
  typeof window !== 'undefined' && window.location.protocol === 'https:'
    ? ''
    : 'http://localhost:8081';

// Deklarasi konstanta DEFAULT_MOBIL_SLOTS berisi daftar 16 kode slot parkir mobil pada Basement Lantai 1
const DEFAULT_MOBIL_SLOTS = [
  'B1-01', 'B1-02', 'B1-03', 'B1-04', 'B1-05', 'B1-06', 'B1-07', 'B1-08',
  'B1-09', 'B1-10', 'B1-11', 'B1-12', 'B1-13', 'B1-14', 'B1-15', 'B1-16'
];

// Deklarasi konstanta DEFAULT_MOTOR_SLOTS berisi daftar 16 kode slot parkir motor pada Basement Lantai 1
const DEFAULT_MOTOR_SLOTS = [
  'M1-01', 'M1-02', 'M1-03', 'M1-04', 'M1-05', 'M1-06', 'M1-07', 'M1-08',
  'M1-09', 'M1-10', 'M1-11', 'M1-12', 'M1-13', 'M1-14', 'M1-15', 'M1-16'
];

// Alias DEFAULT_SLOTS untuk kompatibilitas bawaan
const DEFAULT_SLOTS = DEFAULT_MOBIL_SLOTS;

// Deklarasi konstanta CURRENT_CALENDAR_YEAR untuk label kalender tahun berjalan
const CURRENT_CALENDAR_YEAR = new Date().getFullYear();

// Deklarasi fungsi komponen publik DashboardManagementPage sebagai modul pengawasan analitik eksekutif
export default function DashboardManagementPage() {
  // Destrukturisasi fungsi translasi t dan variabel kode bahasa aktif lang dari LanguageContext
  const { t, lang } = useLanguage();
  // Inisialisasi state data bertipe objek/null dengan nilai awal null untuk menampung data ringkasan analitik dari backend
  const [data, setData] = useState(null);
  // Inisialisasi state kameraList bertipe array kosong untuk menampung status real-time unit kamera ANPR
  const [kameraList, setKameraList] = useState([]);
  // Inisialisasi state isLoading bertipe boolean dengan nilai awal true untuk menandai proses pemuatan data awal
  const [isLoading, setIsLoading] = useState(true);
  // Inisialisasi state networkPing bertipe number/null untuk menyimpan nilai latensi respon jaringan ke server dalam milidetik (ms)
  const [networkPing, setNetworkPing] = useState(null);

  // Inisialisasi state isListModalOpen bertipe boolean bernilai awal false untuk mengontrol visibilitas modal tabel riwayat 10 anomali
  const [isListModalOpen, setIsListModalOpen] = useState(false);
  // Inisialisasi state anomaliList bertipe array dengan nilai awal [] untuk menyimpan daftar 10 log anomali terbaru
  const [anomaliList, setAnomaliList] = useState([]);
  // Inisialisasi state isLoadingAnomali bertipe boolean bernilai awal false untuk menandai status pemuatan log anomali
  const [isLoadingAnomali, setIsLoadingAnomali] = useState(false);

  // Inisialisasi state isNodeMapModalOpen bertipe boolean bernilai awal false untuk mengontrol visibilitas modal denah spasial Lantai 1
  const [isNodeMapModalOpen, setIsNodeMapModalOpen] = useState(false);
  // Inisialisasi state slotsList bertipe array dengan nilai awal [] untuk menampung daftar status 16 slot sensor lantai 1
  const [slotsList, setSlotsList] = useState([]);
  // Inisialisasi state nodeAnomaliMap bertipe objek dengan nilai awal {} untuk memetakan insiden anomali berdasarkan kode slot
  const [nodeAnomaliMap, setNodeAnomaliMap] = useState({});
  // Inisialisasi state selectedSlotNode bertipe string/null untuk menyimpan kode slot yang sedang aktif dipilih pada denah visual
  const [selectedSlotNode, setSelectedSlotNode] = useState(null);
  // Inisialisasi state isLoadingNodeMap bertipe boolean bernilai awal false untuk menandai status pemuatan data denah spasial
  const [isLoadingNodeMap, setIsLoadingNodeMap] = useState(false);

  // Inisialisasi state anomaliFilter bertipe string ('ALL' | 'MOBIL' | 'MOTOR') untuk filter daftar riwayat log anomali
  const [anomaliFilter, setAnomaliFilter] = useState('ALL');
  // Inisialisasi state nodeMapCategory bertipe string ('MOBIL' | 'MOTOR') untuk tab denah visual peta node sensor
  const [nodeMapCategory, setNodeMapCategory] = useState('MOBIL');
  // Inisialisasi state nodeMapFloor bertipe number dengan nilai awal 1 untuk lantai aktif pada modal denah node sensor
  const [nodeMapFloor, setNodeMapFloor] = useState(1);

  // Inisialisasi state revenuePeriod bertipe string ('BULANAN' | 'TAHUNAN' | 'SEMUA') untuk filter periode kartu pendapatan
  const [revenuePeriod, setRevenuePeriod] = useState('BULANAN');

  // Membaca preferensi target efisiensi dari pengaturan sistem lokal jika tersedia di peramban
  const [systemSettings] = useState(() => {
    // Mengecek apakah objek window dan localStorage tersedia
    if (typeof window !== 'undefined') {
      try {
        // Mengambil string konfigurasi dari localStorage dengan kunci spct_system_settings
        const saved = localStorage.getItem('spct_system_settings');
        // Jika data konfigurasi ditemukan, parsing JSON dan kembalikan objeknya
        if (saved) return JSON.parse(saved);
      } catch (e) {
        // Mencatat pesan kegagalan jika parsing preferensi gagal
        console.error('Gagal membaca preferensi sistem:', e);
      }
    }
    // Nilai default target reduksi persentase emisi karbon 65%
    return { targetReduksiPersen: 65, baselineWaktuMenit: 12 };
  });

  // Inisialisasi state isLight bertipe boolean untuk mendeteksi mode tema terang milik akun aktif saat ini
  const [isLight, setIsLight] = useState(() => {
    // Mengecek apakah objek document tersedia di peramban
    if (typeof document !== 'undefined') {
      // Mengembalikan true jika kelas CSS root mengandung 'light-theme' atau tema milik akun aktif bernilai 'light'
      return document.documentElement.classList.contains('light-theme') || getCurrentUserTheme() === 'light';
    }
    // Nilai default adalah false (tema gelap default)
    return false;
  });

  // Hook useEffect untuk mengamati perubahan kelas tema pada elemen root HTML secara dinamis
  useEffect(() => {
    // Memastikan objek document tersedia di peramban
    if (typeof document === 'undefined') return;
    // Inisialisasi pengamat mutasi DOM untuk mendeteksi penambahan atau penghapusan kelas 'light-theme'
    const observer = new MutationObserver(() => {
      // Memperbarui nilai state isLight saat atribut class pada elemen <html> berubah
      setIsLight(document.documentElement.classList.contains('light-theme'));
    });
    // Menjalankan observasi pada atribut elemen root HTML
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    // Membersihkan observer saat komponen di-unmount
    return () => observer.disconnect();
  }, []);

  // Inisialisasi ref chartRef untuk mereferensikan elemen HTML5 canvas grafik pendapatan
  const chartRef = useRef(null);
  // Inisialisasi ref chartInstanceRef untuk menyimpan instance aktif objek grafik Chart.js agar dapat dihancurkan saat update
  const chartInstanceRef = useRef(null);

  // Deklarasi fungsi fetchDashboardData untuk mengambil data analitik, status kamera ANPR real-time, dan mengukur latensi round-trip jaringan
  const fetchDashboardData = () => {
    // Catat stempel waktu presisi tinggi saat request dimulai menggunakan performance.now()
    const startTime = performance.now();
    // Melakukan panggilan HTTP GET secara paralel ke endpoint analitik dashboard dan status perangkat kamera ANPR tanpa cache browser
    Promise.all([
      fetch(`${API_BASE}/api/analitik/dashboard`, { cache: 'no-store' }),
      fetch(`${API_BASE}/api/hardware/kamera`, { cache: 'no-store' }).catch(() => null),
    ])
      // Tangani respon awal kedua endpoint dari server backend
      .then(async ([analitikRes, kameraRes]) => {
        // Hitung selisih waktu penyelesaian request dalam milidetik dan bulatkan nilainya
        const ping = Math.round(performance.now() - startTime);
        // Simpan nilai latensi ping jaringan ke state networkPing
        setNetworkPing(ping);
        // Jika endpoint perangkat keras kamera merespons normal, parsing JSON dan simpan ke state kameraList
        if (kameraRes && kameraRes.ok) {
          // Parsing array data kamera dari server backend
          const kameraData = await kameraRes.json();
          // Pastikan payload berbentuk array sebelum memperbarui state kameraList
          if (Array.isArray(kameraData)) {
            setKameraList(kameraData);
          }
        }
        // Lempar galat HTTP jika endpoint analitik dashboard gagal merespons
        if (!analitikRes.ok) {
          throw new Error(`HTTP ${analitikRes.status}`);
        }
        // Parsing badan respon HTTP analitik menjadi format JSON
        return analitikRes.json();
      })
      // Tangani data JSON yang telah berhasil di-parsing
      .then(res => {
        // Simpan payload data analitik ke dalam state data
        setData(res);
        // Nonaktifkan indikator loading utama karena data analitik telah siap
        setIsLoading(false);
      })
      // Tangani kegagalan koneksi atau error selama proses fetch berlangsung
      .catch(err => {
        // Cetak pesan kegagalan ke konsol peramban untuk keperluan debugging
        console.error("Gagal mengambil data analitik:", err);
        // Set nilai ping 999 ms sebagai penanda kondisi timeout jaringan atau server offline
        setNetworkPing(999);
        // Matikan indikator loading agar antarmuka fallback dapat dirender
        setIsLoading(false);
      });
  };

  // Hook useEffect untuk menjalankan pengambilan data analitik pertama kali dan menjadwalkan interval polling real-time
  useEffect(() => {
    // Memanggil fungsi fetchDashboardData saat komponen pertama kali dimuat ke DOM
    fetchDashboardData();
    // Mengatur interval polling pembaruan data analitik setiap 2 detik (2000 ms) agar sinkron secara real-time
    const interval = setInterval(fetchDashboardData, 2000);
    // Mengembalikan fungsi pembersih untuk menghentikan timer interval saat komponen di-unmount dari DOM
    return () => clearInterval(interval);
  }, []); // Array dependensi kosong menandakan efek samping hanya diinisialisasi sekali pada fase mounting

  // Deklarasi fungsi pembantu extractSlotId untuk mengekstrak kode identifikasi slot dari objek log telemetri
  const extractSlotId = (log) => {
    // Jika objek log memiliki relasi slotTerkait dan idSlot, kembalikan idSlot asli
    if (log.slotTerkait && log.slotTerkait.idSlot) return log.slotTerkait.idSlot;
    // Jika terdapat teks pada field catatanDetail, lakukan pencarian pola kode slot menggunakan ekspresi reguler (regex)
    if (log.catatanDetail) {
      // Cari kemunculan pola Slot B1-xx atau M1-xx pada teks catatan detail
      const match = log.catatanDetail.match(/Slot\s+([BM]1-\d{2})/i);
      // Jika pola ditemukan, kembalikan kode slot dalam format huruf kapital
      if (match) return match[1].toUpperCase();
    }
    // Jika unitId mencerminkan kode sensor slot seperti SNS-B1-xx atau SNS-M1-xx
    if (log.unitId && log.unitId.startsWith('SNS-')) {
      return log.unitId.replace('SNS-', '');
    }
    // Kembalikan null jika kode slot tidak dapat diekstraksi dari objek log
    return null;
  };

  // Deklarasi fungsi getLogVehicleType untuk mengklasifikasikan rekaman log berdasarkan kategori kendaraan
  const getLogVehicleType = (log) => {
    // Ekstrak kode slot terkait atau id unit hardware
    const rawSlot = (log.slotTerkait?.idSlot || extractSlotId(log) || '').toUpperCase();
    // Ekstrak teks deskripsi insiden dalam huruf kecil
    const detail = (log.catatanDetail || '').toLowerCase();
    // Ekstrak pengenal perangkat keras
    const unit = (log.unitId || '').toUpperCase();
    // Jika mengandung awalan M atau kata kunci motor, kategorikan sebagai MOTOR
    if (rawSlot.startsWith('M') || detail.includes('motor') || unit.includes('MOT') || unit.startsWith('SNS-M')) {
      return 'MOTOR';
    }
    // Jika mengandung awalan B atau kata kunci mobil, kategorikan sebagai MOBIL
    if (rawSlot.startsWith('B') || detail.includes('mobil') || unit.includes('MOB') || unit.startsWith('SNS-B')) {
      return 'MOBIL';
    }
    // Kategori default hardware umum
    return 'GENERAL';
  };

  // Deklarasi fungsi openAnomaliListModal untuk memicu pemuatan data dan membuka modal daftar 10 riwayat anomali
  const openAnomaliListModal = () => {
    // Buka tampilan dialog modal riwayat anomali
    setIsListModalOpen(true);
    // Aktifkan indikator pemuatan log anomali
    setIsLoadingAnomali(true);
    // Melakukan panggilan HTTP GET ke endpoint riwayat log operasional IoT
    fetch(`${API_BASE}/api/monitoring/log-iot`)
      // Konversi respon HTTP menjadi objek array JSON
      .then(res => res.json())
      // Tangani array log yang berhasil diterima dari server
      .then(logs => {
        // Ambil 10 data log paling awal/terbaru menggunakan metode slice(0, 10) dan simpan ke state
        setAnomaliList(logs.slice(0, 10));
        // Matikan indikator pemuatan log anomali
        setIsLoadingAnomali(false);
      })
      // Tangani potensi kesalahan request jaringan
      .catch(err => {
        // Cetak pesan error ke konsol peramban
        console.error("Gagal mengambil log anomali:", err);
        // Matikan indikator pemuatan log anomali
        setIsLoadingAnomali(false);
      });
  };

  // Deklarasi fungsi asinkron openNodeMapModal untuk memuat denah visual dan pemetaan insiden spasial lantai 1
  const openNodeMapModal = async () => {
    // Buka tampilan modal peta denah spasial node
    setIsNodeMapModalOpen(true);
    // Aktifkan indikator pemuatan data peta denah
    setIsLoadingNodeMap(true);
    // Reset slot yang sedang terpilih menjadi null
    setSelectedSlotNode(null);

    // Blok try-catch-finally untuk menangani pemuatan data paralel secara aman
    try {
      // Melakukan request paralel secara simultan ke endpoint slots, log IoT, dan sensor status
      const [slotsRes, logsRes, sensorRes] = await Promise.all([
        fetch(`${API_BASE}/api/monitoring/slots`),
        fetch(`${API_BASE}/api/monitoring/log-iot`),
        fetch(`${API_BASE}/api/hardware/sensor`)
      ]);

      // Parsing respon daftar slot jika HTTP status OK, fallback ke array kosong jika gagal
      const slots = slotsRes.ok ? await slotsRes.json() : [];
      // Parsing respon daftar log jika HTTP status OK, fallback ke array kosong jika gagal
      const logs = logsRes.ok ? await logsRes.json() : [];
      // Parsing respon daftar sensor hardware
      const sensors = sensorRes.ok ? await sensorRes.json() : [];

      // Perbarui state slotsList dengan data server jika ada, atau fallback ke 16 slot standar
      setSlotsList(slots.length > 0 ? slots : DEFAULT_SLOTS.map(id => ({ idSlot: id })));

      // Ambil 10 rekaman log operasional IoT paling mutakhir
      const latest10 = logs.slice(0, 10);
      // Inisialisasi objek pengelompokan anomali berdasarkan ID slot
      const anomaliGroup = {};
      // Inisialisasi variabel penampung kode slot anomali pertama yang ditemukan untuk auto-fokus
      let firstErrorSlot = null;

      // Iterasi data sensor untuk menandai slot dengan sensor fisik OFFLINE sebagai anomali
      sensors.forEach(s => {
        if (s.statusSensor === 'OFF' && s.slotDipantau && s.slotDipantau.idSlot) {
          const sId = s.slotDipantau.idSlot;
          if (!anomaliGroup[sId]) {
            anomaliGroup[sId] = [];
            if (!firstErrorSlot) firstErrorSlot = sId;
          }
          anomaliGroup[sId].push({
            idLog: 'HW-OFF',
            waktuKejadian: new Date().toISOString(),
            jenisKejadian: 'SENSOR_OFFLINE_TIMEOUT',
            tingkatKeparahan: 'CRITICAL',
            statusResolusi: 'BELUM_DITANGANI',
            jenisAnomali: 'SENSOR_OFFLINE',
            catatanDetail: `Sensor ${s.idSensor} offline. Slot ini dilewati dari alokasi parkir.`
          });
        }
      });

      // Iterasi setiap objek log untuk mengidentifikasi keberadaan insiden anomali
      latest10.forEach(log => {
        // Ekstrak kode slot dari rekaman log
        const slotId = extractSlotId(log);
        // Evaluasi apakah log tersebut berkategori anomali atau berstatus keparahan CRITICAL
        const isAnomaly = log.tingkatKeparahan === 'CRITICAL' || log.jenisKejadian?.includes('ANOMALI');

        // Jika kode slot valid dan rekaman merupakan anomali, masukkan ke dalam kelompok anomali slot
        if (slotId && isAnomaly) {
          // Jika entri slot belum ada pada objek grup, buat array penampung baru
          if (!anomaliGroup[slotId]) {
            anomaliGroup[slotId] = [];
            // Simpan slot anomali pertama yang ditemukan sebagai default pilihan
            if (!firstErrorSlot) firstErrorSlot = slotId;
          }
          // Tambahkan rekaman log ke daftar insiden slot tersebut
          anomaliGroup[slotId].push(log);
        }
      });

      // Simpan pemetaan anomali slot ke dalam state nodeAnomaliMap
      setNodeAnomaliMap(anomaliGroup);
      // Jika ditemukan slot dengan anomali, jadikan slot tersebut terpilih secara otomatis beserta kategori & lantainya
      if (firstErrorSlot) {
        setSelectedSlotNode(firstErrorSlot);
        // Sesuaikan kategori denah dengan slot anomali pertama jika diawali M
        if (firstErrorSlot.startsWith('M')) {
          setNodeMapCategory('MOTOR');
        } else {
          setNodeMapCategory('MOBIL');
        }
        // Sesuaikan lantai aktif berdasarkan data slot atau kode nomor lantai pada ID slot
        const matchedSlotObj = slots.find(s => s.idSlot === firstErrorSlot);
        const floorMatch = firstErrorSlot.match(/^[A-Za-z]+(\d+)-/);
        const targetFloor = matchedSlotObj?.lantai || (floorMatch ? Number(floorMatch[1]) : 1);
        setNodeMapFloor(targetFloor);
      } else {
        // Jika tidak ada anomali, pilih slot standar pertama sesuai tab dan lantai aktif
        const prefix = nodeMapCategory === 'MOTOR' ? `M${nodeMapFloor}-01` : `B${nodeMapFloor}-01`;
        setSelectedSlotNode(prefix);
      }
    } catch (e) {
      // Cetak pesan kesalahan ke konsol jika pemuatan data denah spasial gagal
      console.error("Gagal memuat denah node log:", e);
    } finally {
      // Matikan indikator pemuatan denah spasial baik proses berhasil maupun gagal
      setIsLoadingNodeMap(false);
    }
  };

  // Hook useEffect untuk memastikan penghancuran instance grafik Chart.js saat komponen dilepas dari DOM (unmount)
  useEffect(() => {
    return () => {
      // Periksa apakah instance chart masih aktif sebelum memanggil destroy saat komponen ditutup
      if (chartInstanceRef.current) {
        chartInstanceRef.current.destroy();
        chartInstanceRef.current = null;
      }
    };
  }, []); // Array dependensi kosong agar pembersihan hanya terjadi saat unmount

  // Hook useEffect untuk merender atau memperbarui visualisasi grafik garis Chart.js saat data analitik, tema, atau periode filter berubah
  useEffect(() => {
    // Batalkan eksekusi jika data analitik belum siap atau elemen canvas grafik belum terpasang di DOM
    if (!data || !chartRef.current) return;

    // Inisialisasi daftar nama 12 bulan kalender sesuai bahasa aktif (Jan s.d. Des / Dec)
    const DEFAULT_BULAN_NAMES = lang === 'en'
      ? ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
      : ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

    // Menentukan array titik data aktif berdasarkan filter periode
    let activeChartData = [];
    // Label dataset untuk tooltip Chart.js
    let activeDatasetLabel = lang === 'en' ? 'Daily Revenue (Rp)' : 'Pendapatan Harian (Rp)';

    // Pemilihan dataset berdasarkan pilihan filter periode pendapatan
    if (revenuePeriod === 'TAHUNAN') {
      // Periode Tahunan: Mengambil data rekapitulasi 12 bulan (Jan - Des) dari backend
      const rawData = data.grafikPendapatanBulanan;
      if (Array.isArray(rawData) && rawData.length > 0) {
        activeChartData = rawData;
      } else {
        // Fallback: Bentuk 12 titik data bulan secara lengkap agar grafik pertumbuhan tetap tampil persis seperti bulanan
        activeChartData = DEFAULT_BULAN_NAMES.map((bln, idx) => ({
          hari: idx + 1,
          labelTanggal: bln,
          nominal: 0
        }));
      }
      activeDatasetLabel = lang === 'en' ? 'Monthly Revenue (Rp)' : 'Pendapatan Bulanan (Rp)';
    } else if (revenuePeriod === 'SEMUA') {
      // Periode Semua: Mengambil rincian data pendapatan per bulan sepanjang masa dari backend
      const rawData = data.grafikPendapatanSemua;
      if (Array.isArray(rawData) && rawData.length > 0) {
        activeChartData = rawData;
      } else {
        // Fallback: Bentuk 6 titik periode bulan terakhir secara dinamis agar tetap informatif saat data kosong
        const now = new Date();
        activeChartData = Array.from({ length: 6 }, (_, idx) => {
          const d = new Date(now.getFullYear(), now.getMonth() - (5 - idx), 1);
          const lbl = d.toLocaleDateString(lang === 'en' ? 'en-US' : 'id-ID', { month: 'short', year: '2-digit' });
          return { hari: idx + 1, labelTanggal: lbl, nominal: 0 };
        });
      }
      activeDatasetLabel = lang === 'en' ? 'Revenue per Month (Rp)' : 'Pendapatan Per Bulan (Rp)';
    } else {
      // Periode Bulanan (default): Mengambil rincian pendapatan per hari tanggal 1 s.d. hari ini dari backend
      const rawData = data.grafikPendapatanHarian;
      if (Array.isArray(rawData) && rawData.length > 0) {
        activeChartData = rawData;
      } else {
        // Fallback harian bulan berjalan (minimal 10 hari)
        const todayDate = new Date().getDate();
        activeChartData = Array.from({ length: Math.max(todayDate, 10) }, (_, i) => ({
          hari: i + 1,
          labelTanggal: lang === 'en' ? `Day ${i + 1}` : `Tgl ${i + 1}`,
          nominal: 0
        }));
      }
      activeDatasetLabel = lang === 'en' ? 'Daily Revenue (Rp)' : 'Pendapatan Harian (Rp)';
    }

    // Petakan label sumbu X berdasarkan properti labelTanggal atau nomor hari
    const labels = activeChartData.map(item => {
      // Jika periode bulanan, tampilkan format 'Tgl X' atau 'Day X' sesuai bahasa aktif
      if (revenuePeriod === 'BULANAN') {
        const rawLabel = item.labelTanggal && item.labelTanggal.startsWith('Tgl') ? item.labelTanggal : `Tgl ${item.hari}`;
        return lang === 'en' ? rawLabel.replace(/^Tgl\s*/i, 'Day ') : rawLabel;
      }
      // Jika periode tahunan atau semua, terjemahkan singkatan bulan Indonesia ke Inggris bila aktif
      if (lang === 'en' && item.labelTanggal) {
        return item.labelTanggal
          .replace(/\bMei\b/g, 'May')
          .replace(/\bAgu\b/g, 'Aug')
          .replace(/\bOkt\b/g, 'Oct')
          .replace(/\bDes\b/g, 'Dec');
      }
      return item.labelTanggal || `P-${item.hari}`;
    });

    // Gunakan nominal pendapatan murni per hari / per bulan / per periode secara langsung (bukan akumulasi berjalan)
    const values = activeChartData.map(item => Number(item.nominal) || 0);

    // Deteksi apakah tema aktif saat ini adalah tema cerah (light mode) dengan memeriksa kelas dokumen
    const isLightChart = isLight;
    // Tentukan warna garis grid grafik yang adaptif terhadap tema aktif
    const gridColor = isLightChart ? 'rgba(0, 0, 0, 0.06)' : 'rgba(255, 255, 255, 0.05)';
    // Tentukan warna batas lingkaran titik grafik (point border) adaptif tema
    const pointBorder = isLightChart ? '#ffffff' : '#10151c';
    // Tentukan warna teks label penanda (tick) sumbu adaptif tema
    const tickColor = isLightChart ? '#64748b' : '#8b98a8';

    // Dapatkan konteks 2 dimensi (2D context) dari elemen canvas HTML5
    const ctx = chartRef.current.getContext('2d');
    // Buat gradien linear vertikal untuk efek visual area bawah kurva grafik
    const gradient = ctx.createLinearGradient(0, 0, 0, 150);
    // Beri warna awal hijau emerald lembut di bagian atas kurva
    gradient.addColorStop(0, 'rgba(16, 185, 129, 0.28)');
    // Beri warna transparan penuh di bagian bawah kurva
    gradient.addColorStop(1, 'rgba(16, 185, 129, 0.0)');

    // Jika objek grafik Chart.js sudah terbentuk sebelumnya, perbarui data secara in-place tanpa animasi dan tanpa recreasi objek
    if (chartInstanceRef.current) {
      const chart = chartInstanceRef.current;
      // Perbarui label sumbu X
      chart.data.labels = labels;
      // Perbarui judul keterangan dataset
      chart.data.datasets[0].label = activeDatasetLabel;
      // Perbarui array data nominal pendapatan
      chart.data.datasets[0].data = values;
      // Perbarui gradien latar belakang kurva
      chart.data.datasets[0].backgroundColor = gradient;
      // Perbarui border titik data sesuai tema
      chart.data.datasets[0].pointBorderColor = pointBorder;

      // Perbarui warna sumbu X dan Y sesuai tema
      chart.options.scales.x.grid.color = gridColor;
      chart.options.scales.x.ticks.color = tickColor;
      chart.options.scales.y.grid.color = gridColor;
      chart.options.scales.y.ticks.color = tickColor;

      // Perbarui warna tooltip sesuai tema
      chart.options.plugins.tooltip.backgroundColor = isLightChart ? '#ffffff' : '#0F172A';
      chart.options.plugins.tooltip.borderColor = isLightChart ? '#cbd5e1' : '#334155';
      chart.options.plugins.tooltip.titleColor = isLightChart ? '#0f172a' : '#ffffff';
      chart.options.plugins.tooltip.bodyColor = isLightChart ? '#0f172a' : '#ffffff';

      // Eksekusi pembaruan grafik instan tanpa animasi ('none') untuk mencegah visualisasi berkedip / memantul berkala
      chart.update('none');
      return;
    }

    // Inisialisasi awal objek instance grafik Chart.js tipe line dengan animasi dinonaktifkan
    chartInstanceRef.current = new Chart(ctx, {
      type: 'line', // Menentukan jenis visualisasi berupa diagram garis kontinu
      data: {
        labels: labels, // Label sumbu horizontal berupa deretan label tanggal/bulan
        datasets: [{
          label: activeDatasetLabel, // Label dataset untuk keterangan tooltip
          data: values, // Deretan data nominal pendapatan akumulatif
          borderColor: '#10b981', // Warna garis kurva hijau emerald
          borderWidth: 2.5, // Ketebalan garis kurva 2.5 piksel
          backgroundColor: gradient, // Latar belakang arsiran bawah kurva berupa gradien
          fill: true, // Aktifkan pengisian warna di bawah garis kurva
          tension: 0.25, // Kelengkungan kurva spline stabil
          cubicInterpolationMode: 'monotone', // Mencegah osilasi dan overshoot agar kurva tidak naik-turun anjlok
          pointBackgroundColor: '#10b981', // Warna isi lingkaran titik data
          pointBorderColor: pointBorder, // Warna bingkai titik data adaptif tema
          pointHoverRadius: 6, // Ukuran radius titik saat kursor mouse melayang di atasnya
          pointRadius: 4, // Ukuran radius titik data normal
        }]
      },
      options: {
        animation: false, // Matikan animasi entrance agar kurva langsung tampil stabil tanpa memantul naik-turun tiap polling
        responsive: true, // Grafik menyesuaikan lebar kontainer secara responsif
        maintainAspectRatio: false, // Memungkinkan canvas mengisi tinggi kontainer fleksibel
        plugins: {
          legend: { display: false }, // Sembunyikan legenda default untuk tampilan yang lebih bersih
          tooltip: {
            backgroundColor: isLightChart ? '#ffffff' : '#0F172A', // Warna latar kotak tooltip adaptif tema
            borderColor: isLightChart ? '#cbd5e1' : '#334155', // Warna border tooltip
            borderWidth: 1, // Ketebalan border tooltip
            titleColor: isLightChart ? '#0f172a' : '#ffffff', // Warna teks judul tooltip
            bodyColor: isLightChart ? '#0f172a' : '#ffffff', // Warna teks isi tooltip
            titleFont: { family: 'Plus Jakarta Sans', size: 12 }, // Konfigurasi font judul tooltip
            bodyFont: { family: 'JetBrains Mono', size: 13, weight: 'bold' }, // Konfigurasi font isi tooltip
            callbacks: {
              // Format angka nominal ke standar mata uang Rupiah Indonesia
              label: (context) => `Rp ${Number(context.raw).toLocaleString('id-ID')}`
            }
          }
        },
        scales: {
          x: {
            grid: { color: gridColor }, // Terapkan warna garis panduan vertikal adaptif tema
            ticks: {
              color: tickColor, // Warna teks penanda sumbu X
              font: { family: 'JetBrains Mono', size: 11 } // Gaya font penanda sumbu X
            }
          },
          y: {
            beginAtZero: true, // Sumbu vertikal selalu dimulai dari angka 0
            grid: { color: gridColor }, // Terapkan warna garis panduan horizontal adaptif tema
            ticks: {
              color: tickColor, // Warna teks penanda sumbu Y
              font: { family: 'JetBrains Mono', size: 10 }, // Gaya font penanda sumbu Y
              // Format nominal ribuan dengan akhiran 'k' untuk keterbacaan yang ringkas
              callback: (val) => val >= 1000 ? `${val / 1000}k` : val
            }
          }
        }
      }
    });
  }, [data, isLight, revenuePeriod, lang]); // Efek samping dieksekusi saat data analitik, tema, filter periode, atau bahasa berubah

  // Jika aplikasi masih dalam fase pemuatan awal data analitik, tampilkan indikator loading
  if (isLoading) {
    return (
      // Membungkus antarmuka pemuatan dengan komponen AppLayout berstatus loading sesuai bahasa
      <AppLayout breadcrumb={t('topbar.mgmtOversight', 'Management Oversight')} status={t('common.loading', 'Loading...')}>
        {/* Kontainer flexbox di tengah layar untuk indikator animasi loading */}
        <div className="flex h-full items-center justify-center">
          {/* Teks animasi berdenyut penanda pemuatan data analitik */}
          <div className="text-base font-medium text-primary animate-pulse">{t('mgmt.loadingAnalytics', 'Memuat Data Analitik...')}</div>
        </div>
      </AppLayout>
    );
  }

  // Objek fallback data analitik aman dengan nilai default nol untuk mencegah runtime exception jika koneksi backend bermasalah
  const safeData = data || {
    pendapatanTotal: 0,
    pendapatanHariIni: 0,
    pendapatanKemarin: 0,
    pendapatanBulanan: 0,
    persentasePendapatan: 0,
    totalKendaraan: 0,
    totalAnomali: 0,
    reduksiCo2Kg: 0,
    persentaseCo2: 0,
    slotKosongSaatIni: 0,
    slotTerisiSaatIni: 0,
    totalSensor: 16,
    totalSensorAktif: 16,
    totalTransaksiLunas: 0,
    rataRataTarifTransaksi: 0,
    revenuePerSlot: 0,
    occupancyRateSaatIni: 0,
    totalKendaraanHariIni: 0,
    grafikOkupansiPerJam: [],
    grafikPendapatanHarian: [],
    pendapatanTahunan: 0,
    totalTransaksiLunasTahunan: 0,
    totalTransaksiLunasSemua: 0,
    grafikPendapatanBulanan: [],
    grafikPendapatanSemua: []
  };

  // Nilai pendapatan hari ini (murni hari kalender berjalan) dengan fallback ke nol
  const pendapatanHariIniVal = safeData.pendapatanHariIni ?? 0;
  // Nilai pendapatan kemarin sebagai referensi perbandingan persentase harian
  const pendapatanKemarinVal = safeData.pendapatanKemarin;
  // Nilai pendapatan bulanan (total bulan kalender berjalan) dengan fallback ke nol
  const pendapatanBulananVal = safeData.pendapatanBulanan ?? 0;
  // Nilai pendapatan tahunan (total tahun kalender berjalan) dengan fallback ke nol
  const pendapatanTahunanVal = safeData.pendapatanTahunan ?? 0;
  // Nilai pendapatan all-time sepanjang masa dengan fallback ke nol
  const pendapatanTotalVal = safeData.pendapatanTotal ?? 0;

  // Hitung ulang / format persentase perbandingan Hari Ini vs Kemarin secara eksak (menghindari tanda '+' pada 0%)
  const pctHarianVal = Number(safeData.persentasePendapatan ?? 0);
  const pctHarianFormatted = `${pctHarianVal > 0 ? '+' : ''}${pctHarianVal}% vs ${lang === 'en' ? 'Yesterday' : 'Kemarin'}${pendapatanKemarinVal != null ? ` (Rp ${Number(pendapatanKemarinVal).toLocaleString('id-ID')})` : ''}`;
  const pctTrendClass = pctHarianVal > 0 ? 'text-eco-success' : pctHarianVal < 0 ? 'spct-tone-rose' : 'text-text-muted';

  // Nilai nominal pendapatan aktif yang ditampilkan pada kartu utama sesuai filter periode aktif
  const activeRevenueDisplayVal = revenuePeriod === 'BULANAN'
    ? pendapatanBulananVal
    : revenuePeriod === 'TAHUNAN'
    ? pendapatanTahunanVal
    : pendapatanTotalVal;

  // Kuantitas transaksi lunas yang mendasari periode aktif
  const activeTrxLunasCount = revenuePeriod === 'BULANAN'
    ? (safeData.totalTransaksiLunas || 0)
    : revenuePeriod === 'TAHUNAN'
    ? (safeData.totalTransaksiLunasTahunan ?? safeData.totalTransaksiLunas ?? 0)
    : (safeData.totalTransaksiLunasSemua ?? safeData.totalTransaksiLunas ?? 0);

  // Perhitungan tarif rata-rata per kendaraan sesuai transaksi lunas periode aktif
  const activeAvgFeeVal = activeTrxLunasCount > 0
    ? Math.round(Number(activeRevenueDisplayVal) / activeTrxLunasCount)
    : 0;

  // Menghitung kapasitas total slot mobil di Basement Lantai 1
  const mobilTotal = safeData.slotMobilTotal || 16;
  // Menghitung jumlah slot mobil yang sedang terisi saat ini
  const mobilTerisi = safeData.slotMobilTerisi != null ? safeData.slotMobilTerisi : (safeData.slotTerisiSaatIni != null ? Math.min(safeData.slotTerisiSaatIni, mobilTotal) : 1);
  // Menghitung persentase okupansi zona mobil dibatasi maksimal 100%
  const pctMobil = Math.min(100, Math.round((mobilTerisi / mobilTotal) * 100));
  // Menentukan status kepadatan zona mobil berdasarkan ambang batas persentase
  const statusMobil = pctMobil > 80 ? (lang === 'en' ? 'Crowded' : 'Padat') : (pctMobil >= 50 ? (lang === 'en' ? 'Moderate' : 'Sedang') : 'Normal');
  // Menentukan kelas warna teks Tailwind berdasarkan tingkat kepadatan zona mobil
  const colorMobil = pctMobil > 80 ? 'text-alert-anomaly' : (pctMobil >= 50 ? 'text-warning-reserved' : 'text-eco-success');
  // Menentukan kelas warna border kontainer berdasarkan tingkat kepadatan zona mobil
  const borderColorMobil = pctMobil > 80 ? 'border-alert-anomaly' : (pctMobil >= 50 ? 'border-warning-reserved' : 'border-eco-success');
  // Menentukan kelas warna latar progress bar berdasarkan tingkat kepadatan zona mobil
  const barBgMobil = pctMobil > 80 ? 'bg-alert-anomaly' : (pctMobil >= 50 ? 'bg-warning-reserved' : 'bg-eco-success');

  // Menghitung kapasitas total slot motor di Basement Lantai 1 (kalkulasi dinamis dari database)
  const motorTotal = safeData.slotMotorTotal || 16;
  // Menghitung jumlah slot motor yang sedang terisi saat ini dari telemetri sensor
  const motorTerisi = safeData.slotMotorTerisi != null ? safeData.slotMotorTerisi : 2;
  // Menghitung persentase okupansi zona motor dibatasi maksimal 100%
  const pctMotor = Math.min(100, Math.round((motorTerisi / motorTotal) * 100));
  // Menentukan status kepadatan zona motor berdasarkan ambang batas persentase
  const statusMotor = pctMotor > 80 ? (lang === 'en' ? 'Crowded' : 'Padat') : (pctMotor >= 50 ? (lang === 'en' ? 'Moderate' : 'Sedang') : 'Normal');
  // Menentukan kelas warna teks Tailwind berdasarkan tingkat kepadatan zona motor
  const colorMotor = pctMotor > 80 ? 'text-alert-anomaly' : (pctMotor >= 50 ? 'text-warning-reserved' : 'text-eco-success');
  // Menentukan kelas warna border kontainer berdasarkan tingkat kepadatan zona motor
  const borderColorMotor = pctMotor > 80 ? 'border-alert-anomaly' : (pctMotor >= 50 ? 'border-warning-reserved' : 'border-eco-success');
  // Menentukan kelas warna latar progress bar berdasarkan tingkat kepadatan zona motor
  const barBgMotor = pctMotor > 80 ? 'bg-alert-anomaly' : (pctMotor >= 50 ? 'bg-warning-reserved' : 'bg-eco-success');

  // Menghitung total kapasitas dan okupansi fisik seluruh gedung (seluruh lantai & kategori) agar selaras dengan DB dan RevPAS
  const totalSlotGedung = slotsList.length > 0
    ? slotsList.length
    : Math.max((safeData.slotTerisiSaatIni || 0) + (safeData.slotKosongSaatIni || 0), mobilTotal + motorTotal);
  const totalSlotTerisiGedung = safeData.slotTerisiSaatIni ?? 0;
  const pctOkupansiGedung = safeData.occupancyRateSaatIni != null
    ? Math.min(100, Number(safeData.occupancyRateSaatIni))
    : (totalSlotGedung > 0 ? Math.min(100, Math.round((totalSlotTerisiGedung / totalSlotGedung) * 1000) / 10) : 0);
  const colorOkupansiGedung = pctOkupansiGedung > 80
    ? 'text-alert-anomaly'
    : (pctOkupansiGedung >= 50 ? 'text-warning-reserved' : 'text-eco-success');
  const barBgOkupansiGedung = pctOkupansiGedung > 80
    ? 'bg-alert-anomaly'
    : (pctOkupansiGedung >= 50 ? 'bg-warning-reserved' : 'bg-eco-success');

  // Menentukan total transaksi lunas yang tercatat di database
  const totalTransaksiLunasVal = safeData.totalTransaksiLunas ?? 0;
  // Menghitung tarif rata-rata per transaksi lunas (Average Fee per Vehicle)
  const avgFeeVal = safeData.rataRataTarifTransaksi ?? (totalTransaksiLunasVal > 0 ? Math.round(pendapatanBulananVal / totalTransaksiLunasVal) : 0);
  // Menghitung imbal hasil pendapatan per kapasitas total slot gedung sesuai periode aktif (Revenue per Available Slot - RevPAS)
  const revenuePerSlotVal = totalSlotGedung > 0
    ? Math.round(Number(activeRevenueDisplayVal) / totalSlotGedung)
    : (safeData.revenuePerSlot ?? 0);

  // Deklarasi array konfigurasi kartu informasi kepadatan zona parkir (Zona Mobil dan Zona Motor)
  const ZONES = [
    { 
      name: t('mgmt.carZone', 'Zona Mobil'), 
      desc: lang === 'en'
        ? `Basement Floor 1 (${mobilTerisi} of ${mobilTotal} Slots)`
        : `Basement Lantai 1 (${mobilTerisi} dari ${mobilTotal} Slot)`, 
      pct: pctMobil, 
      colorClass: colorMobil, 
      status: statusMobil, 
      borderColor: borderColorMobil,
      barBg: barBgMobil
    },
    { 
      name: t('mgmt.motorZone', 'Zona Motor'), 
      desc: lang === 'en'
        ? `Basement Floor 1 (${motorTerisi} of ${motorTotal} Slots)`
        : `Basement Lantai 1 (${motorTerisi} dari ${motorTotal} Slot)`, 
      pct: pctMotor, 
      colorClass: colorMotor, 
      status: statusMotor, 
      borderColor: borderColorMotor,
      barBg: barBgMotor
    },
  ];

  // Deklarasi array 4 metrik kinerja utama (KPI) eksekutif manajemen
  const KPI_DATA = [
    {
      label: t('mgmt.totalRevenue', 'Pendapatan Hari Ini'),
      value: `Rp ${Number(pendapatanHariIniVal).toLocaleString('id-ID')}`,
      sub: pctHarianFormatted,
      subClass: pctTrendClass,
      Icon: Banknote,
      iconBg: 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20',
      valColor: 'text-emerald-500',
    },
    {
      label: t('mgmt.totalTransactions', 'Total Kendaraan'),
      value: (safeData.totalKendaraan ?? 0).toLocaleString('id-ID'),
      sub: `${safeData.totalKendaraanHariIni || 0} ${lang === 'en' ? 'Vehicles Today' : 'Masuk Hari Ini'}`,
      Icon: CarFront,
      iconBg: 'bg-sky-500/10 text-sky-500 border-sky-500/20',
      valColor: 'text-on-surface',
    },
    {
      label: t('mgmt.co2Reduction', 'CO2 Dicegah'),
      value: `${safeData.reduksiCo2Kg} kg`,
      sub: `${safeData.persentaseCo2}% vs Target ${systemSettings?.targetReduksiPersen || 65}%`,
      Icon: Leaf,
      iconBg: 'bg-teal-500/10 text-teal-500 border-teal-500/20',
      valColor: 'text-on-surface',
    },
    {
      label: t('mgmt.avgFeeLabel', 'Rata-rata Tarif / Kendaraan'),
      value: `Rp ${Number(avgFeeVal).toLocaleString('id-ID')}`,
      sub: `${totalTransaksiLunasVal} ${lang === 'en' ? 'Paid Transactions This Month' : 'Transaksi Lunas Bulan Ini'}`,
      Icon: Receipt,
      iconBg: 'bg-amber-500/10 text-amber-500 border-amber-500/20',
      valColor: 'text-on-surface',
    },
  ];

  // Menentukan jumlah sensor ultrasonik aktif saat ini (default 16 unit)
  const sensorAktif = safeData.totalSensorAktif ?? 16;
  // Menentukan kapasitas total unit sensor ultrasonik yang terpasang di fasilitas
  const totalSensor = safeData.totalSensor ?? 16;
  // Menghitung persentase keaktifan sensor (health percentage)
  const sensorPct = totalSensor > 0 ? Math.round((sensorAktif / totalSensor) * 100) : 100;

  // Menghitung jumlah total & aktif kamera ANPR langsung dari endpoint /api/hardware/kamera bila tersedia
  const totalKameraLangsung = kameraList.length;
  // Menghitung unit kamera dengan status operasional 'ON' dari data perangkat keras langsung
  const kameraAktifLangsung = kameraList.filter(k => k.statusKamera?.toUpperCase() === 'ON').length;
  // Menentukan jumlah kamera ANPR aktif saat ini (prioritas data perangkat keras langsung agar selalu sinkron dengan toggle Petugas)
  const kameraAktif = totalKameraLangsung > 0 ? kameraAktifLangsung : (safeData.totalKameraAktif ?? 4);
  // Menentukan kapasitas total unit kamera ANPR (prioritas data perangkat keras langsung, default 4 unit)
  const totalKamera = totalKameraLangsung > 0 ? totalKameraLangsung : (safeData.totalKamera ?? 4);
  // Menghitung persentase keaktifan kamera ANPR secara aman
  const kameraPct = totalKamera > 0 ? Math.round((kameraAktif / totalKamera) * 100) : 0;

  // Menentukan daftar lantai yang tersedia secara dinamis dari data slot server (fallback [1])
  const availableNodeFloors = (() => {
    const floors = [...new Set(slotsList.map(s => s.lantai || 1))].sort((a, b) => a - b);
    return floors.length > 0 ? floors : [1];
  })();
  // Memastikan lantai terpilih selalu valid terhadap daftar lantai tersedia
  const activeNodeFloor = availableNodeFloors.includes(nodeMapFloor) ? nodeMapFloor : availableNodeFloors[0];

  // Fungsi pembantu untuk mengambil daftar ID slot berdasarkan lantai dan kategori kendaraan
  const getSlotsForFloorAndCategory = (floorNum, category) => {
    const matched = slotsList
      .filter(s => {
        const slotFloor = s.lantai || 1;
        const slotCat = (s.jenisKendaraan || (s.idSlot?.startsWith('M') ? 'MOTOR' : 'MOBIL')).toUpperCase();
        return slotFloor === floorNum && slotCat === category;
      })
      .map(s => s.idSlot)
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));

    if (matched.length > 0) return matched;
    const prefix = category === 'MOTOR' ? `M${floorNum}-` : `B${floorNum}-`;
    return Array.from({ length: 16 }, (_, idx) => `${prefix}${String(idx + 1).padStart(2, '0')}`);
  };

  // Menentukan daftar slot denah aktif berdasarkan lantai dan tab kategori kendaraan yang dipilih
  const activeGridSlots = getSlotsForFloorAndCategory(activeNodeFloor, nodeMapCategory);
  // Menyiapkan objek slot untuk komponen ParkingFloorPlan dengan indikator jumlah anomali per node
  const nodeMapFloorPlanSlots = activeGridSlots.map((slotId) => {
    const anomalyCount = nodeAnomaliMap[slotId]?.length || 0;
    return {
      idSlot: slotId,
      jenisKendaraan: nodeMapCategory,
      statusSlot: anomalyCount > 0 ? 'ANOMALI' : 'KOSONG',
      _isAnomali: anomalyCount > 0,
      _anomalyCount: anomalyCount,
    };
  });

  // Mengembalikan elemen antarmuka JSX halaman pengawasan manajemen eksekutif
  return (
    // Membungkus seluruh antarmuka dengan komponen AppLayout
    <AppLayout breadcrumb={t('topbar.mgmtOversight', 'Management Oversight')} status={t('topbar.systemHealthy', 'System Optimal')}>
      {/* Definisi styling animasi CSS inline untuk efek denyut merah peringatan anomali (pulse-anomaly) */}
      <style>{`
        .pulse-anomaly { animation: pulse-red 2s infinite; }
        @keyframes pulse-red {
          0%   { box-shadow: 0 0 0 0 rgba(239,68,68,0.55); border-color: #ef4444; }
          70%  { box-shadow: 0 0 0 8px rgba(239,68,68,0); border-color: transparent; }
          100% { box-shadow: 0 0 0 0 rgba(239,68,68,0); border-color: #ef4444; }
        }
      `}</style>

      {/* Kontainer utama halaman dengan padding dan jarak vertikal antar-seksi */}
      <div className="p-6 bg-background min-h-full flex flex-col gap-6">

        {/* =====================================================================
            [DASHBOARD MANAJER] BAGIAN 1: HEADER JUDUL HALAMAN
            ===================================================================== */}
        {/* Seksi Header Halaman (Judul Utama & Status Pembaruan) */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-outline-variant/50">
          <div className="min-w-0">
            {/* Judul Halaman Pengawasan Manajemen */}
            <h1 className="text-2xl font-semibold text-on-surface tracking-tight leading-tight">
              {t('mgmt.title', 'Management Oversight')}
            </h1>
            {/* Subjudul penjelasan ringkas halaman eksekutif */}
            <p className="text-[13px] text-on-surface-variant mt-1">
              {t('mgmt.subtitle', 'Ringkasan pendapatan, operasional parkir, dan pengurangan emisi CO2.')}
            </p>
          </div>
          {/* Lencana status stempel waktu pembaruan data */}
          <span className="inline-flex items-center gap-2 h-8 px-3 rounded-lg bg-surface-container border border-outline-variant/50 font-mono text-xs text-on-surface-variant tabular-nums shrink-0 whitespace-nowrap">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
            <span>{lang === 'en' ? 'Last updated: Just now' : 'Pembaruan: Baru saja'}</span>
          </span>
        </div>

        {/* =====================================================================
            [DASHBOARD MANAJER] BAGIAN 2: BARIS 4 KARTU KPI EKSEKUTIF
            ===================================================================== */}
        {/* Baris Grid 4 Kartu Indikator Kinerja Utama (KPI Cards Row) */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Looping untuk merender masing-masing kartu KPI dari array KPI_DATA */}
          {KPI_DATA.map((kpi) => {
            const KpiIcon = kpi.Icon;
            return (
              <div key={kpi.label} className="dashboard-card rounded-xl p-5 flex flex-col justify-between gap-3.5">
                {/* Ikon Figma-style dan label metrik */}
                <div className="flex items-center justify-between gap-2.5">
                  <span className="text-on-surface-variant text-[13px] font-medium leading-tight">
                    {kpi.label}
                  </span>
                  <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border ${kpi.iconBg}`}>
                    <KpiIcon className="w-[17px] h-[17px]" strokeWidth={1.85} />
                  </div>
                </div>
                {/* Nilai numerik utama metrik yang diformat */}
                <div className={`text-2xl xl:text-[26px] font-bold font-mono tabular-nums tracking-tight ${kpi.valColor}`}>
                  {kpi.value}
                </div>
                {/* Keterangan perbandingan tren terhadap periode sebelumnya */}
                <div className={`text-xs tabular-nums ${kpi.subClass || 'text-text-muted'}`}>
                  {kpi.sub}
                </div>
              </div>
            );
          })}
        </div>

        {/* Grid Grafik Pendapatan Harian dan Analisis Dampak Finansial (Financial Impact) */}
        <div className="grid grid-cols-12 gap-4">
          {/* ===================================================================
              [DASHBOARD MANAJER] BAGIAN 3: GRAFIK PENDAPATAN (BULANAN / TAHUNAN / SEMUA)
              =================================================================== */}
          {/* Kolom Kiri: Kartu Grafik Analitik Pendapatan dengan Filter Periode */}
          <div className="dashboard-card col-span-12 md:col-span-8 rounded-xl p-5 flex flex-col justify-between">
            <div>
              {/* Header kartu analitik pendapatan dan kontrol filter periode */}
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 mb-3">
                {/* Judul dinamis kartu dan ikon pembayaran */}
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg flex items-center justify-center bg-emerald-500/12 text-emerald-500 border border-emerald-500/20 shrink-0">
                    <Banknote className="w-[17px] h-[17px]" strokeWidth={1.85} />
                  </div>
                  <h2 className="text-lg font-semibold text-on-surface tracking-tight">
                    {revenuePeriod === 'BULANAN' && t('mgmt.revMonthly', 'Pendapatan Bulanan')}
                    {revenuePeriod === 'TAHUNAN' && t('mgmt.revYearly', 'Pendapatan Tahunan')}
                    {revenuePeriod === 'SEMUA' && t('mgmt.revAll', 'Pendapatan Sepanjang Waktu')}
                  </h2>
                </div>

                {/* Kontrol Tombol Pil Filter Periode: Bulanan | Tahunan | Semua */}
                <div className="flex items-center gap-1 bg-surface-container/80 p-1 rounded-lg border border-outline-variant/40">
                  <button
                    type="button"
                    onClick={() => setRevenuePeriod('BULANAN')}
                    className={`px-3 py-1 rounded-md text-xs font-semibold transition-all cursor-pointer ${
                      revenuePeriod === 'BULANAN'
                        ? 'spct-seg-active'
                        : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high'
                    }`}
                  >
                    {t('mgmt.filterMonthly', 'Bulanan')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setRevenuePeriod('TAHUNAN')}
                    className={`px-3 py-1 rounded-md text-xs font-semibold transition-all cursor-pointer ${
                      revenuePeriod === 'TAHUNAN'
                        ? 'spct-seg-active'
                        : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high'
                    }`}
                  >
                    {t('mgmt.filterYearly', 'Tahunan')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setRevenuePeriod('SEMUA')}
                    className={`px-3 py-1 rounded-md text-xs font-semibold transition-all cursor-pointer ${
                      revenuePeriod === 'SEMUA'
                        ? 'spct-seg-active'
                        : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high'
                    }`}
                  >
                    {t('mgmt.filterAll', 'Semua')}
                  </button>
                </div>
              </div>

              {/* Sub-header: Keterangan konteks rentang dan lencana penanda aktif */}
              <div className="flex flex-wrap justify-between items-center gap-2 mb-2.5">
                <span className="text-xs text-text-muted">
                  {revenuePeriod === 'BULANAN' && t('mgmt.revSubMonthly', 'Rekapitulasi transaksi lunas bulan kalender berjalan')}
                  {revenuePeriod === 'TAHUNAN' && `${t('mgmt.revSubYearly', 'Rekapitulasi riil 12 bulan kalender tahun')} ${CURRENT_CALENDAR_YEAR}`}
                  {revenuePeriod === 'SEMUA' && t('mgmt.revSubAll', 'Rekapitulasi seluruh riwayat transaksi lunas sejak sistem beroperasi')}
                </span>
                {/* Lencana penanda periode aktif */}
                <span className="px-2.5 py-1 bg-emerald-500/10 text-emerald-500 rounded-md text-[11px] font-semibold border border-emerald-500/25 tabular-nums">
                  {revenuePeriod === 'BULANAN' && `${t('mgmt.revBadgeMonthly', 'Bulan Berjalan')} (${safeData.grafikPendapatanHarian?.length || 1} ${t('mgmt.daysLabel', 'Hari')})`}
                  {revenuePeriod === 'TAHUNAN' && `${t('mgmt.revBadgeYearly', 'Tahun')} ${CURRENT_CALENDAR_YEAR} (12 ${t('mgmt.monthsLabel', 'Bulan')})`}
                  {revenuePeriod === 'SEMUA' && `${t('mgmt.revBadgeAll', 'Histori Database')} (${activeTrxLunasCount} Trx)`}
                </span>
              </div>

              {/* Teks angka besar akumulasi pendapatan kotor sesuai periode aktif */}
              <div className="text-4xl md:text-[42px] font-bold text-emerald-500 tracking-tight leading-none mb-4 font-mono tabular-nums">
                Rp {Number(activeRevenueDisplayVal).toLocaleString('id-ID')}
              </div>
            </div>

            {/* Kontainer Kanvas HTML5 untuk Rendering Grafik Chart.js */}
            <div className="w-full h-44 relative mt-2">
              {/* Elemen canvas yang direferensikan ke chartRef */}
              <canvas ref={chartRef}></canvas>
            </div>
          </div>

          {/* ===================================================================
              [DASHBOARD MANAJER] BAGIAN 4: DAMPAK FINANSIAL & RATA-RATA TARIF
              =================================================================== */}
          {/* Kolom Kanan: Kartu Analisis Dampak Finansial & Efisiensi Okupansi */}
          <div className="dashboard-card col-span-12 md:col-span-4 rounded-xl p-5 flex flex-col gap-4">
            {/* Header seksi Financial Impact */}
            <div className="flex items-center gap-2.5 border-b border-outline-variant/40 pb-3.5">
              <div className="w-8 h-8 rounded-lg flex items-center justify-center bg-sky-500/12 text-sky-500 border border-sky-500/20 shrink-0">
                <BarChart3 className="w-[17px] h-[17px]" strokeWidth={1.85} />
              </div>
              <h2 className="text-lg font-semibold text-on-surface tracking-tight">{t('mgmt.financialImpact', 'Financial Impact')}</h2>
            </div>
            {/* Kotak Metrik Tarif Rata-rata per Kendaraan (Avg Fee per Vehicle) */}
            <div className="bg-surface-container/80 p-4 rounded-xl border border-outline-variant/35">
              <span className="text-xs font-medium text-on-surface-variant block mb-1.5">{t('mgmt.avgFeeVehicle', 'Avg Fee per Vehicle')}</span>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="text-2xl xl:text-[26px] text-on-surface font-bold font-mono tabular-nums tracking-tight">
                  Rp {Number(activeAvgFeeVal).toLocaleString('id-ID')}
                </span>
                {/* Indikator transaksi lunas yang mendasari perhitungan rata-rata */}
                <span className="text-emerald-500 text-xs font-medium flex items-center gap-1 tabular-nums" title={lang === 'en' ? 'Average fee per paid transaction in active period' : 'Rata-rata pembayaran per transaksi lunas pada periode aktif'}>
                  <Info className="w-3.5 h-3.5 shrink-0" strokeWidth={1.85} />
                  <span>{activeTrxLunasCount} {t('mgmt.paidTransactions', 'Transaksi Lunas')}</span>
                </span>
              </div>
            </div>
            {/* Kotak Metrik Imbal Hasil Okupansi & Pendapatan per Kapasitas Slot (RevPAS) */}
            <div className="bg-surface-container/80 p-4 rounded-xl border border-outline-variant/35">
              <div className="flex justify-between items-center gap-2 mb-1.5">
                <span className="text-xs font-medium text-on-surface-variant">{t('mgmt.occRevenueYield', 'Occupancy & Revenue Yield')}</span>
                <span className="text-xs font-mono text-amber-500 font-semibold tabular-nums" title={lang === 'en' ? 'RevPAS: Average revenue per slot capacity' : 'RevPAS: Pendapatan rata-rata per kapasitas slot'}>
                  Rp {Number(revenuePerSlotVal).toLocaleString('id-ID')}/slot
                </span>
              </div>
              <div className="flex items-baseline gap-2 mb-2.5">
                <span className={`text-2xl xl:text-[26px] ${colorOkupansiGedung} font-bold font-mono tabular-nums tracking-tight`}>
                  {pctOkupansiGedung}%
                </span>
                <span className="text-text-muted text-xs tabular-nums">
                  {t('mgmt.currentPhysOcc', 'Okupansi Fisik Saat Ini')} ({totalSlotTerisiGedung}/{totalSlotGedung} {lang === 'en' ? 'Slots' : 'Slot'})
                </span>
              </div>
              {/* Batang kemajuan (progress bar) persentase okupansi fisik seluruh gedung */}
              <div className="w-full bg-surface-container-highest rounded-full h-2 overflow-hidden">
                <div 
                  className={`h-full rounded-full transition-all duration-500 ${barBgOkupansiGedung}`} 
                  style={{ width: `${pctOkupansiGedung > 0 ? Math.max(pctOkupansiGedung, 3) : 0}%` }}
                ></div>
              </div>
            </div>
          </div>
        </div>

        {/* Grid Reduksi Emisi Karbon (CO2 Savings) dan Kesehatan Sistem Perangkat Keras (System Health) */}
        <div className="grid grid-cols-12 gap-4">
          {/* ===================================================================
              [DASHBOARD MANAJER] BAGIAN 5: KINERJA LINGKUNGAN & PENGHEMATAN CO2
              =================================================================== */}
          {/* Kolom Kiri: Kartu Penghematan Emisi Gas Buang CO2 (Diagram Donat SVG) */}
          <div className="dashboard-card col-span-12 md:col-span-5 rounded-xl p-5 flex flex-col items-center justify-center">
            {/* Header kartu penghematan CO2 */}
            <div className="flex items-center gap-2.5 mb-4 self-start">
              <div className="w-8 h-8 rounded-lg flex items-center justify-center bg-emerald-500/12 text-emerald-500 border border-emerald-500/20 shrink-0">
                <Leaf className="w-[17px] h-[17px]" strokeWidth={1.85} />
              </div>
              <h2 className="text-lg font-semibold text-on-surface tracking-tight">{t('mgmt.co2SavingsTitle', 'CO2 Savings')}</h2>
            </div>
            {/* Visualisasi diagram lingkaran donat SVG untuk pencapaian reduksi emisi */}
            <div className="relative w-48 h-48 flex items-center justify-center">
              <svg className="w-full h-full transform -rotate-90" viewBox="0 0 100 100">
                {/* Lingkaran latar belakang */}
                <circle cx="50" cy="50" r="40" fill="transparent" stroke="#212b37" strokeWidth="11" className="co2-track transition-colors duration-200" />
                {/* Lingkaran hijau progres dengan panjang dasharray terhitung secara matematis */}
                <circle cx="50" cy="50" r="40" fill="transparent" stroke="#10b981" strokeWidth="11"
                  strokeDasharray="251.2" strokeDashoffset={251.2 - (251.2 * safeData.persentaseCo2 / 100)} strokeLinecap="round" />
              </svg>
              {/* Teks persentase pencapaian target emisi di pusat diagram donat */}
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-4xl text-emerald-500 font-bold font-mono tabular-nums tracking-tight">{safeData.persentaseCo2}%</span>
                <span className="text-[11px] font-medium text-text-muted uppercase tracking-wider">{t('mgmt.achieved', 'Tercapai')}</span>
              </div>
            </div>
            {/* Keterangan total berat emisi CO2 yang berhasil dicegah dalam kilogram */}
            <div className="mt-4 text-center">
              <div className="font-mono text-2xl text-on-surface font-bold tabular-nums">{safeData.reduksiCo2Kg} kg</div>
              <div className="text-sm text-on-surface-variant mt-0.5">{t('mgmt.co2SavedDesc', 'Emisi dicegah total berdasarkan sensor IoT')}</div>
            </div>
          </div>

          {/* ===================================================================
              [DASHBOARD MANAJER] BAGIAN 6: KESEHATAN SISTEM, OKUPANSI ZONA, & ANOMALI
              =================================================================== */}
          {/* Kolom Kanan: Kartu Kesehatan Sistem Operasional & Latensi Jaringan */}
          <div className="dashboard-card col-span-12 md:col-span-7 rounded-xl p-5 flex flex-col gap-4">
            <div className="flex flex-wrap justify-between items-center gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg flex items-center justify-center bg-sky-500/12 text-sky-500 border border-sky-500/20 shrink-0">
                  <Cpu className="w-[17px] h-[17px]" strokeWidth={1.85} />
                </div>
                <h2 className="text-lg font-semibold text-on-surface tracking-tight">{t('mgmt.systemHealth', 'System Health')}</h2>
              </div>
              
              {/* Tombol aksi 'View Node Logs' untuk membuka modal denah spasial visual Lantai 1 */}
              <button 
                onClick={openNodeMapModal}
                className="spct-btn-outline-sky h-8 px-3 rounded-lg text-xs font-medium cursor-pointer inline-flex items-center gap-1.5"
                title={t('mgmt.modalSpatialTitle', 'Buka Denah Spasial Node Sensor & Indikasi Kesalahan Parkir')}
              >
                <LayoutGrid className="w-3.5 h-3.5" strokeWidth={1.85} />
                <span>{t('mgmt.viewNodeLogs', 'View Node Logs')}</span>
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 flex-1">
              {/* Kotak Informasi Sensor Aktif Real-Time */}
              <div className={`p-4 rounded-xl border transition-colors duration-200 ${sensorPct < 100 
                ? 'bg-rose-500/[0.08] border-rose-500/35' 
                : 'bg-surface-container/80 border-outline-variant/35'}`}>
                <div className="flex items-center gap-2 mb-2">
                  <Radio className={`w-4 h-4 shrink-0 ${sensorPct < 100 ? 'text-rose-500' : 'text-on-surface-variant'}`} strokeWidth={1.85} />
                  <span className={`text-xs font-medium ${sensorPct < 100 ? 'text-rose-500 font-semibold' : 'text-on-surface-variant'}`}>{t('mgmt.activeSensors', 'Active Sensors')}</span>
                </div>
                <div className="text-2xl xl:text-[26px] text-on-surface font-bold leading-none font-mono tabular-nums">
                  {sensorAktif} <span className="text-xs text-text-muted font-normal font-sans">/ {totalSensor} {t('dash.unitSuffix', 'Unit')}</span>
                </div>
                <div className={`font-mono text-xs mt-1.5 tabular-nums ${sensorPct < 100 ? 'text-rose-500 font-semibold' : 'text-emerald-500'}`}>
                  {sensorPct}% Up {sensorPct < 100 && `• ${lang === 'en' ? 'Anomaly' : 'Anomali'}`}
                </div>
                {/* Batang indikator rasio keaktifan sensor fisik */}
                <div className="w-full bg-surface-container-highest rounded-full h-1.5 mt-3 overflow-hidden">
                  <div className={`h-full rounded-full ${sensorPct < 100 ? 'bg-rose-500' : 'bg-emerald-500'}`} style={{ width: `${sensorPct}%` }}></div>
                </div>
              </div>

              {/* Kotak Informasi Kamera ANPR Gerbang Real-Time */}
              <div className={`p-4 rounded-xl border transition-colors duration-200 ${kameraPct < 100 
                ? 'bg-rose-500/[0.08] border-rose-500/35' 
                : 'bg-surface-container/80 border-outline-variant/35'}`}>
                <div className="flex items-center gap-2 mb-2">
                  <Cctv className={`w-4 h-4 shrink-0 ${kameraPct < 100 ? 'text-rose-500' : 'text-sky-500'}`} strokeWidth={1.85} />
                  <span className={`text-xs font-medium ${kameraPct < 100 ? 'text-rose-500 font-semibold' : 'text-on-surface-variant'}`}>{t('mgmt.anprCameras', 'Kamera ANPR')}</span>
                </div>
                <div className="text-2xl xl:text-[26px] text-on-surface font-bold leading-none font-mono tabular-nums">
                  {kameraAktif} <span className="text-xs text-text-muted font-normal font-sans">/ {totalKamera} {t('dash.unitSuffix', 'Unit')}</span>
                </div>
                <div className={`font-mono text-xs mt-1.5 tabular-nums ${kameraPct < 100 ? 'text-rose-500 font-semibold' : 'text-sky-500'}`}>
                  {kameraPct}% Up {kameraPct < 100 && '• OFFLINE'}
                </div>
                {/* Batang indikator rasio keaktifan kamera gerbang */}
                <div className="w-full bg-surface-container-highest rounded-full h-1.5 mt-3 overflow-hidden">
                  <div className={`h-full rounded-full ${kameraPct < 100 ? 'bg-rose-500' : 'bg-sky-500'}`} style={{ width: `${kameraPct}%` }}></div>
                </div>
              </div>

              {/* Kotak Informasi Latensi Respon Jaringan (Network Ping) */}
              <div className="bg-surface-container/80 p-4 rounded-xl border border-outline-variant/35">
                <div className="flex items-center gap-2 mb-2">
                  <Wifi className="w-4 h-4 text-on-surface-variant shrink-0" strokeWidth={1.85} />
                  <span className="text-xs font-medium text-on-surface-variant">{t('mgmt.networkStatus', 'Network Status')}</span>
                </div>
                <div className="flex items-center gap-3 mt-2">
                  {/* Wadah lingkaran statis ikon status latensi jaringan */}
                  <div className="relative w-9 h-9 flex items-center justify-center flex-shrink-0">
                    <div className="absolute inset-0 rounded-full border border-sky-500/35 bg-sky-500/10"></div>
                    <Router className="w-4 h-4 text-sky-500" strokeWidth={1.85} />
                  </div>
                  <div>
                    {/* Status stabilitas jaringan berdasarkan ambang batas ping 100ms */}
                    <span className={`text-sm font-bold ${networkPing && networkPing < 100 ? 'text-sky-500' : 'text-amber-500'}`}>
                      {networkPing === null ? t('mgmt.pingChecking', 'Checking...') : (networkPing < 100 ? t('mgmt.pingStable', 'Stable') : t('mgmt.pingSlow', 'Slow'))}
                    </span>
                    <p className="text-[11px] text-text-muted font-mono tabular-nums">
                      Ping: {networkPing !== null ? `${networkPing}ms` : '--'}
                    </p>
                  </div>
                </div>
              </div>

              {/* Banner Peringatan Anomali Aktif (Interaktif: Klik untuk membuka modal 10 riwayat log) */}
              <div 
                onClick={openAnomaliListModal}
                className={`col-span-1 sm:col-span-3 p-4 rounded-xl border flex items-center justify-between gap-3 group cursor-pointer transition-colors ${
                  safeData.totalAnomali > 0
                    ? 'bg-rose-500/[0.07] border-rose-500/30 hover:bg-rose-500/[0.11]'
                    : 'bg-surface-container/80 border-outline-variant/35 hover:bg-surface-container-high'
                }`}
              >
                <div className="flex items-center gap-3">
                  {/* Ikon peringatan segitiga bahaya */}
                  <div className={`w-9 h-9 rounded-lg flex items-center justify-center border shrink-0 ${
                    safeData.totalAnomali > 0
                      ? 'bg-rose-500/12 border-rose-500/30 text-rose-500'
                      : 'bg-amber-500/12 border-amber-500/25 text-amber-500'
                  }`}>
                    <AlertTriangle className="w-[18px] h-[18px]" strokeWidth={1.85} />
                  </div>
                  <div>
                    {/* Judul status anomali sistem */}
                    <h3 className={`text-sm md:text-[15px] text-on-surface font-semibold tabular-nums transition-colors ${safeData.totalAnomali > 0 ? 'group-hover:text-rose-500' : 'group-hover:text-primary'}`}>
                      {safeData.totalAnomali > 0 
                        ? `${safeData.totalAnomali} ${t('mgmt.anomalyActiveMsg', 'Anomali Aktif Membutuhkan Validasi')}` 
                        : t('mgmt.systemNormalMsg', 'Sistem Normal, Tidak Ada Anomali Aktif')}
                    </h3>
                    <p className="text-xs text-on-surface-variant mt-0.5">
                      {t('mgmt.anomalyBannerHint', 'Klik untuk melihat 10 riwayat anomali dan aktivitas sensor terbaru.')}
                    </p>
                  </div>
                </div>
                {/* Ikon panah penunjuk interaktivitas tombol */}
                <ChevronRight className="w-4 h-4 text-on-surface-variant group-hover:text-on-surface group-hover:translate-x-0.5 transition-all shrink-0" strokeWidth={1.85} />
              </div>
            </div>
          </div>
        </div>

        {/* Seksi Visualisasi Tingkat Kepadatan per Zona Parkir (Zone Occupancy) */}
        <div className="dashboard-card rounded-xl p-5">
          <div className="flex flex-wrap justify-between items-center gap-3 mb-4">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg flex items-center justify-center bg-sky-500/12 text-sky-500 border border-sky-500/20 shrink-0">
                <MapIcon className="w-[17px] h-[17px]" strokeWidth={1.85} />
              </div>
              <h2 className="text-lg font-semibold text-on-surface tracking-tight">{t('mgmt.zoneDensityTitle', 'Tingkat Kepadatan per Zona')}</h2>
            </div>
            {/* Legenda visual kategori kepadatan: Normal, Sedang, dan Padat */}
            <div className="flex flex-wrap gap-4 text-xs tabular-nums">
              <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block"></span><span className="text-text-muted">{t('mgmt.zoneNormal', 'Normal (<50%)')}</span></span>
              <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-amber-500 inline-block"></span><span className="text-text-muted">{t('mgmt.zoneModerate', 'Sedang (50-80%)')}</span></span>
              <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-rose-500 inline-block"></span><span className="text-text-muted">{t('mgmt.zoneCrowded', 'Padat (>80%)')}</span></span>
            </div>
          </div>
          {/* Grid kartu sektor zona parkir */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Looping untuk merender kartu status masing-masing zona parkir dari array ZONES */}
            {ZONES.map(sector => (
              <div key={sector.name} className={`bg-surface-container/80 rounded-xl p-4 border border-outline-variant/35 ${sector.borderColor} border-l-[3px] hover:bg-surface-container-high transition-colors relative overflow-hidden`}>
                <h3 className="text-sm md:text-base text-on-surface font-semibold mb-1">{sector.name}</h3>
                <p className="text-xs text-on-surface-variant mb-4">{sector.desc}</p>
                <div className="flex items-end justify-between">
                  <span className="text-2xl xl:text-3xl text-on-surface font-bold font-mono tabular-nums">{sector.pct}%</span>
                  <span className={`text-xs font-medium mb-1 ${sector.colorClass}`}>{sector.status}</span>
                </div>
                {/* Batang indikator kemajuan kepadatan zona */}
                <div className="w-full bg-surface-container-highest rounded-full h-1.5 mt-2.5 overflow-hidden">
                  <div className={`${sector.barBg} h-full rounded-full transition-all duration-500`} style={{ width: `${sector.pct}%` }}></div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* =======================================================================
          [DASHBOARD MANAJER] BAGIAN 7: MODAL DAFTAR 10 LOG ANOMALI TERAKHIR
          ======================================================================= */}
      {/* Modal 1: Dialog Pop-up Tabel Kronologis 10 Log Anomali Terakhir */}
        {isListModalOpen && (
          // Lapisan latar belakang transparan gelap dengan efek blur
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 animate-fade-in">
            {/* Kontainer kartu dialog modal dengan warna adaptif tema aktif */}
            <div className="bg-surface border border-outline-variant/70 text-on-surface rounded-2xl w-full max-w-4xl max-h-[85vh] flex flex-col overflow-hidden shadow-2xl transition-colors">
              
              {/* Header Modal Daftar Log Anomali */}
              <div className="flex items-center justify-between px-6 py-5 border-b border-outline-variant/50 bg-surface-container/80">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-lg flex items-center justify-center bg-amber-500/12 border border-amber-500/25 text-amber-500 shrink-0">
                    <AlertTriangle className="w-[18px] h-[18px]" strokeWidth={1.85} />
                  </div>
                  <div>
                    <h2 className="text-lg md:text-xl font-semibold text-on-surface font-sans tracking-tight">{t('mgmt.modalAnomalyTitle', '10 Log Anomali & Operasional IoT Terakhir')}</h2>
                    <p className="text-xs text-on-surface-variant mt-0.5">
                      {lang === 'en'
                        ? <>Chronological records from the <code className="text-sky-500 font-semibold">log_operasional_iot</code> table.</>
                        : <>Catatan kronologis langsung dari tabel <code className="text-sky-500 font-semibold">log_operasional_iot</code>.</>}
                    </p>
                  </div>
                </div>
                {/* Tombol silang untuk menutup modal */}
                <button 
                  onClick={() => setIsListModalOpen(false)}
                  className="p-2 rounded-lg transition-colors cursor-pointer text-on-surface-variant hover:text-on-surface bg-surface-container-high hover:bg-surface-bright border border-outline-variant/40"
                >
                  <X className="w-4 h-4" strokeWidth={1.85} />
                </button>
              </div>

              {/* Badan Konten Modal (Daftar Log Anomali Kronologis) */}
              <div className="p-6 overflow-y-auto flex-1 flex flex-col gap-3 bg-surface">
                
                {/* Bilah Tombol Filter Kategori Kendaraan: Semua, Mobil, dan Motor */}
                <div className="flex flex-wrap items-center gap-2 p-2.5 rounded-xl border border-outline-variant/40 bg-surface-container/70 mb-1">
                  <span className="text-xs font-semibold ml-1 mr-1 flex items-center gap-1.5 text-on-surface-variant">
                    <Filter className="w-3.5 h-3.5" strokeWidth={1.85} />
                    Filter:
                  </span>
                  <button 
                    type="button"
                    onClick={() => setAnomaliFilter('ALL')}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer tabular-nums ${
                      anomaliFilter === 'ALL'
                        ? 'spct-seg-active'
                        : 'bg-surface-container-high text-on-surface-variant hover:text-on-surface'
                    }`}
                  >
                    {t('common.all', 'Semua')} ({anomaliList.length})
                  </button>
                  <button 
                    type="button"
                    onClick={() => setAnomaliFilter('MOBIL')}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center gap-1.5 tabular-nums ${
                      anomaliFilter === 'MOBIL'
                        ? 'spct-seg-active'
                        : 'bg-surface-container-high text-on-surface-variant hover:text-on-surface'
                    }`}
                  >
                    <CarFront className="w-3.5 h-3.5" strokeWidth={1.85} />
                    {t('dash.car', 'Mobil')} ({anomaliList.filter(l => getLogVehicleType(l) !== 'MOTOR').length})
                  </button>
                  <button 
                    type="button"
                    onClick={() => setAnomaliFilter('MOTOR')}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center gap-1.5 tabular-nums ${
                      anomaliFilter === 'MOTOR'
                        ? 'spct-seg-active'
                        : 'bg-surface-container-high text-on-surface-variant hover:text-on-surface'
                    }`}
                  >
                    <Bike className="w-3.5 h-3.5" strokeWidth={1.85} />
                    {t('dash.motorcycle', 'Motor')} ({anomaliList.filter(l => getLogVehicleType(l) === 'MOTOR').length})
                  </button>
                </div>

                {/* Kondisi jika data log masih dalam proses pengambilan */}
                {isLoadingAnomali ? (
                  <div className="flex items-center justify-center py-12 text-sm text-on-surface-variant animate-pulse">
                    {t('mgmt.loadingAnomalies', 'Mengambil data log anomali dari server...')}
                  </div>
                ) : anomaliList.length === 0 ? (
                  // Tampilan jika tidak ditemukan rekaman log anomali di database
                  <div className="flex flex-col items-center justify-center py-12 text-on-surface-variant gap-2.5">
                    <CheckCircle2 className="w-9 h-9 text-emerald-500" strokeWidth={1.65} />
                    <span className="text-sm font-medium">{t('mgmt.noAnomalyDb', 'Tidak ada catatan anomali di database.')}</span>
                  </div>
                ) : (
                  // Daftar kartu log anomali hasil pemfilteran kategori kendaraan
                  <div className="flex flex-col gap-3">
                    {anomaliList
                      .filter(log => {
                        if (anomaliFilter === 'ALL') return true;
                        const type = getLogVehicleType(log);
                        if (anomaliFilter === 'MOBIL') return type === 'MOBIL' || type === 'GENERAL';
                        if (anomaliFilter === 'MOTOR') return type === 'MOTOR';
                        return true;
                      })
                      .map((log) => {
                        // Evaluasi status kegawatan insiden log
                        const isCritical = log.tingkatKeparahan === 'CRITICAL' || log.jenisKejadian?.includes('ANOMALI');
                        // Format stempel waktu kejadian sesuai bahasa aktif
                        const tanggal = log.waktuKejadian ? new Date(log.waktuKejadian).toLocaleString(lang === 'en' ? 'en-US' : 'id-ID', {
                          day: '2-digit', month: 'short', year: 'numeric',
                          hour: '2-digit', minute: '2-digit', second: '2-digit'
                        }) : '-';
                        // Ekstrak kode slot terkait insiden
                        const slotId = extractSlotId(log);
                        // Ekstrak jenis kendaraan dari log
                        const vehicleType = getLogVehicleType(log);

                        return (
                          <div 
                            key={log.idLog} 
                            className={`p-4 rounded-xl border flex flex-col md:flex-row md:items-center justify-between gap-3 ${
                              isCritical 
                                ? 'bg-rose-500/[0.06] border-rose-500/30' 
                                : 'bg-surface-container/75 border-outline-variant/40'
                            }`}
                          >
                            <div className="flex items-start gap-3">
                              {isCritical ? (
                                <AlertCircle className="w-5 h-5 text-rose-500 mt-0.5 shrink-0" strokeWidth={1.85} />
                              ) : (
                                <Info className="w-5 h-5 text-sky-500 mt-0.5 shrink-0" strokeWidth={1.85} />
                              )}
                              <div>
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="font-mono font-semibold text-sm text-on-surface">
                                    {slotId ? `Slot ${slotId.replace(/^M(\d+)/, 'B$1')}` : 'Hardware Node'}
                                  </span>
                                  {/* Lencana kategori zona kendaraan (warna seragam untuk zona mobil dan motor) */}
                                  <span className="text-[11px] px-2 py-0.5 rounded-md font-medium flex items-center gap-1 bg-sky-500/12 text-sky-500 border border-sky-500/25">
                                    {vehicleType === 'MOTOR' ? (
                                      <Bike className="w-3 h-3" strokeWidth={1.85} />
                                    ) : (
                                      <CarFront className="w-3 h-3" strokeWidth={1.85} />
                                    )}
                                    {vehicleType === 'MOTOR' ? t('mgmt.zoneMotorBadge', 'ZONA MOTOR') : t('mgmt.zoneCarBadge', 'ZONA MOBIL')}
                                  </span>
                                  {/* Lencana jenis kejadian anomali */}
                                  <span className={`text-[11px] px-2 py-0.5 rounded-md font-medium ${
                                    isCritical 
                                      ? 'bg-rose-500/12 text-rose-500 border border-rose-500/25' 
                                      : 'bg-surface-container-high text-on-surface-variant border border-outline-variant/40'
                                  }`}>
                                    {translateLogEventType(log.jenisKejadian, lang)}
                                  </span>
                                </div>
                                {/* Rincian catatan insiden operasional */}
                                <p className="text-xs mt-1.5 leading-relaxed text-on-surface-variant">
                                  {translateLogDetail(log.catatanDetail, lang)}
                                </p>
                              </div>
                            </div>

                            {/* Bagian status resolusi dan stempel waktu */}
                            <div className="flex md:flex-col items-end justify-between md:justify-center gap-1.5 shrink-0 text-right">
                              <span className="text-[11px] font-mono tabular-nums text-text-muted">
                                {tanggal}
                              </span>
                              <span className={`text-[11px] font-medium px-2 py-0.5 rounded-md border ${
                                log.statusResolusi === 'SELESAI_DIVALIDASI' 
                                  ? 'bg-emerald-500/12 text-emerald-500 border-emerald-500/25'
                                  : 'bg-amber-500/12 text-amber-500 border-amber-500/25'
                              }`}>
                                {translateResolutionStatus(log.statusResolusi, lang)}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                  </div>
                )}
              </div>

              {/* Footer Modal 1 dengan tombol tutup */}
              <div className="px-6 py-4 border-t border-outline-variant/50 bg-surface-container/80 flex justify-end">
                <button
                  onClick={() => setIsListModalOpen(false)}
                  className="spct-btn-secondary h-9 px-4 rounded-lg text-xs font-medium cursor-pointer"
                >
                  {t('common.close', 'Tutup')}
                </button>
              </div>

            </div>
          </div>
        )}

        {/* =======================================================================
          [DASHBOARD MANAJER] BAGIAN 8: MODAL DENAH SPASIAL & PEMETAAN NODE SENSOR
          ======================================================================= */}
      {/* Modal 2: Dialog Pop-up Visual Denah Spasial Lantai 1 & Pemetaan Node Anomali */}
        {isNodeMapModalOpen && (
          // Lapisan latar belakang gelap dengan efek blur
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 animate-fade-in">
            {/* Kontainer modal denah spasial */}
            <div className="bg-surface border border-outline-variant/70 text-on-surface rounded-2xl w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl transition-colors">
              
              {/* Header Modal Denah Spasial */}
              <div className="flex flex-wrap items-center justify-between gap-4 px-6 py-5 border-b border-outline-variant/50 bg-surface-container/80">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-lg flex items-center justify-center bg-sky-500/12 border border-sky-500/25 text-sky-500 shrink-0">
                    <LayoutGrid className="w-[18px] h-[18px]" strokeWidth={1.85} />
                  </div>
                  <div>
                    <h2 className="text-lg md:text-xl font-semibold text-on-surface font-sans tracking-tight">
                      {t('mgmt.modalSpatialTitle', 'Peta Denah Spasial Node Sensor & Kesalahan Parkir')}
                    </h2>
                  </div>
                </div>

                <div className="flex items-center gap-3.5">
                  {/* Tombol Tab Filter Kategori Denah: Mobil vs Motor */}
                  <div className="flex items-center p-1 rounded-xl border border-outline-variant/50 bg-surface-container">
                    <button
                      type="button"
                      onClick={() => {
                        setNodeMapCategory('MOBIL');
                        const nextSlots = getSlotsForFloorAndCategory(activeNodeFloor, 'MOBIL');
                        setSelectedSlotNode(nextSlots[0] || `B${activeNodeFloor}-01`);
                      }}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center gap-1.5 ${
                        nodeMapCategory === 'MOBIL'
                          ? 'spct-seg-active'
                          : 'text-on-surface-variant hover:text-on-surface'
                      }`}
                    >
                      <CarFront className="w-3.5 h-3.5" strokeWidth={1.85} />
                      {t('mgmt.carZone', 'Zona Mobil')}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setNodeMapCategory('MOTOR');
                        const nextSlots = getSlotsForFloorAndCategory(activeNodeFloor, 'MOTOR');
                        setSelectedSlotNode(nextSlots[0] || `M${activeNodeFloor}-01`);
                      }}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center gap-1.5 ${
                        nodeMapCategory === 'MOTOR'
                          ? 'spct-seg-active'
                          : 'text-on-surface-variant hover:text-on-surface'
                      }`}
                    >
                      <Bike className="w-3.5 h-3.5" strokeWidth={1.85} />
                      {t('mgmt.motorZone', 'Zona Motor')}
                    </button>
                  </div>

                  {/* Legenda visual status node pada denah */}
                  <div className="hidden lg:flex items-center gap-3 text-xs">
                    <div className="flex items-center gap-1.5 text-rose-500">
                      <div className="w-3 h-3 bg-rose-500/20 border border-rose-500 rounded-sm"></div>
                      <span>{t('mgmt.nodeAnomalyLegend', 'Anomali Terindikasi')}</span>
                    </div>
                    <div className="flex items-center gap-1.5 text-on-surface-variant">
                      <div className="w-3 h-3 border border-dashed border-outline-variant rounded-sm"></div>
                      <span>{t('mgmt.nodeNormalLegend', 'Node Normal')}</span>
                    </div>
                  </div>

                  {/* Tombol silang untuk menutup modal */}
                  <button 
                    onClick={() => setIsNodeMapModalOpen(false)}
                    className="p-2 rounded-lg transition-colors cursor-pointer text-on-surface-variant hover:text-on-surface bg-surface-container-high hover:bg-surface-bright border border-outline-variant/40"
                  >
                    <X className="w-4 h-4" strokeWidth={1.85} />
                  </button>
                </div>
              </div>

              {/* Badan Modal: Visual Grid Denah 16 Slot Parkir Basement Lantai 1 */}
              <div className="p-6 overflow-y-auto flex-1 flex flex-col gap-6 bg-surface">
                
                {/* Kondisi saat peta denah sedang dimuat */}
                {isLoadingNodeMap ? (
                  <div className="flex items-center justify-center py-20 text-sm text-on-surface-variant animate-pulse">
                    {t('mgmt.loadingNodeMap', 'Memuat pemetaan denah node sensor...')}
                  </div>
                ) : (
                  <>
                    {/* Denah 2D Spasial Node Sensor Mengikuti Blueprint SketchUp */}
                    <ParkingFloorPlan
                      slots={nodeMapFloorPlanSlots}
                      jenisKendaraan={nodeMapCategory}
                      lantai={activeNodeFloor}
                      selectedSlotId={selectedSlotNode}
                      onSlotClick={(slot) => setSelectedSlotNode(slot.idSlot)}
                      lang={lang}
                      isLight={isLight}
                      headerRight={
                        <div className={`flex items-center gap-1 p-1 rounded-lg border ${isLight ? 'bg-white border-slate-300' : 'bg-[#0b1016] border-white/10'}`}>
                          <Layers className={`w-3.5 h-3.5 mx-1 ${isLight ? 'text-slate-500' : 'text-slate-400'}`} strokeWidth={1.8} aria-hidden="true" />
                          {availableNodeFloors.map(floorNum => {
                            const isFloorActive = floorNum === activeNodeFloor;
                            const floorSlots = getSlotsForFloorAndCategory(floorNum, nodeMapCategory);
                            const floorHasAnomaly = floorSlots.some(id => !!nodeAnomaliMap[id]);
                            return (
                              <button
                                key={floorNum}
                                type="button"
                                onClick={() => {
                                  setNodeMapFloor(floorNum);
                                  setSelectedSlotNode(floorSlots[0] || (nodeMapCategory === 'MOTOR' ? `M${floorNum}-01` : `B${floorNum}-01`));
                                }}
                                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer flex items-center gap-1.5 ${
                                  isFloorActive
                                    ? 'bg-emerald-600 text-white shadow-sm'
                                    : (isLight ? 'text-slate-600 hover:text-slate-900 hover:bg-slate-100' : 'text-slate-400 hover:text-white hover:bg-white/5')
                                }`}
                              >
                                <span>{t('dash.floor', 'Lantai')} {floorNum}</span>
                                {floorHasAnomaly && (
                                  <span className={`w-1.5 h-1.5 rounded-full animate-pulse ${isFloorActive ? 'bg-amber-300' : 'bg-rose-500'}`} />
                                )}
                              </button>
                            );
                          })}
                        </div>
                      }
                    />

                    {/* Panel Rincian Detail Insiden untuk Slot yang Sedang Terpilih */}
                    <div className="bg-surface-container/75 border border-outline-variant/45 rounded-xl p-5 transition-colors">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-outline-variant/40 pb-3.5 mb-4">
                        <div className="flex items-center gap-2">
                          <Info className="w-4 h-4 text-sky-500 shrink-0" strokeWidth={1.85} />
                          <h3 className="text-sm md:text-base font-semibold text-on-surface">
                            {t('mgmt.nodeDetailTitle', 'Detail Insiden Node')}: <span className="font-mono text-sky-500">{(selectedSlotNode || t('mgmt.selectSlot', 'Pilih Slot')).replace(/^M(\d+)/, 'B$1')}</span>
                            <span className="text-xs font-normal text-text-muted ml-2">({nodeMapCategory === 'MOTOR' ? t('mgmt.motorZone', 'Zona Motor') : t('mgmt.carZone', 'Zona Mobil')})</span>
                          </h3>
                        </div>
                        {/* Lencana status anomali slot terpilih */}
                        {selectedSlotNode && (
                          <span className={`text-xs font-semibold px-3 py-1 rounded-full border tabular-nums ${
                            nodeAnomaliMap[selectedSlotNode]
                              ? 'bg-rose-500/12 text-rose-500 border-rose-500/30'
                              : 'bg-emerald-500/12 text-emerald-500 border-emerald-500/25'
                          }`}>
                            {nodeAnomaliMap[selectedSlotNode] 
                              ? `${nodeAnomaliMap[selectedSlotNode].length} ${t('mgmt.incidentDetected', 'Insiden Anomali Terdeteksi')}` 
                              : t('mgmt.statusNormal', 'Status Normal')}
                          </span>
                        )}
                      </div>

                      {/* Tampilan daftar rincian insiden jika terdapat anomali pada slot */}
                      {selectedSlotNode && nodeAnomaliMap[selectedSlotNode] ? (
                        <div className="flex flex-col gap-3">
                          {nodeAnomaliMap[selectedSlotNode].map((item, idx) => (
                            <div key={idx} className="bg-rose-500/[0.06] border border-rose-500/30 rounded-xl p-3.5 flex flex-col gap-1">
                              <div className="flex items-center justify-between text-xs">
                                <span className="font-semibold text-rose-500">{translateLogEventType(item.jenisKejadian, lang)}</span>
                                <span className="text-on-surface-variant font-mono tabular-nums">
                                  {item.waktuKejadian ? new Date(item.waktuKejadian).toLocaleString(lang === 'en' ? 'en-US' : 'id-ID') : '-'}
                                </span>
                              </div>
                              <p className="text-xs mt-1 leading-relaxed text-on-surface-variant">
                                {translateLogDetail(item.catatanDetail, lang)}
                              </p>
                              <div className="mt-2 flex items-center gap-2 text-xs text-text-muted">
                                <span>{t('mgmt.resolutionLabel', 'Resolusi')}: <strong className="text-amber-500">{translateResolutionStatus(item.statusResolusi, lang)}</strong></span>
                                <span>•</span>
                                <span>{t('mgmt.severityLabel', 'Keparahan')}: <strong className="text-rose-500">{item.tingkatKeparahan}</strong></span>
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        // Tampilan status normal jika tidak terdapat catatan anomali pada slot
                        <div className="text-xs py-4 text-center flex items-center justify-center gap-2 text-on-surface-variant">
                          <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" strokeWidth={1.85} />
                          <span>Slot <span className="font-mono font-semibold">{(selectedSlotNode || '').replace(/^M(\d+)/, 'B$1')}</span> ({nodeMapCategory === 'MOTOR' ? t('mgmt.motorZone', 'Zona Motor') : t('mgmt.carZone', 'Zona Mobil')}) {t('mgmt.noNodeIncidents', 'tidak memiliki catatan kesalahan atau anomali pada 10 log IoT terbaru.')}</span>
                        </div>
                      )}
                    </div>

                  </>
                )}

              </div>

              {/* Footer Modal 2 dengan petunjuk klik dan tombol tutup */}
              <div className="px-6 py-4 border-t border-outline-variant/50 bg-surface-container/80 flex flex-wrap justify-between items-center gap-3">
                <span className="text-xs text-text-muted">
                  {t('mgmt.nodeMapFooterHint', '*Klik kotak slot mana saja di peta untuk melihat riwayat insidennya.')}
                </span>
                <button
                  onClick={() => setIsNodeMapModalOpen(false)}
                  className="spct-btn-secondary h-9 px-4 rounded-lg text-xs font-medium cursor-pointer"
                >
                  {t('common.close', 'Tutup')}
                </button>
              </div>

            </div>
          </div>
        )}

      </div>
    </AppLayout>
  );
}
