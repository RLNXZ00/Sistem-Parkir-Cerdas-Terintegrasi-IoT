// =================================================================================================
// [MODUL ANTARMUKA: PETUGAS LAPANGAN — LOG ANOMALI] — Rute: /anomaly-logs
// Catatan Pengubahan Teks UI:
//   Label tampilan halaman ini merujuk pada kunci `'anomaly.*'` di `src/i18n/translations.js`.
// =================================================================================================
// Import hook useState, useEffect, dan useCallback dari pustaka react untuk penanganan state dan efek samping
import { useState, useEffect, useCallback } from 'react';
// Import ikon SVG standar modern (Lucide) untuk tampilan log dan investigasi anomali
import {
  AlertTriangle,
  CarFront,
  CheckCircle2,
  Info,
  Loader2,
  Send,
  ShieldAlert,
  X,
} from 'lucide-react';
// Import komponen AppLayout sebagai kerangka tata letak navigasi halaman
import AppLayout from '../components/AppLayout';
// Import hook useLanguage dari konteks bahasa untuk internasionalisasi antarmuka
import { useLanguage } from '../context/LanguageContext';
// Import fungsi helper penerjemahan jenis kejadian, detail log IoT, dan kategori anomali
import {
  translateLogEventType,
  translateLogDetail,
  translateAnomalyCategory,
} from '../i18n/i18nHelpers';

// Mendefinisikan alamat dasar server backend Spring Boot (gunakan proxy Vite '/api' saat berjalan di HTTPS)
const API_BASE =
  typeof window !== 'undefined' && window.location.protocol === 'https:'
    ? ''
    : 'http://localhost:8081';

// Konfigurasi visual lencana tingkat keparahan anomali sistem (CRITICAL, WARNING, INFO)
const SEVERITY_CONFIG = {
  CRITICAL: { cls: 'border-l-[3px] border-l-rose-500', badge: 'bg-rose-500/15 spct-tone-rose border border-rose-500/30', dot: 'bg-rose-500', Icon: ShieldAlert },
  WARNING: { cls: 'border-l-[3px] border-l-amber-500', badge: 'bg-amber-500/15 spct-tone-amber border border-amber-500/30', dot: 'bg-amber-500', Icon: AlertTriangle },
  INFO: { cls: 'border-l-[3px] border-l-sky-500', badge: 'bg-sky-500/15 spct-tone-sky border border-sky-500/30', dot: 'bg-sky-500', Icon: Info },
};

// Fungsi pembantu isAnomalyRecord untuk memisahkan log anomali (CRITICAL/WARNING) dari riwayat sensor normal (INFO)
function isAnomalyRecord(log) {
  return (
    log.severity === 'CRITICAL' ||
    log.severity === 'WARNING' ||
    log.type === 'ANOMALI_PENYEROBOTAN_SLOT' ||
    log.type === 'SENSOR_OFFLINE_TIMEOUT' ||
    log.type === 'KENDARAAN_BEDA_DIMENSI'
  );
}

// Deklarasi fungsi komponen publik AnomalyLogsPage untuk rekam jejak insiden dan validasi lapangan
export default function AnomalyLogsPage() {
  // Mengambil fungsi penerjemah t dan kode bahasa aktif lang dari context LanguageContext
  const { t, lang } = useLanguage();
  // Inisialisasi state anomalies bertipe array kosong untuk menampung seluruh daftar log operasional IoT dari server
  const [anomalies, setAnomalies] = useState([]);
  // Inisialisasi state filter bertipe string dengan nilai awal 'ALL_ANOMALIES' agar halaman langsung fokus ke anomali saja
  const [filter, setFilter] = useState('ALL_ANOMALIES');
  // Inisialisasi state selectedAnomaly bertipe objek atau null untuk menampung data modal investigasi
  const [selectedAnomaly, setSelectedAnomaly] = useState(null);
  // Inisialisasi state isLoading bertipe boolean dengan nilai awal true
  const [isLoading, setIsLoading] = useState(true);
  
  // Inisialisasi state jenisAnomali bertipe string dengan nilai awal 'Salah Parkir' untuk opsi form modal
  const [jenisAnomali, setJenisAnomali] = useState('Salah Parkir');
  // Inisialisasi state pesanLain bertipe string dengan nilai awal string kosong untuk catatan tambahan petugas
  const [pesanLain, setPesanLain] = useState('');

  // Deklarasi fungsi memoize fetchAnomalies untuk mengambil rekam jejak telemetri sensor dari backend
  const fetchAnomalies = useCallback(async () => {
    try {
      // Mengirimkan permintaan HTTP GET ke endpoint log sensor IoT
      const res = await fetch(`${API_BASE}/api/monitoring/log-iot`);
      // Jika respons berhasil, olah array data log
      if (res.ok) {
        const data = await res.json();
        // Memetakan properti model entitas backend ke dalam format state antarmuka frontend
        const mapped = data.map(log => ({
          // Nomor identitas rekaman log
          id: log.idLog,
          // Kode slot parkir terkait (transformasi kode motor M -> B)
          slot: log.slotTerkait?.idSlot ? log.slotTerkait.idSlot.replace(/^M(\d+)/, 'B$1') : '-',
          // Kategori kejadian sistem
          type: log.jenisKejadian,
          // Kategori spesifik anomali
          jenisAnomali: log.jenisAnomali || '-',
          // Tingkat urgensi keparahan
          severity: log.tingkatKeparahan,
          // Waktu terjadinya anomali dalam format string waktu lokal Indonesia
          time: new Date(log.waktuKejadian).toLocaleTimeString('id-ID'),
          // Deskripsi detail insiden dari sensor
          desc: log.catatanDetail,
          // Nomor plat kendaraan yang terdeteksi berada di slot
          plate: log.slotTerkait?.kendaraanAktif?.platNomor || 'UNKNOWN',
          // Status resolusi anomali saat ini
          status: log.statusResolusi
        }));
        // Memperbarui state anomalies dengan data yang telah dipetakan
        setAnomalies(mapped);
      }
    } catch (e) {
      // Menampilkan pesan kegagalan ke konsol jika permintaan gagal
      console.error('Failed to fetch anomalies', e);
    } finally {
      // Mematikan status loading
      setIsLoading(false);
    }
  }, []);

  // Hook useEffect untuk memanggil fetchAnomalies awal dan mengaktifkan interval polling setiap 5 detik
  useEffect(() => {
    fetchAnomalies();
    const interval = setInterval(fetchAnomalies, 5000);
    return () => clearInterval(interval);
  }, [fetchAnomalies]);

  // Deklarasi fungsi asinkron handleAction untuk mengirim resolusi anomali ke endpoint backend
  const handleAction = async (id, action) => {
    try {
      // Menyiapkan payload tubuh permintaan JSON yang akan dikirim ke server
      const payload = {
        // Jika aksi dismiss (False Positive), set kategori 'False Positive'; jika tidak, ambil nilai state jenisAnomali
        jenisAnomali: action === 'dismiss' ? 'False Positive' : jenisAnomali,
        // Jika aksi dismiss, gunakan catatan default; jika tidak, kirim isi textarea pesanLain
        catatanTambahan: action === 'dismiss' ? 'Ditandai False Positive oleh petugas' : pesanLain
      };

      // Mengirimkan permintaan HTTP PUT ke endpoint /api/monitoring/anomali/{id}/selesai
      await fetch(`${API_BASE}/api/monitoring/anomali/${id}/selesai`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload)
      });

      // Mengambil ulang data anomali terbaru dari database
      fetchAnomalies();
      // Menutup tampilan jendela modal dialog
      setSelectedAnomaly(null);
      // Mengosongkan isian catatan tambahan
      setPesanLain('');
      // Mereset pilihan jenis anomali ke 'Salah Parkir'
      setJenisAnomali('Salah Parkir');
    } catch (e) {
      // Menampilkan pesan kesalahan di konsol
      console.error('Failed to resolve anomaly', e);
    }
  };

  // Menyaring khusus daftar insiden anomali (CRITICAL & WARNING); log sensor normal (INFO) dipindahkan ke Riwayat Sensor di Live Dashboard
  const anomalyOnlyLogs = anomalies.filter(isAnomalyRecord);
  // Menghitung jumlah anomali yang belum ditangani dan yang sudah selesai divalidasi untuk lencana ringkas tab
  const unresolvedAnomalyCount = anomalyOnlyLogs.filter(a => a.status === 'BELUM_DITANGANI').length;
  const resolvedAnomalyCount = anomalyOnlyLogs.filter(a => a.status === 'SELESAI_DIVALIDASI').length;
  // Memfilter daftar anomali sesuai tab status aktif ('ALL_ANOMALIES', 'BELUM_DITANGANI', atau 'SELESAI_DIVALIDASI')
  const filtered =
    filter === 'ALL_ANOMALIES'
      ? anomalyOnlyLogs
      : anomalyOnlyLogs.filter(a => a.status === filter);
  // Menghitung jumlah anomali kritis yang belum ditangani
  const criticalCount = anomalyOnlyLogs.filter(a => a.severity === 'CRITICAL' && a.status === 'BELUM_DITANGANI').length;
  // Menentukan pesan kondisi kosong yang kontekstual sesuai tab filter anomali yang sedang aktif
  const emptyStateMessage =
    filter === 'BELUM_DITANGANI'
      ? t('anomaly.noUnresolved', 'Semua anomali sudah tertangani.')
      : filter === 'SELESAI_DIVALIDASI'
        ? t('anomaly.noResolved', 'Belum ada anomali yang selesai divalidasi.')
        : t('anomaly.noAnomalyNormal', 'Tidak ada anomali terdeteksi — operasional parkir berjalan normal.');

  // Mengembalikan elemen JSX halaman log anomali
  return (
    // Membungkus halaman dengan kerangka AppLayout dan breadcrumb
    <AppLayout breadcrumb={t('topbar.anomalyLogs', 'Anomaly Logs')}>
      {/* Wadah utama halaman dengan latar belakang tema gelap */}
      <div className="p-6 bg-background min-h-full flex flex-col gap-6">

        {/* Bagian header judul halaman dan lencana peringatan kritis */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-outline-variant/50">
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold text-on-surface tracking-tight leading-tight">{t('anomaly.title', 'Anomaly Logs')}</h1>
            <p className="text-[13px] text-on-surface-variant mt-1">
              {t('anomaly.subtitle', 'Catatan insiden sensor IoT, pelanggaran parkir, dan verifikasi kamera lapangan.')}
            </p>
          </div>
          {/* Lencana peringatan jumlah anomali kritis aktif */}
          <div className="flex items-center gap-2 shrink-0">
            {criticalCount > 0 && (
              <div className="inline-flex items-center gap-2 h-8 bg-rose-500/10 border border-rose-500/30 px-3 rounded-lg">
                <span className="w-2 h-2 rounded-full bg-rose-500" aria-hidden="true" />
                <span className="spct-tone-rose font-mono text-xs font-semibold tabular-nums">{criticalCount} {t('anomaly.criticalActive','Critical Aktif')}</span>
              </div>
            )}
          </div>
        </div>

        {/* Baris tab tombol penyaring khusus status penanganan insiden anomali */}
        <div className="flex flex-wrap gap-1 bg-surface-container/80 p-1 rounded-lg border border-outline-variant/50 self-start">
          {[
            { id: 'ALL_ANOMALIES', label: t('anomaly.tabAllAnomalies', 'Semua Anomali'), count: anomalyOnlyLogs.length },
            { id: 'BELUM_DITANGANI', label: t('anomaly.tabUnresolved', 'Belum Ditangani'), count: unresolvedAnomalyCount },
            { id: 'SELESAI_DIVALIDASI', label: t('anomaly.tabResolved', 'Selesai Divalidasi'), count: resolvedAnomalyCount },
          ].map(tab => (
            <button
              type="button"
              key={tab.id}
              onClick={() => setFilter(tab.id)}
              className={`h-8 px-3.5 rounded-md text-xs font-medium inline-flex items-center gap-2 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 ${
                filter === tab.id
                  ? 'spct-seg-active border font-semibold'
                  : 'border border-transparent text-text-muted hover:text-on-surface hover:bg-surface-container-high'
              }`}
            >
              <span>{tab.label}</span>
              <span className="font-mono text-[11px] tabular-nums opacity-75">({tab.count})</span>
            </button>
          ))}
        </div>

        {/* Daftar kartu rekaman insiden anomali */}
        {isLoading && anomalies.length === 0 ? (
          <div className="py-16 flex items-center justify-center gap-2 text-text-muted font-mono text-xs">
            <Loader2 className="w-5 h-5 animate-spin text-emerald-500" strokeWidth={2} aria-hidden="true" />
            <span>{t('dash.loadingSensor', 'Memuat data anomali…')}</span>
          </div>
        ) : (
        <div className="flex flex-col gap-3">
          {/* Looping untuk merender masing-masing kartu anomali */}
          {filtered.map(anomaly => {
            const cfg = SEVERITY_CONFIG[anomaly.severity] || SEVERITY_CONFIG.WARNING;
            // Menentukan apakah anomali telah selesai divalidasi oleh petugas
            const resolved = anomaly.status === 'SELESAI_DIVALIDASI';
            const SevIcon = cfg.Icon;
            return (
              <div key={anomaly.id} className={`dashboard-card rounded-xl border p-5 transition-colors ${cfg.cls} ${resolved ? 'opacity-65' : ''}`}>
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="flex items-start gap-3 flex-1 min-w-0">
                    <div className="mt-0.5 flex-shrink-0">
                      <SevIcon className={`w-4 h-4 ${anomaly.severity === 'CRITICAL' ? 'spct-tone-rose' : anomaly.severity === 'WARNING' ? 'spct-tone-amber' : 'spct-tone-sky'}`} strokeWidth={2} aria-hidden="true" />
                    </div>
                    {/* Informasi detail anomali */}
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 mb-1.5">
                        <span className={`text-[11px] font-mono font-semibold px-2 py-0.5 rounded-md ${cfg.badge}`}>{anomaly.severity}</span>
                        <span className="text-on-surface font-semibold font-mono text-sm">SLOT {anomaly.slot}</span>
                        <span className="text-text-muted text-xs">· {translateLogEventType(anomaly.type, lang)}</span>
                      </div>
                      <p className="text-sm text-on-surface mb-2.5 leading-relaxed">{translateLogDetail(anomaly.desc, lang)}</p>
                      <div className="flex flex-wrap items-center gap-4 text-xs font-mono text-text-muted">
                        <span>{t('anomaly.plate','Plat')}: <span className="spct-tone-sky font-medium">{anomaly.plate === 'UNKNOWN' ? (lang === 'en' ? 'UNKNOWN' : 'TIDAK DIKETAHUI') : anomaly.plate}</span></span>
                        <span>{t('anomaly.time','Waktu')}: {anomaly.time}</span>
                        {anomaly.jenisAnomali && anomaly.jenisAnomali !== '-' && (
                          <span>{t('anomaly.category','Kategori')}: <span className="text-on-surface font-medium bg-surface-container px-2 py-0.5 rounded-md border border-outline-variant/50">{translateAnomalyCategory(anomaly.jenisAnomali, lang)}</span></span>
                        )}
                        <span className={`inline-flex items-center gap-1 font-medium ${resolved ? 'spct-tone-emerald' : 'spct-tone-amber'}`}>
                          {resolved ? (
                            <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
                          ) : (
                            <AlertTriangle className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
                          )}
                          {resolved ? t('anomaly.resolved','Selesai Divalidasi') : t('anomaly.pending','Belum Ditangani')}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Tombol aksi penanganan anomali jika belum selesai divalidasi */}
                  {!resolved && (
                    <div className="flex gap-2 flex-shrink-0">
                      {/* Tombol aksi False Positive */}
                      <button
                        type="button"
                        onClick={() => handleAction(anomaly.id, 'dismiss')}
                        className="spct-btn-secondary h-8 px-3 rounded-lg text-xs font-medium cursor-pointer"
                      >
                        {t('anomaly.falsePositive','False Positive')}
                      </button>
                      {/* Tombol aksi Tangani untuk membuka modal dispatch petugas */}
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedAnomaly(anomaly);
                          setJenisAnomali('Salah Parkir');
                          setPesanLain('');
                        }}
                        className="spct-btn-danger h-8 px-3.5 rounded-lg text-xs font-semibold cursor-pointer"
                      >
                        {t('anomaly.handle','Tangani')}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        )}

        {/* Tampilan kondisi kosong saat tidak ada anomali yang ditemukan */}
        {!isLoading && filtered.length === 0 && (
          <div className="flex flex-col items-center justify-center py-20 text-text-muted gap-2.5">
            <CheckCircle2 className="w-10 h-10 text-emerald-500/80" strokeWidth={1.6} aria-hidden="true" />
            <p className="font-mono text-xs text-center">{emptyStateMessage}</p>
          </div>
        )}
      </div>

      {/* Modal Dialog Tindak Lanjut Anomali (Acknowledge Anomaly) */}
      {selectedAnomaly && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="bg-surface w-full max-w-lg rounded-2xl border border-outline-variant/60 shadow-2xl overflow-hidden flex flex-col">
            {/* Header modal dialog */}
            <div className="px-6 py-4 border-b border-outline-variant/50 bg-surface-container-low flex justify-between items-center relative overflow-hidden">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-rose-500/10 border border-rose-500/25 flex items-center justify-center">
                  <AlertTriangle className="w-4 h-4 spct-tone-rose" strokeWidth={2} aria-hidden="true" />
                </div>
                <h3 className="text-base font-semibold text-on-surface">{t('anomaly.modalTitle', 'Acknowledge Anomaly')}</h3>
              </div>
              {/* Tombol silang untuk menutup modal */}
              <button
                type="button"
                onClick={() => setSelectedAnomaly(null)}
                aria-label="Tutup modal"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-variant transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
              </button>
            </div>
            
            {/* Tubuh modal dialog dengan informasi target slot dan konteks peta */}
            <div className="p-6 flex flex-col gap-5">
              {/* Baris data slot target dan waktu deteksi */}
              <div className="grid grid-cols-2 gap-4 bg-surface-container px-4 py-3 rounded-xl border border-outline-variant/40">
                <div className="flex flex-col">
                  <span className="text-[11px] font-mono text-text-muted uppercase tracking-wider mb-0.5">{t('anomaly.targetSlot', 'Target Slot')}</span>
                  <span className="text-base font-mono text-on-surface font-semibold">{selectedAnomaly.slot}</span>
                </div>
                <div className="flex flex-col">
                  <span className="text-[11px] font-mono text-text-muted uppercase tracking-wider mb-0.5">{t('anomaly.detectedAt', 'Detected At')}</span>
                  <span className="text-base font-mono text-on-surface font-semibold">{selectedAnomaly.time} <span className="text-xs text-text-muted font-normal">WIB</span></span>
                </div>
              </div>
              
              {/* Visualisasi radar posisi anomali */}
              <div className="w-full h-44 bg-[#0b1016] rounded-xl border border-outline-variant/50 relative overflow-hidden flex items-center justify-center">
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                  <div className="w-full h-px bg-white/[0.06] absolute" />
                  <div className="w-px h-full bg-white/[0.06] absolute" />
                </div>
                <div className="relative z-10 flex flex-col items-center">
                  <div className="w-11 h-11 rounded-full border border-rose-500/60 flex items-center justify-center bg-rose-500/10">
                    <CarFront className="w-5 h-5 text-rose-400" strokeWidth={1.8} aria-hidden="true" />
                  </div>
                  <span className="mt-2.5 text-xs font-mono text-rose-300 bg-rose-500/10 px-2.5 py-1 rounded-md border border-rose-500/25">
                    OCR: {selectedAnomaly.plate === 'UNKNOWN' ? (lang === 'en' ? 'UNKNOWN' : 'TIDAK DIKETAHUI') : selectedAnomaly.plate}
                  </span>
                </div>
                <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5 bg-black/60 px-2.5 py-1 rounded-md text-[10px] font-mono text-slate-300 border border-white/10">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                  <span>{lang === 'en' ? `Cam ${selectedAnomaly.slot} · Live` : `Kamera ${selectedAnomaly.slot} · Live`}</span>
                </div>
              </div>
              
              {/* Pilihan jenis anomali */}
              <div className="flex flex-col gap-1.5">
                <label className="text-[13px] font-medium text-on-surface">{t('anomaly.dispatchType','Jenis Anomali')}</label>
                <select 
                  className="w-full auth-input border rounded-lg px-3 py-2.5 text-sm transition-colors"
                  value={jenisAnomali}
                  onChange={(e) => setJenisAnomali(e.target.value)}
                >
                  <option value="Salah Parkir">{t('anomaly.optWrongPark', 'Salah Parkir')}</option>
                  <option value="Benda Asing">{t('anomaly.optForeignObj', 'Benda Asing')}</option>
                  <option value="Keberadaan Manusia">{t('anomaly.optHuman', 'Keberadaan Manusia')}</option>
                </select>
              </div>

              {/* Kolom catatan tambahan petugas lapangan */}
              <div className="flex flex-col gap-1.5">
                <label className="text-[13px] font-medium text-on-surface">{t('anomaly.dispatchNote','Catatan Tambahan')}</label>
                <textarea 
                  rows="3"
                  className="w-full auth-input border rounded-lg px-3 py-2.5 text-sm resize-none transition-colors"
                  placeholder={t('anomaly.dispatchPlaceholder','Detail kasus…')}
                  value={pesanLain}
                  onChange={(e) => setPesanLain(e.target.value)}
                />
              </div>
            </div>
            
            {/* Bagian footer modal berisi tombol batal dan kirim dispatch */}
            <div className="px-6 py-4 bg-surface-container-low border-t border-outline-variant/50 flex justify-end gap-2.5">
              <button 
                type="button"
                onClick={() => setSelectedAnomaly(null)}
                className="spct-btn-secondary h-9 px-4 rounded-lg text-xs font-medium cursor-pointer"
              >
                {t('anomaly.cancel','Batal')}
              </button>
              <button 
                type="button"
                onClick={() => handleAction(selectedAnomaly.id, 'acknowledge')}
                className="spct-btn-primary h-9 px-4 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
                <span>{t('anomaly.dispatchBtn','Kirim Dispatch')}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </AppLayout>
  );
}
