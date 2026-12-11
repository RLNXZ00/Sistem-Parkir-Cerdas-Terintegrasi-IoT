// =================================================================================================
// [MODUL ANTARMUKA: MANAJER / ADMIN — LAPORAN ANALITIK] — Rute: /reports
// Catatan Pengubahan Teks UI:
//   Label tampilan halaman ini merujuk pada kunci `'reports.*'` di `src/i18n/translations.js`.
// =================================================================================================
// Import hook useState dan useEffect dari pustaka react untuk state dan siklus hidup komponen
import { useState, useEffect } from 'react';
// Import komponen AppLayout sebagai kerangka tata letak antarmuka aplikasi
import AppLayout from '../components/AppLayout';
// Import hook useLanguage dari konteks bahasa untuk internasionalisasi label dan teks
import { useLanguage } from '../context/LanguageContext';
// Import hook useNotification dari konteks notifikasi untuk memicu pembaruan notifikasi lonceng pasca ekspor laporan
import { useNotification } from '../context/NotificationContext';
// Import ikon SVG standar Figma dari pustaka lucide-react
import {
  AlertCircle,
  Banknote,
  CheckCircle2,
  ChevronDown,
  FileSpreadsheet,
  FileText,
  FolderX,
  Leaf,
  Loader2,
  Play,
  Radio,
  RefreshCw,
  ShieldCheck,
  Table2,
  X,
} from 'lucide-react';
// Import fungsi helper penerjemahan enum, status, dan log dinamis untuk tabel pratinjau laporan dan audit trail
import {
  translateLogEventType,
  translateLogDetail,
  translateResolutionStatus,
  translateVehicleType,
  translateAnomalyCategory,
  translateReportType,
  translateReportKpiLabel,
  translateDurationText,
} from '../i18n/i18nHelpers';

// Gunakan proxy relative path saat berjalan di HTTPS (Vite proxy /api -> localhost:8081) agar bebas Mixed Content
const API_BASE = typeof window !== 'undefined' && window.location.protocol === 'https:'
  ? ''
  : 'http://localhost:8081';

// Deklarasi fungsi komponen publik ReportsPage untuk pelaporan analitik, pratinjau, dan ekspor dokumen resmi
export default function ReportsPage() {
  // Mengambil fungsi penerjemah t dan kode bahasa aktif lang dari context LanguageContext
  const { t, lang } = useLanguage();
  // Mengambil fungsi penyegar riwayat notifikasi ekspor laporan manajer dari NotificationContext
  const { refreshManagerNotifications } = useNotification();

  // Daftar opsi jenis laporan resmi modul pelaporan
  const REPORT_TYPES = [
    { value: 'finansial', label: t('reports.typeFinancial', 'Laporan Finansial') }, // Laporan transaksi dan pendapatan
    { value: 'operasional', label: t('reports.typeOperational', 'Laporan Operasional & Okupansi') }, // Laporan log telemetri dan anomali
    { value: 'lingkungan', label: t('reports.typeEnvironmental', 'Laporan Lingkungan (Eco-Metric)') }, // Laporan reduksi karbon CO2 dan waktu
    { value: 'komprehensif', label: t('reports.typeComprehensive', 'Laporan Komprehensif (Master)') }, // Laporan rekapitulasi komprehensif master
  ];
  // Inisialisasi state reportType bertipe string dengan nilai bawaan 'finansial'
  const [reportType, setReportType] = useState('finansial');
  // Inisialisasi state startDate bertipe string dengan tanggal awal bulan berjalan
  const [startDate, setStartDate] = useState(() => {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    return `${year}-${month}-01`;
  });
  // Inisialisasi state endDate bertipe string dengan tanggal hari ini
  const [endDate, setEndDate] = useState(() => {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  });
  // Inisialisasi state loading bertipe boolean untuk memantau status pengambilan pratinjau laporan
  const [loading, setLoading] = useState(false);
  // Inisialisasi state errorMsg bertipe string atau null untuk menyimpan pesan galat validasi parameter
  const [errorMsg, setErrorMsg] = useState(null);
  // Inisialisasi state reportData bertipe objek atau null untuk menyimpan data respons laporan backend
  const [reportData, setReportData] = useState(null);
  // Inisialisasi state komprehensifTab bertipe string dengan nilai awal 'finansial' untuk sub-tab laporan master
  const [komprehensifTab, setKomprehensifTab] = useState('finansial');
  // Inisialisasi state downloadingPdf bertipe boolean untuk status proses unduh berkas PDF
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  // Inisialisasi state downloadingXlsx bertipe boolean untuk status proses unduh berkas Excel
  const [downloadingXlsx, setDownloadingXlsx] = useState(false);
  // Inisialisasi state auditLogs bertipe array kosong untuk daftar riwayat penarikan dokumen
  const [auditLogs, setAuditLogs] = useState([]);
  // Inisialisasi state loadingAudit bertipe boolean untuk pemantauan data audit trail
  const [loadingAudit, setLoadingAudit] = useState(false);

  // Deklarasi fungsi asinkron fetchAuditLogs untuk mengambil riwayat penarikan dokumen (Audit Trail)
  const fetchAuditLogs = async () => {
    try {
      // Mengaktifkan status loading audit
      setLoadingAudit(true);
      // Mengirimkan permintaan HTTP GET ke endpoint audit laporan backend
      const res = await fetch(`${API_BASE}/api/laporan/audit`);
      // Jika respons berhasil, perbarui state auditLogs
      if (res.ok) {
        const data = await res.json();
        setAuditLogs(data);
      }
    } catch (err) {
      // Menampilkan log galat audit ke konsol
      console.error('Error fetching audit logs:', err);
    } finally {
      // Mematikan status loading audit
      setLoadingAudit(false);
    }
  };

  // Deklarasi fungsi asinkron handleExportPdf untuk mengunduh dokumen resmi format PDF
  const handleExportPdf = async () => {
    // Jika data laporan belum tersedia, batalkan eksekusi
    if (!reportData) return;
    try {
      // Mengaktifkan indikator proses pengunduhan PDF
      setDownloadingPdf(true);
      // Membentuk URL permintaan unduhan PDF dengan query parameter yang telah di-encode
      const url = `${API_BASE}/api/laporan/unduh?format=pdf&jenis=${encodeURIComponent(reportType)}&dari=${encodeURIComponent(startDate)}&sampai=${encodeURIComponent(endDate)}`;

      // Mengirimkan permintaan HTTP fetch untuk mendapatkan berkas biner PDF
      const response = await fetch(url);
      // Jika respons tidak sukses, lempar pesan galat
      if (!response.ok) {
        throw new Error(lang === 'en' ? `Failed to download PDF document (HTTP ${response.status})` : `Gagal mengunduh dokumen PDF (HTTP ${response.status})`);
      }

      // Mengubah respons biner menjadi objek Blob
      const blob = await response.blob();
      // Membuat URL sementara dari Blob
      const blobUrl = window.URL.createObjectURL(blob);
      // Membuat elemen tautan HTML <a> secara dinamis
      const link = document.createElement('a');
      link.href = blobUrl;
      // Menentukan nama berkas unduhan PDF
      const namaFile = `Laporan_${reportType.charAt(0).toUpperCase() + reportType.slice(1)}_${startDate}_sd_${endDate}.pdf`;
      link.setAttribute('download', namaFile);
      // Menyisipkan elemen tautan ke dalam DOM body
      document.body.appendChild(link);
      // Memicu klik otomatis pada elemen tautan untuk memulai unduhan
      link.click();
      // Menghapus elemen tautan dari DOM
      document.body.removeChild(link);
      // Mencabut URL sementara Blob untuk membebaskan alokasi memori browser
      window.URL.revokeObjectURL(blobUrl);

      // Memperbarui rekam jejak audit unduhan terbaru
      fetchAuditLogs();
      // Memicu penyegaran langsung lonceng notifikasi manajer dengan catatan ekspor PDF baru
      refreshManagerNotifications();
    } catch (err) {
      // Menampilkan log kesalahan ke konsol
      console.error('Error downloading PDF:', err);
      // Menampilkan pesan galat di antarmuka pengguna
      setErrorMsg((lang === 'en' ? 'Failed to download PDF document: ' : 'Gagal mengunduh dokumen PDF: ') + err.message);
    } finally {
      // Mematikan status loading unduh PDF
      setDownloadingPdf(false);
    }
  };

  // Deklarasi fungsi asinkron handleExportXlsx untuk mengunduh dokumen resmi spreadsheet format Excel (.xlsx)
  const handleExportXlsx = async () => {
    // Jika data laporan belum tersedia, batalkan eksekusi
    if (!reportData) return;
    try {
      // Mengaktifkan indikator proses pengunduhan Excel
      setDownloadingXlsx(true);
      // Membentuk URL permintaan unduhan XLSX dengan query parameter ter-encode
      const url = `${API_BASE}/api/laporan/unduh?format=xlsx&jenis=${encodeURIComponent(reportType)}&dari=${encodeURIComponent(startDate)}&sampai=${encodeURIComponent(endDate)}`;

      // Mengirimkan permintaan HTTP fetch untuk mengambil berkas biner Excel
      const response = await fetch(url);
      // Jika respons gagal, lempar galat
      if (!response.ok) {
        throw new Error(lang === 'en' ? `Failed to download Excel document (HTTP ${response.status})` : `Gagal mengunduh dokumen Excel (HTTP ${response.status})`);
      }

      // Mengubah respons ke format Blob
      const blob = await response.blob();
      // Membuat URL objek sementara
      const blobUrl = window.URL.createObjectURL(blob);
      // Membuat elemen tautan <a>
      const link = document.createElement('a');
      link.href = blobUrl;
      // Menentukan nama berkas spreadsheet Excel
      const namaFile = `Laporan_${reportType.charAt(0).toUpperCase() + reportType.slice(1)}_${startDate}_sd_${endDate}.xlsx`;
      link.setAttribute('download', namaFile);
      // Memasang elemen ke DOM
      document.body.appendChild(link);
      // Memicu unduhan berkas
      link.click();
      // Menghapus elemen dari DOM
      document.body.removeChild(link);
      // Membersihkan alokasi memori URL objek Blob
      window.URL.revokeObjectURL(blobUrl);

      // Memperbarui rekam jejak audit unduhan
      fetchAuditLogs();
      // Memicu penyegaran langsung lonceng notifikasi manajer dengan catatan ekspor Excel baru
      refreshManagerNotifications();
    } catch (err) {
      // Menampilkan galat ke konsol
      console.error('Error downloading Excel:', err);
      // Menampilkan pesan kegagalan ke antarmuka
      setErrorMsg((lang === 'en' ? 'Failed to download Excel document: ' : 'Gagal mengunduh dokumen Excel: ') + err.message);
    } finally {
      // Mematikan status loading unduh Excel
      setDownloadingXlsx(false);
    }
  };

  // Deklarasi fungsi asinkron fetchReport untuk memvalidasi parameter dan mengambil pratinjau data laporan dari backend
  const fetchReport = async (jenis, dari, sampai) => {
    // Validasi parameter: memastikan tanggal mulai dan akhir telah terisi
    if (!dari || !sampai) {
      setErrorMsg(lang === 'en' ? 'Invalid date input: Both start date and end date must be selected.' : 'Input tanggal salah: Tanggal mulai dan tanggal akhir wajib dipilih.');
      return;
    }
    // Validasi kronologi: tanggal mulai tidak boleh melebihi tanggal akhir
    if (dari > sampai) {
      setErrorMsg(lang === 'en' ? 'Invalid date input: Start date cannot be later than end date.' : 'Input tanggal salah: Tanggal mulai tidak boleh lebih besar dari tanggal akhir.');
      return;
    }

    // Validasi masa depan: tanggal mulai tidak boleh melebihi hari ini
    const todayStr = new Date().toISOString().split('T')[0];
    if (dari > todayStr) {
      setErrorMsg(lang === 'en' ? 'Invalid date input: Start date cannot be in the future.' : 'Input tanggal salah: Tanggal mulai tidak boleh berada di masa depan.');
      return;
    }

    // Mereset pesan galat menjadi null
    setErrorMsg(null);
    // Mengaktifkan status pemuatan data
    setLoading(true);

    try {
      // Mengirimkan permintaan HTTP GET ke endpoint pratinjau laporan
      const response = await fetch(
        `${API_BASE}/api/laporan/preview?jenis=${encodeURIComponent(jenis)}&dari=${encodeURIComponent(dari)}&sampai=${encodeURIComponent(sampai)}`
      );

      // Jika respons tidak berhasil (non-2xx)
      if (!response.ok) {
        const errorJson = await response.json().catch(() => null);
        const pesan = errorJson?.message || (lang === 'en' ? `Failed to load report (HTTP ${response.status}). Please retry.` : `Gagal memuat laporan (HTTP ${response.status}). Silakan ulangi.`);
        setErrorMsg(pesan);
        setReportData(null);
        return;
      }

      // Mengurai data respons JSON laporan
      const data = await response.json();
      // Menyimpan data laporan ke dalam state reportData
      setReportData(data);
    } catch (err) {
      // Menampilkan pesan kesalahan koneksi server ke konsol
      console.error('Error fetching report:', err);
      setErrorMsg(lang === 'en' ? 'Failed to connect to SPCT backend server. Please ensure the backend service is running.' : 'Gagal terhubung ke server backend SPCT. Pastikan server backend sedang aktif.');
      setReportData(null);
    } finally {
      // Mematikan status loading
      setLoading(false);
    }
  };

  // Hook useEffect untuk memuat data awal laporan dan audit log saat pertama kali komponen dirender
  useEffect(() => {
    fetchReport(reportType, startDate, endDate);
    fetchAuditLogs();
  }, []);

  // Deklarasi fungsi penanganan tombol submit pemicu pembuatan laporan
  const handleGenerate = (e) => {
    // Mencegah submit standar form
    e.preventDefault();
    // Memanggil pemuatan laporan dengan parameter terbaru
    fetchReport(reportType, startDate, endDate);
  };

  // Deklarasi fungsi pembantu getKpiColor untuk menentukan kelas warna kartu ringkasan KPI
  const getKpiColor = (warna) => {
    switch (warna) {
      case 'eco-success':
        return 'text-emerald-500'; // Warna hijau ekologis nyaman untuk mode gelap & terang
      case 'alert-anomaly':
        return 'text-rose-500'; // Warna aksen anomali yang tegas namun tidak menyilaukan
      case 'secondary':
        return 'text-sky-500'; // Warna sekunder biru tenang
      case 'primary':
      default:
        return 'text-on-surface'; // Warna kontras netral utama
    }
  };

  // Mengembalikan elemen JSX modul laporan analitik dan operasional
  return (
    // Membungkus halaman dengan kerangka AppLayout dan breadcrumb navigasi
    <AppLayout breadcrumb={t('topbar.reports', 'Operational Reports')}>
      {/* Wadah isi utama halaman dengan penataan vertikal */}
      <div className="p-6 bg-background min-h-full flex flex-col gap-6">

        {/* Bagian header judul halaman */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-outline-variant/50">
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold text-on-surface tracking-tight leading-tight">{t('reports.title', 'Operational Reports')}</h1>
            <p className="text-[13px] text-on-surface-variant mt-1">{t('reports.subtitle', 'Penyusunan laporan berkala, pratinjau data, serta ekspor PDF resmi dan Excel.')}</p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="inline-flex items-center gap-2 h-8 px-3 rounded-lg bg-surface-container border border-outline-variant/50 font-mono text-xs text-on-surface-variant">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
              <span>{lang === 'en' ? 'Audit Ready' : 'Siap Ekspor'}</span>
            </span>
          </div>
        </div>

        {/* Banner peringatan jika validasi parameter tanggal gagal */}
        {errorMsg && (
          <div className="bg-rose-500/[0.08] border border-rose-500/35 rounded-xl p-4 flex items-start justify-between gap-3 text-on-surface animate-fadeIn">
            <div className="flex items-center gap-3">
              <AlertCircle className="w-5 h-5 text-rose-500 shrink-0" strokeWidth={1.85} />
              <div>
                <p className="text-xs font-mono font-semibold text-rose-500 uppercase tracking-wider">{t('reports.validationFailed', 'Validasi Parameter Gagal')}</p>
                <p className="text-sm text-on-surface mt-0.5">{errorMsg}</p>
              </div>
            </div>
            {/* Tombol penutup pesan kesalahan */}
            <button
              onClick={() => setErrorMsg(null)}
              className="text-text-muted hover:text-on-surface transition-colors p-1.5 rounded-lg hover:bg-surface-container-high cursor-pointer"
              title={t('common.close', 'Tutup')}
            >
              <X className="w-4 h-4" strokeWidth={1.85} />
            </button>
          </div>
        )}

        {/* Panel formulir pemilihan parameter laporan (Report Generator) */}
        <div className="dashboard-card rounded-xl p-5">
          <div className="flex items-center gap-2.5 mb-5">
            <div className="w-8 h-8 rounded-lg flex items-center justify-center bg-sky-500/12 text-sky-500 border border-sky-500/20 shrink-0">
              <FileText className="w-[17px] h-[17px]" strokeWidth={1.85} />
            </div>
            <h2 className="text-lg font-semibold text-on-surface tracking-tight">{t('reports.reportGenerator', 'Report Generator')}</h2>
          </div>

          <form onSubmit={handleGenerate} className="grid grid-cols-1 md:grid-cols-4 gap-4 items-end">
            {/* Pilihan jenis laporan (Dropdown) */}
            <div className="flex flex-col gap-2 md:col-span-2">
              <label className="font-mono text-xs text-on-surface-variant uppercase tracking-wider">{t('reports.type', 'Jenis Laporan')}</label>
              <div className="relative">
                <select
                  value={reportType}
                  onChange={(e) => setReportType(e.target.value)}
                  className="w-full h-[42px] appearance-none bg-surface-container/90 border border-outline-variant/60 text-on-surface px-3.5 pr-10 rounded-lg focus:outline-none focus:border-emerald-500/70 font-mono text-sm transition-colors cursor-pointer"
                >
                  {REPORT_TYPES.map((r) => (
                    <option key={r.value} value={r.value}>
                      {r.label}
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-4 h-4 absolute right-3.5 top-1/2 -translate-y-1/2 text-on-surface-variant pointer-events-none" strokeWidth={1.85} />
              </div>
            </div>

            {/* Input tanggal batas awal */}
            <div className="flex flex-col gap-2">
              <label className="font-mono text-xs text-on-surface-variant uppercase tracking-wider">{t('reports.startDate', 'Tanggal Mulai')}</label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full h-[42px] bg-surface-container/90 border border-outline-variant/60 text-on-surface px-3.5 rounded-lg focus:outline-none focus:border-emerald-500/70 font-mono text-sm tabular-nums transition-colors cursor-pointer"
              />
            </div>

            {/* Input tanggal batas akhir */}
            <div className="flex flex-col gap-2">
              <label className="font-mono text-xs text-on-surface-variant uppercase tracking-wider">{t('reports.endDate', 'Tanggal Akhir')}</label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full h-[42px] bg-surface-container/90 border border-outline-variant/60 text-on-surface px-3.5 rounded-lg focus:outline-none focus:border-emerald-500/70 font-mono text-sm tabular-nums transition-colors cursor-pointer"
              />
            </div>

            {/* Baris aksi form proporsional rata kanan sesuai standar UI modern */}
            <div className="col-span-1 md:col-span-4 flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-outline-variant/40">
              <span className="text-xs font-mono text-text-muted">
                {lang === 'en'
                  ? 'Select report type and period range to pull structured database records.'
                  : 'Pilih kategori laporan dan rentang tanggal untuk menarik pratinjau data.'}
              </span>
              <button
                type="submit"
                disabled={loading}
                className="spct-btn-primary h-9 px-4 rounded-lg font-semibold text-xs inline-flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
              >
                {loading ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={2} />
                    <span>{t('common.loading', 'Menarik Data dari Database...')}</span>
                  </>
                ) : (
                  <>
                    <Play className="w-3.5 h-3.5 fill-current" strokeWidth={1.85} />
                    <span>{t('reports.btnPreview', 'Generate Report')}</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </div>

        {/* Bagian pratinjau hasil penarikan laporan (Preview) */}
        {reportData && (
          <div className="flex flex-col gap-6 animate-fadeIn">

            {/* Kartu judul metadata laporan dan tombol ekspor resmi */}
            <div className="dashboard-card rounded-xl p-5">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-5 pb-4 border-b border-outline-variant/40">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-lg flex items-center justify-center bg-emerald-500/12 text-emerald-500 border border-emerald-500/20 shrink-0">
                    <CheckCircle2 className="w-[18px] h-[18px]" strokeWidth={1.85} />
                  </div>
                  <div>
                    <div className="flex items-center gap-3">
                      <h2 className="text-lg md:text-xl font-semibold text-on-surface tracking-tight">
                        {lang === 'en'
                          ? (REPORT_TYPES.find(r => r.value === reportData.metadata.jenisLaporan)?.label || reportData.metadata.judulLaporan)
                          : reportData.metadata.judulLaporan}
                      </h2>
                    </div>
                    <p className="text-xs font-mono text-text-muted mt-0.5 tabular-nums">
                      {lang === 'en'
                        ? `Period: ${reportData.metadata.tanggalMulai} to ${reportData.metadata.tanggalAkhir} • Generated: ${reportData.metadata.waktuGenerate} • Total: ${reportData.metadata.totalBaris} Records`
                        : `Periode: ${reportData.metadata.tanggalMulai} s.d. ${reportData.metadata.tanggalAkhir} • Digenerate: ${reportData.metadata.waktuGenerate} • Total: ${reportData.metadata.totalBaris} Data`}
                    </p>
                  </div>
                </div>

                {/* Tombol ekspor dokumen PDF dan spreadsheet Excel */}
                <div className="flex items-center gap-2">
                  {/* Tombol unduh dokumen PDF */}
                  <button
                    onClick={handleExportPdf}
                    disabled={downloadingPdf}
                    title={lang === 'en' ? 'Download Official PDF Report with Header, KPI Summary, and Sign-off Sheet' : 'Unduh Dokumen PDF Resmi ber-kop surat, ringkasan KPI, dan lembar pengesahan'}
                    className="spct-btn-outline-rose inline-flex items-center gap-2 h-9 px-3.5 rounded-lg text-xs font-mono font-medium cursor-pointer disabled:opacity-50"
                  >
                    {downloadingPdf ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={2} />
                        {t('reports.generatingPdf', 'Generating PDF...')}
                      </>
                    ) : (
                      <>
                        <FileText className="w-3.5 h-3.5" strokeWidth={1.85} />
                        {t('reports.btnPdf', 'Export PDF')}
                      </>
                    )}
                  </button>

                  {/* Tombol unduh lembar kerja Excel */}
                  <button
                    onClick={handleExportXlsx}
                    disabled={downloadingXlsx}
                    title={lang === 'en' ? 'Download Official Excel XLSX Spreadsheet Report' : 'Unduh Dokumen Spreadsheet Resmi Excel XLSX'}
                    className="spct-btn-outline-emerald inline-flex items-center gap-2 h-9 px-3.5 rounded-lg text-xs font-mono font-medium cursor-pointer disabled:opacity-50"
                  >
                    {downloadingXlsx ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={2} />
                        {t('reports.generatingXlsx', 'Generating XLSX...')}
                      </>
                    ) : (
                      <>
                        <FileSpreadsheet className="w-3.5 h-3.5" strokeWidth={1.85} />
                        {t('reports.btnExcel', 'Export XLSX')}
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Grid kartu indikator metrik KPI ringkasan */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {reportData.ringkasan.map((kpi, idx) => (
                  <div key={idx} className="bg-surface-container/80 rounded-xl p-4 border border-outline-variant/35 hover:border-outline-variant/60 transition-colors">
                    <p className="text-xs font-mono text-on-surface-variant mb-1.5">{translateReportKpiLabel(kpi.label, lang)}</p>
                    <div className="flex items-baseline gap-1.5">
                      <p className={`text-2xl font-bold font-mono tabular-nums tracking-tight ${getKpiColor(kpi.warna)}`}>
                        {translateDurationText(kpi.nilai, lang)}
                      </p>
                    </div>
                  </div>
                ))}
              </div>

              {/* Tiga pilar sorotan khusus laporan komprehensif master */}
              {reportData.metadata.jenisLaporan === 'komprehensif' && (
                <div className="mt-4 pt-4 border-t border-outline-variant/40 grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div className="bg-surface-container/70 rounded-xl p-3.5 border border-outline-variant/35 flex items-center gap-3">
                    <div className="w-9 h-9 rounded-lg flex items-center justify-center bg-sky-500/12 text-sky-500 border border-sky-500/20 shrink-0">
                      <Banknote className="w-[18px] h-[18px]" strokeWidth={1.85} />
                    </div>
                    <div>
                      <p className="text-[11px] font-mono text-on-surface-variant uppercase">{t('reports.pillar1Title', 'Pilar 1: Finansial')}</p>
                      <p className="text-xs font-semibold text-on-surface mt-0.5">{t('reports.pillar1Desc', 'Rekap Transaksi & Omset Parkir')}</p>
                    </div>
                  </div>
                  <div className="bg-surface-container/70 rounded-xl p-3.5 border border-amber-500/25 flex items-center gap-3">
                    <div className="w-9 h-9 rounded-lg flex items-center justify-center bg-amber-500/12 text-amber-500 border border-amber-500/20 shrink-0">
                      <Radio className="w-[18px] h-[18px]" strokeWidth={1.85} />
                    </div>
                    <div>
                      <p className="text-[11px] font-mono text-on-surface-variant uppercase">{t('reports.pillar2Title', 'Pilar 2: IoT & Okupansi')}</p>
                      <p className="text-xs font-semibold text-on-surface mt-0.5">{t('reports.pillar2Desc', 'Log Node & Resolusi Anomali')}</p>
                    </div>
                  </div>
                  <div className="bg-surface-container/70 rounded-xl p-3.5 border border-emerald-500/25 flex items-center gap-3">
                    <div className="w-9 h-9 rounded-lg flex items-center justify-center bg-emerald-500/12 text-emerald-500 border border-emerald-500/20 shrink-0">
                      <Leaf className="w-[18px] h-[18px]" strokeWidth={1.85} />
                    </div>
                    <div>
                      <p className="text-[11px] font-mono text-on-surface-variant uppercase">{t('reports.pillar3Title', 'Pilar 3: Eco-Metric')}</p>
                      <p className="text-xs font-semibold text-on-surface mt-0.5">{t('reports.pillar3Desc', 'Reduksi Karbon & Waktu Efisien')}</p>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Tampilan pesan bila tidak ada data historis dalam periode terpilih */}
            {reportData.metadata.kosong ? (
              <div className="dashboard-card rounded-xl p-12 text-center flex flex-col items-center justify-center gap-3">
                <div className="w-14 h-14 rounded-2xl bg-surface-container-high border border-outline-variant/40 flex items-center justify-center text-text-muted mb-1">
                  <FolderX className="w-7 h-7" strokeWidth={1.65} />
                </div>
                <h3 className="text-lg font-semibold text-on-surface">{t('reports.emptyTitle', 'Data Kosong Pada Periode Ini')}</h3>
                <p className="text-sm text-text-muted max-w-md">{reportData.metadata.pesanStatus}</p>
              </div>
            ) : (
              /* Tabel rincian data historis sesuai kategori laporan */
              <div className="dashboard-card rounded-xl p-5 flex flex-col gap-4">

                {/* Sub-header tabel dan navigasi tab komprehensif */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg flex items-center justify-center bg-sky-500/12 text-sky-500 border border-sky-500/20 shrink-0">
                      <Table2 className="w-[17px] h-[17px]" strokeWidth={1.85} />
                    </div>
                    <h3 className="text-lg font-semibold text-on-surface tracking-tight">{t('reports.historicalDetails', 'Rincian Data Historis')}</h3>
                  </div>

                  {/* Tab selektor pilar data pada laporan komprehensif */}
                  {reportData.metadata.jenisLaporan === 'komprehensif' && (
                    <div className="flex items-center gap-1 bg-surface-container/80 p-1 rounded-xl border border-outline-variant/40 text-xs font-mono tabular-nums">
                      <button
                        type="button"
                        onClick={() => setKomprehensifTab('finansial')}
                        className={`px-3 py-1.5 rounded-lg transition-colors cursor-pointer font-semibold ${komprehensifTab === 'finansial' ? 'spct-seg-active' : 'text-on-surface-variant hover:text-on-surface'}`}
                      >
                        1. {t('reports.tabFinancial', 'Finansial')} ({reportData.tabelFinansial.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setKomprehensifTab('operasional')}
                        className={`px-3 py-1.5 rounded-lg transition-colors cursor-pointer font-semibold ${komprehensifTab === 'operasional' ? 'spct-seg-active' : 'text-on-surface-variant hover:text-on-surface'}`}
                      >
                        2. {t('reports.tabOperational', 'Operasional')} ({reportData.tabelOperasional.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setKomprehensifTab('lingkungan')}
                        className={`px-3 py-1.5 rounded-lg transition-colors cursor-pointer font-semibold ${komprehensifTab === 'lingkungan' ? 'spct-seg-active' : 'text-on-surface-variant hover:text-on-surface'}`}
                      >
                        3. {t('reports.tabEnvironmental', 'Lingkungan')} ({reportData.tabelLingkungan.length})
                      </button>
                    </div>
                  )}
                </div>

                {/* TABEL 1: RINCIAN LAPORAN FINANSIAL */}
                {(reportData.metadata.jenisLaporan === 'finansial' ||
                  (reportData.metadata.jenisLaporan === 'komprehensif' && komprehensifTab === 'finansial')) && (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-surface-variant text-on-surface-variant font-mono text-xs uppercase tracking-wider">
                          <th className="text-left pb-3 pr-3">No</th>
                          <th className="text-left pb-3 pr-4">{lang === 'en' ? 'Ticket No.' : 'No. Tiket'}</th>
                          <th className="text-left pb-3 pr-4">{lang === 'en' ? 'Plate Number' : 'Plat Nomor'}</th>
                          <th className="text-left pb-3 pr-4">{lang === 'en' ? 'Type' : 'Jenis'}</th>
                          <th className="text-left pb-3 pr-4">{lang === 'en' ? 'Entry Time' : 'Waktu Masuk'}</th>
                          <th className="text-left pb-3 pr-4">{lang === 'en' ? 'Exit Time' : 'Waktu Keluar'}</th>
                          <th className="text-left pb-3 pr-4">{lang === 'en' ? 'Duration' : 'Durasi'}</th>
                          <th className="text-right pb-3 pr-4">{lang === 'en' ? 'Total Fee' : 'Total Biaya'}</th>
                          <th className="text-left pb-3 pr-4">{lang === 'en' ? 'Payment Channel' : 'Kanal Bayar'}</th>
                          <th className="text-center pb-3">Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {reportData.tabelFinansial.map((row) => (
                          <tr key={row.idTransaksi} className="border-b border-surface-container hover:bg-surface-container-high transition-colors">
                            <td className="py-3 pr-3 font-mono text-on-surface-variant text-xs">{row.no}</td>
                            <td className="py-3 pr-4 font-mono text-primary text-xs font-semibold">{row.nomorTiket}</td>
                            <td className="py-3 pr-4 font-mono text-on-surface text-sm font-bold">{row.platNomor}</td>
                            <td className="py-3 pr-4 font-mono text-on-surface-variant text-xs">{translateVehicleType(row.jenisKendaraan, lang)}</td>
                            <td className="py-3 pr-4 font-mono text-on-surface-variant text-xs">{row.waktuMasuk}</td>
                            <td className="py-3 pr-4 font-mono text-on-surface-variant text-xs">{row.waktuKeluar}</td>
                            <td className="py-3 pr-4 font-mono text-on-surface text-xs">{translateDurationText(row.durasiTeks, lang)}</td>
                            <td className="py-3 pr-4 font-mono text-eco-success font-bold text-sm text-right">
                              Rp {Number(row.totalTarif).toLocaleString('id-ID')}
                            </td>
                            <td className="py-3 pr-4 font-mono text-on-surface-variant text-xs">
                              <span className="px-2 py-0.5 rounded bg-surface-container-highest border border-outline-variant/30 text-[11px]">
                                {row.kanalPembayaran}
                              </span>
                            </td>
                            <td className="py-3 text-center">
                              <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-eco-success/20 text-eco-success border border-eco-success/30">
                                {lang === 'en' && row.statusPembayaran === 'LUNAS' ? 'PAID' : row.statusPembayaran}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* TABEL 2: RINCIAN LAPORAN OPERASIONAL & OKUPANSI */}
                {(reportData.metadata.jenisLaporan === 'operasional' ||
                  (reportData.metadata.jenisLaporan === 'komprehensif' && komprehensifTab === 'operasional')) && (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-surface-variant text-on-surface-variant font-mono text-xs uppercase tracking-wider">
                          <th className="text-left pb-3 pr-3">No</th>
                          <th className="text-left pb-3 pr-4">{lang === 'en' ? 'Log ID' : 'ID Log'}</th>
                          <th className="text-left pb-3 pr-4">{lang === 'en' ? 'Incident Time' : 'Waktu Kejadian'}</th>
                          <th className="text-left pb-3 pr-4">Slot / Node</th>
                          <th className="text-left pb-3 pr-4">{lang === 'en' ? 'Event Type' : 'Tipe Kejadian'}</th>
                          <th className="text-left pb-3 pr-4">{lang === 'en' ? 'Anomaly Type' : 'Jenis Anomali'}</th>
                          <th className="text-left pb-3 pr-4">{lang === 'en' ? 'Detail Notes' : 'Catatan Detail'}</th>
                          <th className="text-center pb-3 pr-4">Severity</th>
                          <th className="text-center pb-3">{lang === 'en' ? 'Resolution Status' : 'Status Resolusi'}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {reportData.tabelOperasional.map((row) => (
                          <tr key={row.idLog} className="border-b border-surface-container hover:bg-surface-container-high transition-colors">
                            <td className="py-3 pr-3 font-mono text-on-surface-variant text-xs">{row.no}</td>
                            <td className="py-3 pr-4 font-mono text-primary text-xs font-semibold">{row.idLog}</td>
                            <td className="py-3 pr-4 font-mono text-on-surface-variant text-xs">{row.waktu}</td>
                            <td className="py-3 pr-4 font-mono text-on-surface text-xs font-bold">{String(row.idSlot || '-').replace(/^M(\d+)/, 'B$1')}</td>
                            <td className="py-3 pr-4 font-mono text-on-surface text-xs">{translateLogEventType(row.jenisKejadian, lang)}</td>
                            <td className="py-3 pr-4 font-mono text-on-surface text-xs">
                              <span className="px-2 py-0.5 rounded bg-surface-container-highest border border-outline-variant/30 text-[11px] font-semibold text-primary">
                                {translateAnomalyCategory(row.jenisAnomali, lang)}
                              </span>
                            </td>
                            <td className="py-3 pr-4 text-xs text-text-muted max-w-xs truncate" title={translateLogDetail(row.catatanDetail, lang)}>
                              {translateLogDetail(row.catatanDetail, lang)}
                            </td>
                            <td className="py-3 pr-4 text-center">
                              <span
                                className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold ${
                                  row.tingkatKeparahan === 'CRITICAL'
                                    ? 'bg-alert-anomaly/20 text-alert-anomaly border border-alert-anomaly/30'
                                    : row.tingkatKeparahan === 'WARNING'
                                    ? 'bg-warning-reserved/20 text-warning-reserved border border-warning-reserved/30'
                                    : 'bg-primary/20 text-primary border border-primary/30'
                                }`}
                              >
                                {row.tingkatKeparahan}
                              </span>
                            </td>
                            <td className="py-3 text-center">
                              <span
                                className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold ${
                                  (row.statusResolusi === 'SELESAI_DIVALIDASI' || row.statusResolusi === 'SUDAH_DITANGANI')
                                    ? 'bg-eco-success/20 text-eco-success border border-eco-success/30'
                                    : 'bg-alert-anomaly/20 text-alert-anomaly border border-alert-anomaly/30'
                                }`}
                              >
                                {translateResolutionStatus(row.statusResolusi, lang)}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* TABEL 3: RINCIAN LAPORAN LINGKUNGAN (ECO-METRIC) */}
                {(reportData.metadata.jenisLaporan === 'lingkungan' ||
                  (reportData.metadata.jenisLaporan === 'komprehensif' && komprehensifTab === 'lingkungan')) && (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-surface-variant text-on-surface-variant font-mono text-xs uppercase tracking-wider">
                          <th className="text-left pb-3 pr-3">No</th>
                          <th className="text-left pb-3 pr-4">{lang === 'en' ? 'Plate Number' : 'Plat Nomor'}</th>
                          <th className="text-left pb-3 pr-4">{lang === 'en' ? 'Target Slot' : 'Slot Tujuan'}</th>
                          <th className="text-left pb-3 pr-4">{lang === 'en' ? 'Entry Time' : 'Waktu Masuk'}</th>
                          <th className="text-left pb-3 pr-4">{lang === 'en' ? 'Slot Arrival' : 'Tiba di Slot'}</th>
                          <th className="text-right pb-3 pr-4">{lang === 'en' ? 'Actual Duration' : 'Durasi Nyata'}</th>
                          <th className="text-right pb-3 pr-4">{lang === 'en' ? 'Baseline Time' : 'Waktu Normal'}</th>
                          <th className="text-right pb-3 pr-4">{lang === 'en' ? 'Time Saved' : 'Waktu Dihemat'}</th>
                          <th className="text-right pb-3">{lang === 'en' ? 'CO2 Reduction' : 'Reduksi CO2'}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {reportData.tabelLingkungan.map((row) => (
                          <tr key={row.no} className="border-b border-surface-container hover:bg-surface-container-high transition-colors">
                            <td className="py-3 pr-3 font-mono text-on-surface-variant text-xs">{row.no}</td>
                            <td className="py-3 pr-4 font-mono text-on-surface text-sm font-bold">{row.platNomor}</td>
                            <td className="py-3 pr-4 font-mono text-primary text-xs font-semibold">{String(row.idSlot || '-').replace(/^M(\d+)/, 'B$1')}</td>
                            <td className="py-3 pr-4 font-mono text-on-surface-variant text-xs">{row.waktuMasuk}</td>
                            <td className="py-3 pr-4 font-mono text-on-surface-variant text-xs">{row.waktuTiba}</td>
                            <td className="py-3 pr-4 font-mono text-on-surface text-xs text-right">{row.durasiTempuhDetik} {t('reports.secUnit', 'dtk')}</td>
                            <td className="py-3 pr-4 font-mono text-text-muted text-xs text-right">{row.waktuNormalDetik} {t('reports.secUnit', 'dtk')}</td>
                            <td className="py-3 pr-4 font-mono text-secondary font-bold text-xs text-right">
                              {row.menitDihemat} {t('reports.minUnit', 'mnt')}
                            </td>
                            <td className="py-3 font-mono text-eco-success font-bold text-sm text-right">
                              {row.reduksiCo2Gram} g
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Bagian Riwayat Unduhan Dokumen (Audit Trail) */}
        <div className="dashboard-card rounded-xl p-5 flex flex-col gap-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-outline-variant/40 pb-4">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg flex items-center justify-center bg-sky-500/12 text-sky-500 border border-sky-500/20 shrink-0">
                <ShieldCheck className="w-[18px] h-[18px]" strokeWidth={1.85} />
              </div>
              <div>
                <h3 className="text-lg font-semibold text-on-surface tracking-tight">{t('reports.auditTitle', 'Riwayat Unduhan Dokumen (Audit Trail)')}</h3>
                <p className="text-xs font-mono text-text-muted mt-0.5">
                  {t('reports.auditSubtitle', 'LOG KEAMANAN // REKAM JEJAK PENARIKAN DOKUMEN RESMI')}
                </p>
              </div>
            </div>
            {/* Tombol penyegaran rekam jejak audit */}
            <button
              onClick={fetchAuditLogs}
              disabled={loadingAudit}
              title={t('reports.refreshAudit', 'Perbarui daftar riwayat audit')}
              className="spct-btn-secondary inline-flex items-center gap-1.5 h-8 px-3 rounded-lg text-xs font-mono font-medium cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingAudit ? 'animate-spin' : ''}`} strokeWidth={1.85} />
              <span>{t('reports.refreshAudit', 'Refresh Audit')}</span>
            </button>
          </div>

          {/* Menampilkan indikator loading atau tabel rekam jejak audit unduhan */}
          {loadingAudit && auditLogs.length === 0 ? (
            <div className="py-8 text-center text-text-muted font-mono text-xs flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin" strokeWidth={2} />
              {t('reports.loadingAudit', 'Memuat log audit unduhan...')}
            </div>
          ) : auditLogs.length === 0 ? (
            <div className="py-8 text-center text-text-muted font-mono text-xs">
              {t('reports.noAudit', 'Belum ada riwayat dokumen yang diunduh pada sistem ini.')}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm tabular-nums">
                <thead>
                  <tr className="border-b border-outline-variant/40 text-on-surface-variant font-mono text-xs uppercase tracking-wider">
                    <th className="text-left pb-3 pr-3">ID</th>
                    <th className="text-left pb-3 pr-4">{lang === 'en' ? 'Download Time' : 'Waktu Unduh'}</th>
                    <th className="text-left pb-3 pr-4">{lang === 'en' ? 'User' : 'Pengguna'}</th>
                    <th className="text-left pb-3 pr-4">{lang === 'en' ? 'Report Type' : 'Jenis Laporan'}</th>
                    <th className="text-center pb-3 pr-4">Format</th>
                    <th className="text-left pb-3 pr-4">{lang === 'en' ? 'Filename' : 'Nama Berkas'}</th>
                    <th className="text-right pb-3 pr-4">{lang === 'en' ? 'Size' : 'Ukuran'}</th>
                    <th className="text-center pb-3">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {auditLogs.map((log) => (
                    <tr key={log.idAudit} className="border-b border-surface-container hover:bg-surface-container-high transition-colors">
                      <td className="py-3 pr-3 font-mono text-on-surface-variant text-xs">#{log.idAudit}</td>
                      <td className="py-3 pr-4 font-mono text-on-surface-variant text-xs">
                        {log.waktuUnduh ? log.waktuUnduh.replace('T', ' ').substring(0, 19) : '-'} WIB
                      </td>
                      <td className="py-3 pr-4 font-mono text-on-surface text-xs font-semibold">{log.pengguna}</td>
                      <td className="py-3 pr-4 font-mono text-xs">
                        <span className="px-2 py-0.5 rounded-md bg-surface-container-highest border border-outline-variant/35 text-[11px] text-on-surface">
                          {translateReportType(log.jenisLaporan, lang)}
                        </span>
                      </td>
                      <td className="py-3 pr-4 text-center">
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-mono font-semibold border ${
                            log.formatBerkas === 'PDF'
                              ? 'bg-rose-500/12 text-rose-500 border-rose-500/25'
                              : 'bg-emerald-500/12 text-emerald-500 border-emerald-500/25'
                          }`}
                        >
                          {log.formatBerkas}
                        </span>
                      </td>
                      <td className="py-3 pr-4 font-mono text-sky-500 text-xs max-w-xs truncate" title={log.namaBerkas}>
                        {log.namaBerkas}
                      </td>
                      <td className="py-3 pr-4 font-mono text-on-surface-variant text-xs text-right">
                        {(log.ukuranByte / 1024).toFixed(1)} KB
                      </td>
                      <td className="py-3 text-center">
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-semibold bg-emerald-500/12 text-emerald-500 border border-emerald-500/25">
                          {lang === 'en' && (log.statusKeberhasilan === 'BERHASIL' || log.statusKeberhasilan === 'SUKSES') ? 'SUCCESS' : log.statusKeberhasilan}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

      </div>
    </AppLayout>
  );
}
