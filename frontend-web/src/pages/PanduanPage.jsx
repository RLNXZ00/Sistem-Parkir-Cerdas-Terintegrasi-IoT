// Import hook useState dari pustaka react untuk penanganan state lokal antarmuka
import { useState } from 'react';
// Import ikon SVG standar Figma dari pustaka lucide-react
import {
  BarChart3,
  ChevronDown,
  HelpCircle,
  ListChecks,
  ListOrdered,
  LogIn,
  LogOut,
  Radio,
  Scale,
  Search,
  SearchX,
  ShieldCheck,
  Users,
} from 'lucide-react';
// Import komponen AppLayout sebagai kerangka tata letak halaman standar SPCT
import AppLayout from '../components/AppLayout';
// Import hook useLanguage untuk mendukung alih bahasa antarmuka (ID/EN)
import { useLanguage } from '../context/LanguageContext';

// Deklarasi fungsi komponen publik PanduanPage untuk petunjuk operasional dan SOP sistem parkir
export default function PanduanPage() {
  // Mengambil bahasa aktif lang dan helper terjemahan t dari LanguageContext
  const { lang, t } = useLanguage();
  // Inisialisasi state activeCategory bertipe string dengan nilai awal 'ALL' untuk tab filter SOP
  const [activeCategory, setActiveCategory] = useState('ALL');
  // Inisialisasi state searchQuery bertipe string untuk kata kunci pencarian prosedur
  const [searchQuery, setSearchQuery] = useState('');
  // Inisialisasi state expandedId bertipe string dengan nilai default 'SOP-01' untuk akordion yang terbuka awal
  const [expandedId, setExpandedId] = useState('SOP-01');

  // Basis data dokumen standar operasional prosedur SPCT dengan dukungan dwibahasa ID/EN
  const panduanList = [
    {
      id: 'SOP-01',
      title: lang === 'id' ? 'Mendeteksi Plat & Klasifikasi Kendaraan' : 'License Plate Recognition & Vehicle Classification',
      category: 'ENTRY',
      badge: lang === 'id' ? 'Alur Gerbang Masuk' : 'Entry Gate Flow',
      badgeColor: 'bg-eco-success/20 text-eco-success border-eco-success/40',
      actors: lang === 'id' ? 'Pengendara, Kamera ANPR Gerbang, AI Vision Engine' : 'Driver, Gate ANPR Camera, AI Vision Engine',
      summary: lang === 'id'
        ? 'Membaca nomor polisi dan jenis kendaraan di gerbang masuk dengan YOLOv11 dan OCR.'
        : 'Reads license plates and vehicle types at the entry gate using YOLOv11 and OCR.',
      steps: [
        { no: '1', actor: lang === 'id' ? 'Pengendara' : 'Driver', text: lang === 'id' ? 'Berhenti tepat di garis henti gerbang masuk.' : 'Stops at the entry gate stop line.' },
        { no: '2', actor: lang === 'id' ? 'Pengendara' : 'Driver', text: lang === 'id' ? 'Menekan tombol hijau di terminal masuk.' : 'Presses the green button on the entry kiosk.' },
        { no: '3', actor: lang === 'id' ? 'Kamera ANPR' : 'ANPR Camera', text: lang === 'id' ? 'Memotret plat nomor kendaraan.' : 'Captures an image of the license plate.' },
        { no: '4', actor: lang === 'id' ? 'AI YOLOv11' : 'YOLOv11 AI', text: lang === 'id' ? 'Membaca karakter plat dan memeriksa kejelasannya (< 3 detik).' : 'Reads the plate characters and checks clarity (< 3 seconds).' },
        { no: '5', actor: lang === 'id' ? 'Sistem Backend' : 'Backend System', text: lang === 'id' ? 'Mencatat waktu masuk lalu mencari slot kosong.' : 'Logs entry time and requests an available slot.' }
      ],
      troubleshooting: lang === 'id'
        ? 'Jika plat kotor atau tidak terbaca, layar meminta pengendara memajukan kendaraan sedikit atau memanggil petugas.'
        : 'If the plate is dirty or unreadable, the screen asks the driver to pull forward slightly or call an attendant.',
      businessRules: lang === 'id'
        ? 'Pengendara harus memilih jalur sesuai jenis kendaraan (Mobil atau Motor) agar alokasi slot cocok.'
        : 'Drivers must enter the matching lane (Car or Motorcycle) so slot assignment stays accurate.'
    },
    {
      id: 'SOP-02',
      title: lang === 'id' ? 'Mencari & Menentukan Slot Parkir' : 'Parking Slot Search & Assignment',
      category: 'ENTRY',
      badge: lang === 'id' ? 'Alokasi Algoritma' : 'Allocation Algorithm',
      badgeColor: 'bg-system-info/20 text-system-info border-system-info/40',
      actors: lang === 'id' ? 'Sistem Backend, Terminal Kios Gerbang, Layar Panduan' : 'Backend System, Gate Kiosk Terminal, Route Screen',
      summary: lang === 'id'
        ? 'Mencari slot basement terdekat yang masih KOSONG, lalu mengubah statusnya menjadi DIPESAN.'
        : 'Finds the nearest EMPTY basement slot and marks it RESERVED.',
      steps: [
        { no: '1', actor: lang === 'id' ? 'Sistem Backend' : 'Backend System', text: lang === 'id' ? 'Memeriksa slot kosong di seluruh lantai.' : 'Checks open slots across all floors.' },
        { no: '2', actor: lang === 'id' ? 'Algoritma Graf A*' : 'A* Graph Algorithm', text: lang === 'id' ? 'Memilih slot kosong terdekat dari pintu masuk basement.' : 'Picks the open slot closest to the basement entrance.' },
        { no: '3', actor: 'Database', text: lang === 'id' ? 'Mengubah status slot terpilih menjadi DIPESAN agar tidak dipakai kendaraan lain.' : 'Sets the slot to RESERVED so no other car gets it.' },
        { no: '4', actor: lang === 'id' ? 'Terminal Kios' : 'Kiosk Terminal', text: lang === 'id' ? 'Menampilkan peta rute ke slot tujuan.' : 'Shows the route map to the assigned slot.' },
        { no: '5', actor: lang === 'id' ? 'Sistem Gerbang' : 'Gate System', text: lang === 'id' ? 'Membuka palang gerbang masuk.' : 'Opens the entry barrier.' }
      ],
      troubleshooting: lang === 'id'
        ? 'Jika semua slot sudah TERISI atau DIPESAN, palang tetap tertutup dan layar menampilkan "Parkir Penuh".'
        : 'When every slot is OCCUPIED or RESERVED, the barrier stays closed and shows "Parking Full".',
      businessRules: lang === 'id'
        ? 'Slot berstatus DIPESAN memiliki batas waktu perjalanan (Grace Period Reservasi) sebelum otomatis dibatalkan.'
        : 'RESERVED slots expire if the vehicle does not arrive within the travel grace period.'
    },
    {
      id: 'SOP-03',
      title: lang === 'id' ? 'Menampilkan Panduan Rute Denah Visual' : 'Visual Route Map Guidance',
      category: 'NAVIGATION',
      badge: lang === 'id' ? 'Navigasi Kiosk' : 'Kiosk Navigation',
      badgeColor: 'bg-primary/20 text-primary border-primary/40',
      actors: lang === 'id' ? 'Pengendara, Terminal Kios Pengendara' : 'Driver, Driver Kiosk Terminal',
      summary: lang === 'id'
        ? 'Menampilkan arah belokan dan kode slot (misal B1-05) di layar kios tanpa karcis kertas.'
        : 'Shows turn directions and the assigned slot code (e.g., B1-05) on screen without paper tickets.',
      steps: [
        { no: '1', actor: lang === 'id' ? 'Terminal Kios' : 'Kiosk Terminal', text: lang === 'id' ? 'Menampilkan denah basement lengkap dengan nomor slot dan garis rute hijau.' : 'Displays the basement map with slot numbers and a green route line.' },
        { no: '2', actor: lang === 'id' ? 'Pengendara' : 'Driver', text: lang === 'id' ? 'Mencatat atau mengingat kode slot di layar kios.' : 'Notes the assigned slot code on screen.' },
        { no: '3', actor: lang === 'id' ? 'Pengendara' : 'Driver', text: lang === 'id' ? 'Mengemudi menuju basement mengikuti panah rute.' : 'Drives into the basement following the route arrows.' }
      ],
      troubleshooting: lang === 'id'
        ? 'Pengendara dapat melihat papan petunjuk di dalam basement jika lupa nomor slotnya.'
        : 'Drivers can follow overhead signs inside the basement if they forget their slot number.',
      businessRules: lang === 'id'
        ? 'SPCT berjalan tanpa tiket kertas (100% paperless).'
        : 'SPCT runs 100% paperless, with no thermal tickets.'
    },
    {
      id: 'SOP-04',
      title: lang === 'id' ? 'Pemantauan Okupansi Slot via Sensor IoT' : 'Slot Occupancy Monitoring via IoT Sensors',
      category: 'IOT',
      badge: lang === 'id' ? 'Telemetri IoT' : 'IoT Telemetry',
      badgeColor: 'spct-badge-amber',
      actors: lang === 'id' ? 'Sensor Ultrasonik, Broker Telemetri, Web Dashboard' : 'Ultrasonic Sensors, Telemetry Broker, Web Dashboard',
      summary: lang === 'id'
        ? 'Sensor mendeteksi kendaraan di slot dan mencatat waktu tiba untuk menghitung penghematan CO₂.'
        : 'Sensors detect parked vehicles and record arrival time to calculate CO₂ savings.',
      steps: [
        { no: '1', actor: lang === 'id' ? 'Kendaraan' : 'Vehicle', text: lang === 'id' ? 'Masuk dan berhenti di dalam kotak slot tujuan.' : 'Pulls into and stops inside the assigned bay.' },
        { no: '2', actor: lang === 'id' ? 'Sensor IoT' : 'IoT Sensor', text: lang === 'id' ? 'Membaca jarak pantulan stabil (< 50 cm) minimal 4 detik.' : 'Reads a steady reflection (< 50 cm) for at least 4 seconds.' },
        { no: '3', actor: lang === 'id' ? 'Sistem Backend' : 'Backend System', text: lang === 'id' ? 'Mengubah status slot dari DIPESAN menjadi TERISI.' : 'Changes the slot status from RESERVED to OCCUPIED.' },
        { no: '4', actor: lang === 'id' ? 'Kalkulator Eco' : 'Eco Calculator', text: lang === 'id' ? 'Mencatat waktuTibaSlot dan menghitung menitDihemat untuk estimasi reduksi CO₂.' : 'Logs arrival time and calculates minutes saved for CO₂ reduction.' }
      ],
      troubleshooting: lang === 'id'
        ? 'Jika sensor mendeteksi kendaraan pada slot yang belum dipesan, sistem langsung mencatat peringatan anomali.'
        : 'If a vehicle parks in an unreserved slot, the system logs an anomaly alert.',
      businessRules: lang === 'id'
        ? 'Filter jeda 4 detik mencegah pejalan kaki yang lewat memicu status terisi palsu.'
        : 'A 4-second debounce filter stops passersby from triggering false occupancy.'
    },
    {
      id: 'SOP-05',
      title: lang === 'id' ? 'Deteksi Anomali & Peringatan Salah Parkir' : 'Anomaly Detection & Misplacement Alerts',
      category: 'OPS',
      badge: lang === 'id' ? 'Operasional Lapangan' : 'Field Operations',
      badgeColor: 'bg-alert-anomaly/20 text-alert-anomaly border-alert-anomaly/40',
      actors: lang === 'id' ? 'Sistem Backend, Petugas Lapangan' : 'Backend System, Field Officer',
      summary: lang === 'id'
        ? 'Penanganan salah slot parkir, sensor mati, atau status slot yang tidak cocok di basement.'
        : 'Handles misplaced vehicles, offline sensors, and slot status mismatches in the basement.',
      steps: [
        { no: '1', actor: lang === 'id' ? 'Sistem Deteksi' : 'Detection Engine', text: lang === 'id' ? 'Menandai anomali saat slot terisi di luar alokasi.' : 'Flags an anomaly when an unallocated slot becomes occupied.' },
        { no: '2', actor: 'Dashboard', text: lang === 'id' ? 'Menampilkan kartu peringatan merah berkedip di panel Active Alerts.' : 'Shows a flashing red alert card under Active Alerts.' },
        { no: '3', actor: lang === 'id' ? 'Petugas Lapangan' : 'Field Officer', text: lang === 'id' ? 'Membuka Log Anomali lalu memeriksa slot langsung di basement atau lewat Gate Live Feed.' : 'Opens Anomaly Logs and checks the bay in person or via Gate Live Feed.' },
        { no: '4', actor: lang === 'id' ? 'Petugas Lapangan' : 'Field Officer', text: lang === 'id' ? 'Memvalidasi temuan dan mengubah status tiket menjadi SELESAI_DIVALIDASI.' : 'Completes verification and marks the ticket VALIDATED.' }
      ],
      troubleshooting: lang === 'id'
        ? 'Petugas meminta pengemudi memindahkan kendaraan yang salah slot agar tidak mengganggu alur keluar.'
        : 'Officers ask drivers to move misplaced vehicles before they cause exit conflicts.',
      businessRules: lang === 'id'
        ? 'Semua anomali tingkat CRITICAL harus selesai ditangani sebelum shift harian ditutup.'
        : 'All CRITICAL anomalies must be closed before the end of the daily shift.'
    },
    {
      id: 'SOP-06',
      title: lang === 'id' ? 'Menghitung Durasi & Tarif di Gerbang Keluar' : 'Exit Gate Duration & Fee Calculation',
      category: 'EXIT',
      badge: lang === 'id' ? 'Alur Gerbang Keluar' : 'Exit Gate Flow',
      badgeColor: 'bg-eco-success/20 text-eco-success border-eco-success/40',
      actors: lang === 'id' ? 'Pengendara, Kamera ANPR Keluar, Sistem Transaksi' : 'Driver, Exit ANPR Camera, Transaction Engine',
      summary: lang === 'id'
        ? 'Kamera keluar membaca plat nomor, lalu server menghitung durasi parkir dan total tagihan.'
        : 'The exit camera reads the plate and the server calculates parking duration and fee.',
      steps: [
        { no: '1', actor: lang === 'id' ? 'Pengendara' : 'Driver', text: lang === 'id' ? 'Berhenti di depan terminal gerbang keluar.' : 'Stops at the exit gate terminal.' },
        { no: '2', actor: lang === 'id' ? 'Kamera Keluar' : 'Exit Camera', text: lang === 'id' ? 'Memindai plat dan mencocokkannya dengan transaksi aktif di database.' : 'Scans the plate and looks up the active transaction.' },
        { no: '3', actor: lang === 'id' ? 'Sistem Tagihan' : 'Billing Engine', text: lang === 'id' ? 'Menghitung durasiTotalMenit = waktuKeluar - waktuMasuk.' : 'Computes total minutes = exitTime - entryTime.' },
        { no: '4', actor: lang === 'id' ? 'Aturan Bisnis' : 'Business Rules', text: lang === 'id' ? 'Jika durasi ≤ 10 menit (Grace Period Drop-Off), biaya Rp 0 (GRATIS).' : 'If duration ≤ 10 minutes (Grace Period), the fee is Rp 0 (FREE).' },
        { no: '5', actor: lang === 'id' ? 'Layar Kiosk' : 'Kiosk Screen', text: lang === 'id' ? 'Menampilkan rincian durasi dan pembayaran digital QRIS.' : 'Shows the time breakdown and QRIS checkout.' }
      ],
      troubleshooting: lang === 'id'
        ? 'Jika transaksi masuk tidak ditemukan karena plat sebelumnya gagal terbaca, sistem memanggil petugas pos keluar.'
        : 'If no entry record is found, the terminal alerts the exit booth attendant for manual check.',
      businessRules: lang === 'id'
        ? 'Tarif resmi: ≤ 10 mnt Rp 0, ≤ 8 jam flat Rp 5.000, jam ke 9–12 +Rp 2.000/jam, > 12 jam maksimal Rp 10.000.'
        : 'Tariff rates: ≤ 10m Rp 0, ≤ 8h flat Rp 5,000, hours 9–12 +Rp 2,000/hr, > 12h capped at Rp 10,000.'
    },
    {
      id: 'SOP-07',
      title: lang === 'id' ? 'Pembayaran Nirkontak (Cashless)' : 'Contactless Cashless Payment',
      category: 'EXIT',
      badge: lang === 'id' ? 'Pembayaran Digital' : 'Digital Payment',
      badgeColor: 'bg-system-info/20 text-system-info border-system-info/40',
      actors: lang === 'id' ? 'Pengendara, Kios Gerbang Keluar, Payment Gateway' : 'Driver, Exit Kiosk, Payment Gateway',
      summary: lang === 'id'
        ? 'Pembayaran non-tunai lewat scan QRIS atau tap kartu E-Toll di gerbang keluar.'
        : 'Cashless checkout via QRIS scan or E-Toll card tap at the exit kiosk.',
      steps: [
        { no: '1', actor: lang === 'id' ? 'Pengendara' : 'Driver', text: lang === 'id' ? 'Memilih metode bayar (QRIS atau E-Toll) di layar kios.' : 'Picks a payment method (QRIS or E-Toll) on screen.' },
        { no: '2', actor: lang === 'id' ? 'Pengendara' : 'Driver', text: lang === 'id' ? 'Memindai kode QRIS dari aplikasi mobile banking atau e-wallet.' : 'Scans the QRIS code with a mobile banking or e-wallet app.' },
        { no: '3', actor: 'Payment Gateway', text: lang === 'id' ? 'Mengirim konfirmasi pelunasan ke server.' : 'Sends payment confirmation to the server.' },
        { no: '4', actor: lang === 'id' ? 'Sistem Backend' : 'Backend System', text: lang === 'id' ? 'Mengubah status pembayaran menjadi LUNAS dan mengosongkan slot asal.' : 'Marks the bill PAID and frees the parking slot.' }
      ],
      troubleshooting: lang === 'id'
        ? 'Jika koneksi internet terminal terputus, pembayaran dialihkan ke pos petugas.'
        : 'If the kiosk loses internet, payment moves to the attendant booth.',
      businessRules: lang === 'id'
        ? 'Gerbang otomatis hanya menerima pembayaran non-tunai agar antrean keluar tetap lancar.'
        : 'Automated gates take cashless payments only to keep exit lanes moving.'
    },
    {
      id: 'SOP-08',
      title: lang === 'id' ? 'Pembukaan Palang Gerbang Keluar' : 'Exit Barrier Gate Opening',
      category: 'EXIT',
      badge: lang === 'id' ? 'Otomasi Palang' : 'Barrier Automation',
      badgeColor: 'bg-eco-success/20 text-eco-success border-eco-success/40',
      actors: lang === 'id' ? 'Sistem Gerbang Keluar, Pengendara' : 'Exit Gate System, Driver',
      summary: lang === 'id'
        ? 'Palang terbuka begitu status pembayaran tercatat LUNAS.'
        : 'The barrier opens as soon as payment is marked PAID.',
      steps: [
        { no: '1', actor: lang === 'id' ? 'Sistem Gerbang' : 'Gate System', text: lang === 'id' ? 'Memastikan transaksi berstatus LUNAS atau GRACE_PERIOD.' : 'Checks that the ticket is PAID or GRACE_PERIOD_FREE.' },
        { no: '2', actor: lang === 'id' ? 'Motor Servo Palang' : 'Gate Servo Motor', text: lang === 'id' ? 'Mengangkat palang pintu gerbang keluar.' : 'Raises the exit barrier arm.' },
        { no: '3', actor: lang === 'id' ? 'Pengendara' : 'Driver', text: lang === 'id' ? 'Keluar dari area parkir.' : 'Drives out of the parking area.' },
        { no: '4', actor: lang === 'id' ? 'Sensor Loop Keluar' : 'Exit Loop Sensor', text: lang === 'id' ? 'Mendeteksi kendaraan sudah lewat lalu menurunkan palang kembali.' : 'Detects the vehicle has cleared and lowers the arm.' }
      ],
      troubleshooting: lang === 'id'
        ? 'Tersedia tombol buka manual (bypass) untuk keadaan darurat atau evakuasi.'
        : 'A manual bypass switch is available for emergencies or evacuations.',
      businessRules: lang === 'id'
        ? 'Palang tetap tertutup selama tagihan belum lunas.'
        : 'The barrier stays closed until the bill is settled.'
    },
    {
      id: 'SOP-09',
      title: lang === 'id' ? 'Pemantauan Operasional (Command Center)' : 'Live Operations Monitoring (Command Center)',
      category: 'OPS',
      badge: lang === 'id' ? 'Petugas Lapangan' : 'Field Officer',
      badgeColor: 'bg-primary/20 text-primary border-primary/40',
      actors: lang === 'id' ? 'Petugas Lapangan, Web Dashboard' : 'Field Officer, Web Dashboard',
      summary: lang === 'id'
        ? 'Dashboard untuk memantau peta slot, 4 kamera ANPR, dan status sensor ultrasonik.'
        : 'Dashboard for tracking the slot map, 4 ANPR cameras, and ultrasonic sensors.',
      steps: [
        { no: '1', actor: lang === 'id' ? 'Petugas' : 'Officer', text: lang === 'id' ? 'Masuk menggunakan akun PETUGAS_LAPANGAN.' : 'Signs in with a PETUGAS_LAPANGAN account.' },
        { no: '2', actor: 'Dashboard', text: lang === 'id' ? 'Menampilkan peta slot dengan indikator warna (Hijau, Kuning, Merah).' : 'Shows the live slot map with color indicators.' },
        { no: '3', actor: 'Live Gate Monitor', text: lang === 'id' ? 'Menampilkan 4 kamera gerbang (Masuk/Keluar Mobil dan Motor).' : 'Shows 4 gate camera feeds (Car and Motorcycle Entry/Exit).' },
        { no: '4', actor: 'Hardware Strip', text: lang === 'id' ? 'Menampilkan status aktif/mati tiap sensor ultrasonik.' : 'Shows online/offline status for each ultrasonic sensor.' }
      ],
      troubleshooting: lang === 'id'
        ? 'Data dashboard diperbarui berkala tanpa perlu refresh browser (F5).'
        : 'Dashboard data refreshes on its own without reloading the page.',
      businessRules: lang === 'id'
        ? 'Petugas lapangan hanya mengakses pantauan operasional; laporan finansial khusus untuk manajemen.'
        : 'Field officers access operational views only; financial reports are restricted to management.'
    },
    {
      id: 'SOP-10',
      title: lang === 'id' ? 'Analitik Bisnis & Ekspor Laporan (PDF/Excel)' : 'Business Analytics & Report Export (PDF/Excel)',
      category: 'MGMT',
      badge: lang === 'id' ? 'Manajemen RS' : 'Hospital Management',
      badgeColor: 'spct-badge-cyan',
      actors: lang === 'id' ? 'Manajemen RS / Direksi, Web Dashboard' : 'Hospital Management / Executives, Web Dashboard',
      summary: lang === 'id'
        ? 'Rekap pendapatan, tren okupansi, penghematan CO₂, dan ekspor dokumen.'
        : 'Revenue totals, occupancy trends, CO₂ savings, and document exports.',
      steps: [
        { no: '1', actor: lang === 'id' ? 'Manajemen' : 'Manager', text: lang === 'id' ? 'Masuk menggunakan akun Manajemen RS atau Admin.' : 'Signs in with a Hospital Management or Admin account.' },
        { no: '2', actor: lang === 'id' ? 'Dashboard Manajemen' : 'Management Dashboard', text: lang === 'id' ? 'Melihat pendapatan, jumlah kendaraan, dan penghematan CO₂.' : 'Checks revenue, vehicle count, and CO₂ savings.' },
        { no: '3', actor: lang === 'id' ? 'Menu Laporan' : 'Reports Menu', text: lang === 'id' ? 'Memilih tanggal dan jenis laporan (Finansial, Operasional, Lingkungan, Komprehensif).' : 'Picks the date range and report type (Financial, Operational, Environmental, Comprehensive).' },
        { no: '4', actor: lang === 'id' ? 'Tombol Unduh' : 'Export Buttons', text: lang === 'id' ? 'Klik "Ekspor PDF" untuk laporan bergrafik atau "Ekspor XLSX" untuk file Excel.' : 'Clicks "Export PDF" for a formatted report or "Export XLSX" for Excel.' }
      ],
      troubleshooting: lang === 'id'
        ? 'Jika unduhan gagal, periksa apakah server Spring Boot (port 8081) dan PostgreSQL sedang aktif.'
        : 'If export fails, check that the Spring Boot server (port 8081) and PostgreSQL are running.',
      businessRules: lang === 'id'
        ? 'Setiap unduhan laporan dicatat di tabel log_audit_laporan.'
        : 'Every report download is logged in log_audit_laporan.'
    }
  ];

  // Memfilter daftar prosedur berdasarkan kategori yang aktif dan kata kunci pencarian
  const filteredList = panduanList.filter((item) => {
    // Evaluasi kecocokan kategori tab
    const matchesCategory =
      activeCategory === 'ALL' ? true :
      activeCategory === 'ENTRY' ? item.category === 'ENTRY' :
      activeCategory === 'EXIT' ? item.category === 'EXIT' :
      activeCategory === 'OPS' ? (item.category === 'OPS' || item.category === 'IOT' || item.category === 'NAVIGATION') :
      activeCategory === 'MGMT' ? item.category === 'MGMT' : true;

    // Evaluasi kecocokan teks pencarian pada ID, judul, ringkasan, atau aktor
    const matchesSearch =
      item.id.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.summary.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.actors.toLowerCase().includes(searchQuery.toLowerCase());

    // Mengembalikan true jika kedua kriteria terpenuhi
    return matchesCategory && matchesSearch;
  });

  // Mengembalikan elemen JSX antarmuka pusat bantuan dan SOP
  return (
    // Membungkus halaman dengan kerangka AppLayout dengan breadcrumb terlokalisasi
    <AppLayout breadcrumb={t('topbar.systemGuide', 'Pusat Bantuan & SOP')} status={t('topbar.systemHealthy', 'Sistem Normal')}>
      {/* Wadah isi utama halaman konsisten dengan seluruh halaman sistem */}
      <div className="p-6 bg-background min-h-full flex flex-col gap-5">

        {/* Header Halaman Standar Modul Panduan SOP */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-outline-variant/50">
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold text-on-surface tracking-tight leading-tight">
              {t('guide.title', 'Panduan Pengoperasian Sistem (SOP)')}
            </h1>
            <p className="text-[13px] text-on-surface-variant mt-1">
              {t('guide.subtitle', 'Alur operasional dan prosedur kerja Sistem Parkir Cerdas Terintegrasi IoT.')}
            </p>
          </div>

          {/* Lencana penanda standar dokumen SOP */}
          <div className="inline-flex items-center gap-2 h-9 bg-surface-container px-3.5 rounded-lg border border-outline-variant/50 shrink-0">
            <ShieldCheck className="w-4 h-4 text-emerald-500" strokeWidth={1.9} aria-hidden="true" />
            <span className="font-mono text-xs font-medium text-on-surface-variant">
              {t('guide.docStdValue', 'SOP Resmi SPCT IoT')}
            </span>
          </div>
        </div>

        {/* Panel filter kategori dan kotak input pencarian */}
        <div className="dashboard-card flex flex-col md:flex-row justify-between items-center gap-3 p-3 rounded-xl border">
          {/* Tab penyaring kelompok alur */}
          <div className="flex flex-wrap gap-1 w-full md:w-auto">
            {[
              { id: 'ALL', label: t('guide.catAll', 'Semua Prosedur (10)'), Icon: ListChecks },
              { id: 'ENTRY', label: t('guide.catEntry', 'Gerbang Masuk'), Icon: LogIn },
              { id: 'EXIT', label: t('guide.catExit', 'Gerbang Keluar'), Icon: LogOut },
              { id: 'OPS', label: t('guide.catOps', 'Operasional Lapangan & IoT'), Icon: Radio },
              { id: 'MGMT', label: t('guide.catMgmt', 'Manajemen & Analitik'), Icon: BarChart3 }
            ].map(cat => {
              const CatIcon = cat.Icon;
              return (
                <button
                  type="button"
                  key={cat.id}
                  onClick={() => setActiveCategory(cat.id)}
                  className={`h-8 px-3 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer ${
                    activeCategory === cat.id
                      ? 'spct-seg-active border font-semibold'
                      : 'border border-transparent bg-surface-container/60 text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface'
                  }`}
                >
                  <CatIcon className="w-3.5 h-3.5" strokeWidth={1.85} aria-hidden="true" />
                  <span>{cat.label}</span>
                </button>
              );
            })}
          </div>

          {/* Kotak pencarian interaktif */}
          <div className="relative w-full md:w-72">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-text-muted pointer-events-none" strokeWidth={1.85} aria-hidden="true" />
            <input
              type="text"
              placeholder={t('guide.searchPlaceholder', 'Cari prosedur atau kata kunci...')}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-surface-container-lowest border border-outline rounded-lg pl-9 pr-3 py-1.5 text-xs text-on-surface font-mono outline-none focus:border-primary"
            />
          </div>
        </div>

        {/* Daftar kartu narasi use case dengan mode akordion */}
        <div className="flex flex-col gap-4">
          {/* Looping untuk menampilkan setiap use case */}
          {filteredList.map((item) => {
            const isExpanded = expandedId === item.id;
            return (
              <div
                key={item.id}
                className={`rounded-2xl border transition-all duration-200 overflow-hidden ${
                  isExpanded
                    ? 'bg-surface-container-low border-primary/60 shadow-lg'
                    : 'bg-surface-container-lowest border-surface-container hover:border-surface-variant'
                }`}
              >
                {/* Header kartu akordion (dapat diklik untuk toggle ekspansi) */}
                <div
                  onClick={() => setExpandedId(isExpanded ? null : item.id)}
                  className="p-5 flex flex-col md:flex-row justify-between items-start md:items-center gap-3 cursor-pointer select-none"
                >
                  <div className="flex items-center gap-3 flex-1">
                    <span className="px-2.5 py-1 rounded-md text-xs font-mono font-bold bg-surface-container-highest border border-outline-variant text-primary">
                      {item.id}
                    </span>
                    <div>
                      <h2 className="text-base font-bold text-on-surface">{item.title}</h2>
                      <p className="text-xs text-text-muted font-mono mt-0.5">{item.summary}</p>
                    </div>
                  </div>

                  {/* Lencana status dan ikon panah dropdown */}
                  <div className="flex items-center gap-3 self-end md:self-center">
                    <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-mono border ${item.badgeColor}`}>
                      {item.badge}
                    </span>
                    <ChevronDown
                      className={`w-[18px] h-[18px] transition-transform duration-200 text-on-surface-variant ${
                        isExpanded ? 'rotate-180 text-primary' : ''
                      }`}
                      strokeWidth={1.85}
                      aria-hidden="true"
                    />
                  </div>
                </div>

                {/* Konten detail langkah saat kartu akordion dibuka */}
                {isExpanded && (
                  <div className="px-5 pb-6 border-t border-surface-container pt-5 space-y-6">

                    {/* Metadata aktor yang terlibat */}
                    <div className="p-3 rounded-xl bg-surface-container border border-surface-variant flex items-center gap-2 text-xs font-mono">
                      <Users className="w-4 h-4 text-primary shrink-0" strokeWidth={1.85} aria-hidden="true" />
                      <span className="text-on-surface-variant">{t('guide.actorsLabel', 'Aktor yang Terlibat:')}</span>
                      <span className="text-on-surface font-semibold">{item.actors}</span>
                    </div>

                    {/* Daftar langkah alur kerja standar (Step-by-step) */}
                    <div>
                      <h3 className="text-xs font-bold font-mono text-on-surface uppercase tracking-wider mb-3 flex items-center gap-1.5">
                        <ListOrdered className="w-4 h-4 text-eco-success shrink-0" strokeWidth={1.85} aria-hidden="true" />
                        {t('guide.stepsLabel', 'Alur Prosedur Standar:')}
                      </h3>
                      <div className="grid grid-cols-1 gap-2">
                        {item.steps.map((step) => (
                          <div
                            key={step.no}
                            className="flex items-start gap-3 p-3 rounded-xl bg-surface-container border border-surface-variant text-xs"
                          >
                            <span className="w-5 h-5 rounded-full bg-primary/20 text-primary font-mono font-bold flex items-center justify-center shrink-0 mt-0.5">
                              {step.no}
                            </span>
                            <div className="flex-1 font-mono">
                              <span className="text-primary font-semibold mr-2">[{step.actor}]</span>
                              <span className="text-on-surface">{step.text}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Informasi solusi troubleshooting dan kepatuhan aturan bisnis */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {/* Kotak penanganan kendala (Troubleshooting) */}
                      <div className="p-4 rounded-xl bg-alert-anomaly/10 border border-alert-anomaly/30 space-y-1.5">
                        <div className="flex items-center gap-2 text-alert-anomaly font-bold text-xs font-mono">
                          <HelpCircle className="w-4 h-4 shrink-0" strokeWidth={1.85} aria-hidden="true" />
                          {t('guide.troubleshootingLabel', 'Solusi Kendala & Alur Alternatif:')}
                        </div>
                        <p className="text-xs text-on-surface font-mono leading-relaxed">
                          {item.troubleshooting}
                        </p>
                      </div>

                      {/* Kotak aturan bisnis (Business Rules) */}
                      <div className="p-4 rounded-xl bg-surface-container border border-surface-variant space-y-1.5">
                        <div className="flex items-center gap-2 text-system-info font-bold text-xs font-mono">
                          <Scale className="w-4 h-4 shrink-0" strokeWidth={1.85} aria-hidden="true" />
                          {t('guide.businessRulesLabel', 'Aturan Bisnis & Kepatuhan:')}
                        </div>
                        <p className="text-xs text-on-surface font-mono leading-relaxed">
                          {item.businessRules}
                        </p>
                      </div>
                    </div>

                  </div>
                )}
              </div>
            );
          })}

          {/* Kondisi saat tidak ada use case yang cocok dengan pencarian */}
          {filteredList.length === 0 && (
            <div className="p-12 text-center bg-surface-container-low rounded-2xl border border-surface-container">
              <SearchX className="w-11 h-11 text-text-muted mx-auto mb-2.5" strokeWidth={1.6} aria-hidden="true" />
              <p className="text-sm font-mono text-on-surface-variant">{t('guide.emptySearch', 'Tidak ada prosedur yang cocok dengan kata kunci "{query}".', { query: searchQuery })}</p>
            </div>
          )}
        </div>

      </div>
    </AppLayout>
  );
}
