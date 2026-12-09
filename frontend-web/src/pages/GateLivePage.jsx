// Import hook useState, useEffect, useCallback, dan useRef dari pustaka react untuk state dan lifecycle
import { useState, useEffect, useCallback, useRef } from 'react';
// Import komponen AppLayout sebagai kerangka halaman aplikasi web
import AppLayout from '../components/AppLayout';
// Import hook useLanguage untuk dukungan internasionalisasi teks
import { useLanguage } from '../context/LanguageContext';
// Import fungsi helper penerjemahan arah gerbang dan hasil deteksi OCR
import { translateGateDirection, translateDetectionResult } from '../i18n/i18nHelpers';

// Mendefinisikan alamat dasar server backend Spring Boot (pakai proxy Vite '/api' saat berjalan di HTTPS agar bebas mixed-content)
const API_BASE =
  typeof window !== 'undefined' && window.location.protocol === 'https:'
    ? ''
    : 'http://localhost:8081';

// Pemetaan ID perangkat kamera backend ke label antarmuka dwibahasa dan arah gerbang
const KAMERA_LABELS = {
  'PG-IN-MOB':  { id: 'Entry-Mobil (A)', en: 'Entry-Car (A)',        arah: 'MASUK' }, // Kamera gerbang masuk mobil
  'PG-IN-MOT':  { id: 'Entry-Motor (B)', en: 'Entry-Motorcycle (B)', arah: 'MASUK' }, // Kamera gerbang masuk motor
  'PG-OUT-MOB': { id: 'Exit-Mobil',      en: 'Exit-Car',             arah: 'KELUAR' }, // Kamera gerbang keluar mobil
  'PG-OUT-MOT': { id: 'Exit-Motor',      en: 'Exit-Motorcycle',      arah: 'KELUAR' }, // Kamera gerbang keluar motor
};

// Objek konfigurasi gaya tampilan visual status deteksi kamera ANPR
const statusStyles = {
  success: { labelKey: 'gate.statusReadable',   defaultLabel: 'TERBACA',      cls: 'bg-eco-success/20 text-eco-success border border-eco-success/30',       dot: 'bg-eco-success',    border: 'border-outline-variant' }, // Status plat nomor berhasil dikenali
  anomaly: { labelKey: 'gate.statusBalanceLow', defaultLabel: 'SALDO KURANG', cls: 'bg-alert-anomaly/20 text-alert-anomaly border border-alert-anomaly/30 animate-pulse', dot: 'bg-alert-anomaly', border: 'border-alert-anomaly/50' }, // Status anomali pembayaran gerbang keluar
  idle:    { labelKey: null,                    defaultLabel: 'IDLE',         cls: 'bg-surface-variant text-on-surface-variant border border-outline-variant', dot: 'bg-outline-variant', border: 'border-outline-variant' }, // Status siaga menunggu kendaraan
  offline: { labelKey: null,                    defaultLabel: 'OFFLINE',      cls: 'bg-red-950/30 text-red-400 border border-red-700/40',                  dot: 'bg-red-500',        border: 'border-red-700/40' }, // Status kamera terputus
};

// Komponen pembantu CameraCard untuk merender siaran langsung MJPEG kamera gerbang dan HUD OCR
function CameraCard({ kamera, deteksiTerbaru, alprStatus, showLiveFeed, streamVersion }) {
  // Mengambil helper translasi t dan kode bahasa aktif lang dari LanguageContext
  const { t, lang } = useLanguage();
  // State penanda apabila koneksi stream gambar MJPEG gagal dimuat agar jatuh kembali ke tampilan siaga
  const [streamError, setStreamError] = useState(false);

  // Reset status galat stream setiap kali URL stream, status aktif, atau versi penyegaran berubah
  useEffect(() => {
    setStreamError(false);
  }, [showLiveFeed, alprStatus?.online, alprStatus?.streamUrl, streamVersion]);

  // Evaluasi boolean apakah perangkat kamera berstatus mati (OFF) di basis data
  const isOffline = kamera.statusKamera === 'OFF';
  // Evaluasi boolean apakah siaran langsung MJPEG dari Edge ALPR layak ditampilkan di kartu ini
  const isLiveVisible = !isOffline && showLiveFeed && Boolean(alprStatus?.online) && Boolean(alprStatus?.streamUrl) && !streamError;
  // Evaluasi boolean apakah kamera ini sedang aktif memindai plat pada sesi SCANNING
  const isScanningHere = isLiveVisible && alprStatus?.state === 'SCANNING' && alprStatus?.activeCameraId === kamera.idKamera;
  // Evaluasi boolean apakah deteksi plat terbaru dinyatakan BERHASIL
  const hasDeteksi = deteksiTerbaru && deteksiTerbaru.hasilDeteksi === 'BERHASIL';
  // Evaluasi boolean apakah deteksi plat terbaru dinyatakan GAGAL
  const isAnomaly  = deteksiTerbaru && deteksiTerbaru.hasilDeteksi === 'GAGAL';

  // Inisialisasi kunci gaya tampilan awal dengan nilai 'idle'
  let styleKey = 'idle';
  // Jika kamera offline, gunakan kunci gaya 'offline'
  if (isOffline)  styleKey = 'offline';
  // Jika deteksi sukses terbaca, gunakan kunci gaya 'success'
  else if (hasDeteksi) styleKey = 'success';
  // Jika terjadi anomali deteksi, gunakan kunci gaya 'anomaly'
  else if (isAnomaly)  styleKey = 'anomaly';

  // Mengambil konfigurasi styling sesuai kunci gaya yang aktif
  const style = statusStyles[styleKey];
  // Menentukan teks badge status sesuai bahasa aktif
  const statusLabel = style.labelKey ? t(style.labelKey, style.defaultLabel) : style.defaultLabel;
  // Mengambil informasi label ramah kamera dari KAMERA_LABELS sesuai bahasa
  const labelInfo = KAMERA_LABELS[kamera.idKamera];
  const cameraLabel = labelInfo ? (lang === 'en' ? labelInfo.en : labelInfo.id) : kamera.idKamera;
  // Menentukan teks plat nomor yang ditampilkan dari relasi kendaraanTerdeteksi atau deteksi langsung kamera ALPR
  const platDariLog = deteksiTerbaru?.kendaraanTerdeteksi?.platNomor;
  const platDariAlpr = (isLiveVisible && alprStatus?.activeCameraId === kamera.idKamera)
    ? alprStatus?.lastDetection?.formatted
    : null;
  const plateTampil = hasDeteksi
    ? (platDariLog || `${t('gate.vehicleId', 'ID Kendaraan')}: ${deteksiTerbaru.idLogDeteksi || '-'}`)
    : platDariAlpr;
  // Menentukan skor keyakinan OCR dari log terbaru atau deteksi langsung ALPR
  const confTampil = hasDeteksi
    ? deteksiTerbaru?.confidenceScore
    : (platDariAlpr ? alprStatus?.lastDetection?.confidence : null);
  // Menyusun URL MJPEG stream dengan parameter id kamera dan versi cache-buster
  const liveFeedSrc = isLiveVisible
    ? `${alprStatus.streamUrl}?cam=${encodeURIComponent(kamera.idKamera)}&v=${streamVersion}`
    : null;

  // Mengembalikan elemen JSX kartu visual kamera live OCR
  return (
    // Wadah kartu kamera bernuansa monitor terminal hitam dengan bayangan dalam
    <div className={`relative isolate z-0 bg-black rounded-lg border overflow-hidden shadow-[inset_0_0_20px_rgba(0,0,0,0.8)] ${isScanningHere ? 'border-amber-400/80 ring-1 ring-amber-400/40' : (isLiveVisible ? 'border-eco-success/60' : style.border)} ${styleKey === 'anomaly' ? 'shadow-[inset_0_0_20px_rgba(255,69,0,0.1)]' : ''}`}>
      {/* Lapisan video siaran langsung MJPEG ketika kamera gerbang ALPR menyala, atau latar simulasi cadangan */}
      {isLiveVisible ? (
        <img
          src={liveFeedSrc}
          alt={cameraLabel}
          onError={() => setStreamError(true)}
          className="absolute inset-0 w-full h-full object-cover bg-black"
        />
      ) : (
        <div className="absolute inset-0 bg-gradient-to-br from-[#1a2830] via-[#0e1418] to-[#1a1f24] flex items-center justify-center">
          {isOffline
            ? <span className="material-symbols-outlined text-[80px] text-red-900 opacity-30">videocam_off</span>
            : hasDeteksi
              ? <span className="material-symbols-outlined text-[80px] text-surface-variant opacity-20">local_parking</span>
              : <span className="material-symbols-outlined text-[80px] text-text-muted opacity-10">videocam</span>
          }
        </div>
      )}

      {/* Animasi garis pemindai sinar inframerah horizontal saat kamera online tetapi belum menampilkan video live */}
      {!isOffline && !isLiveVisible && (
        <div className="absolute inset-0 pointer-events-none overflow-hidden opacity-20">
          <div className="absolute w-full h-[2px] bg-gradient-to-r from-transparent via-[#7ad0ff] to-transparent animate-[scan_3s_linear_infinite]" style={{animation: 'scan 3s linear infinite'}}></div>
        </div>
      )}
      {/* Lapisan aksen kemerahan saat terjadi anomali */}
      {styleKey === 'anomaly' && <div className="absolute inset-0 bg-alert-anomaly/10 pointer-events-none"></div>}

      {/* Bagian HUD atas kartu kamera memuat label lokasi, badge LIVE, dan status aktif */}
      <div className="absolute top-0 left-0 w-full p-3 flex justify-between items-start bg-gradient-to-b from-black/85 via-black/45 to-transparent z-[2]">
        <div className="flex items-center gap-2">
          <span className={`material-symbols-outlined text-sm ${isOffline ? 'text-red-500' : isLiveVisible ? 'text-eco-success' : hasDeteksi ? 'text-system-info' : 'text-text-muted'}`}>videocam</span>
          <span className={`font-mono text-xs font-bold tracking-widest ${isOffline ? 'text-red-400' : isLiveVisible ? 'text-white drop-shadow' : hasDeteksi ? 'text-system-info' : 'text-text-muted'}`}>{cameraLabel}</span>
        </div>
        <div className="flex items-center gap-1.5 flex-wrap justify-end">
          {/* Lencana siaran langsung LIVE atau SCANNING saat terhubung ke Edge ALPR */}
          {isLiveVisible && (
            <span className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold tracking-wider backdrop-blur-sm flex items-center gap-1 ${isScanningHere ? 'bg-amber-500/25 text-amber-300 border border-amber-400/50 animate-pulse' : 'bg-red-600/80 text-white border border-red-400/60'}`}>
              <span className={`w-1.5 h-1.5 rounded-full ${isScanningHere ? 'bg-amber-300' : 'bg-white animate-pulse'}`}></span>
              {isScanningHere ? t('gate.scanningBadge', 'MEMINDAI') : t('gate.liveBadge', 'LIVE')}
            </span>
          )}
          <span className="font-mono text-[9px] text-[#7ad0ff] bg-black/70 px-1.5 py-0.5 rounded border border-outline-variant/20">{kamera.idKamera}</span>
          <span className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold tracking-wider backdrop-blur-sm flex items-center gap-1 ${style.cls}`}>
            <span className={`w-1.5 h-1.5 rounded-full ${style.dot}`}></span>
            {statusLabel}
          </span>
        </div>
      </div>

      {/* Bagian HUD bawah kartu kamera menampilkan hasil deteksi plat nomor dan tingkat keyakinan (confidence) */}
      <div className="absolute bottom-0 left-0 w-full p-4 bg-gradient-to-t from-black/90 via-black/65 to-transparent z-[2]">
        {isOffline ? (
          <p className="font-mono text-xs text-red-400 tracking-widest text-center">{t('gate.cameraOfflineMsg', 'KAMERA OFFLINE — PERLU PERAWATAN')}</p>
        ) : plateTampil ? (
          <div className="flex justify-between items-end">
            <div>
              <p className="text-[10px] text-slate-300 font-mono uppercase tracking-widest mb-1">{t('gate.lastPlate', 'Plat Terdeteksi Terakhir')}</p>
              <p className="font-mono text-xl font-bold tracking-widest drop-shadow-lg text-primary">
                {plateTampil}
              </p>
            </div>
            <div className="text-right">
              <p className="text-[10px] text-slate-300 font-mono uppercase tracking-widest mb-1">{t('gate.confidence', 'Confidence')}</p>
              <p className="font-mono text-sm text-eco-success font-bold">
                {confTampil ? `${(Number(confTampil) * 100).toFixed(1)}%` : 'N/A'}
              </p>
            </div>
          </div>
        ) : (
          <p className="font-mono text-xs text-slate-300 tracking-widest text-center">
            {isLiveVisible
              ? t('gate.waitingVehicle', 'MENUNGGU KENDARAAN...')
              : t('gate.alprWaitingService', 'MENUNGGU KAMERA ALPR MENYALA...')}
          </p>
        )}
      </div>

      {/* Garis bingkai bidikan scanner kamera jika deteksi teridentifikasi atau sedang memindai */}
      {(hasDeteksi || isScanningHere) && (
        <div className={`absolute inset-0 border-[0.5px] m-6 rounded pointer-events-none ${isScanningHere ? 'border-amber-400/50' : 'border-system-info/20'}`}></div>
      )}
    </div>
  );
}

// Deklarasi fungsi komponen utama GateLivePage untuk monitoring siaran langsung OCR seluruh gerbang
export default function GateLivePage() {
  // Mengambil helper t dan bahasa aktif lang dari context LanguageContext
  const { t, lang } = useLanguage();
  // Inisialisasi state kameraList bertipe array kosong untuk daftar perangkat kamera ANPR
  const [kameraList, setKameraList] = useState([]);
  // Inisialisasi state logDeteksi bertipe array kosong untuk riwayat pencatatan OCR
  const [logDeteksi, setLogDeteksi] = useState([]);
  // Inisialisasi state isLoading bertipe boolean dengan nilai awal true
  const [isLoading, setIsLoading] = useState(true);
  // Inisialisasi state lastRefresh untuk mencatat waktu pembaruan terakhir data
  const [lastRefresh, setLastRefresh] = useState(null);
  // State alamat IP/URL Edge ALPR Laptop yang dapat disesuaikan petugas (sinkron dengan Kiosk)
  const [laptopUrl, setLaptopUrl] = useState(() => localStorage.getItem('spct_laptop_url') || '');
  // State input sementara untuk form modal konfigurasi IP kamera ALPR
  const [tempLaptopUrl, setTempLaptopUrl] = useState(() => localStorage.getItem('spct_laptop_url') || '');
  // State visibilitas modal konfigurasi alamat IP kamera ALPR
  const [showConfigModal, setShowConfigModal] = useState(false);
  // State status real-time koneksi dan siaran langsung Edge ALPR Microservice dari backend
  const [alprStatus, setAlprStatus] = useState({
    online: false,
    cameraOpen: false,
    state: 'OFFLINE',
    activeCameraId: null,
    streamUrl: null,
    snapshotUrl: null,
    lastDetection: null,
  });
  // State mode tampilan feed live: 'ACTIVE' (gerbang aktif saja) atau 'ALL' (mirror ke seluruh gerbang ON)
  const [feedDisplayMode, setFeedDisplayMode] = useState(() => localStorage.getItem('spct_gate_feed_mode') || 'ACTIVE');
  // State versi stream untuk memicu penyambungan ulang gambar MJPEG secara bersih saat layanan baru menyala
  const [streamVersion, setStreamVersion] = useState(1);
  // Ref untuk melacak transisi status online Edge ALPR agar stream otomatis menyambung saat kamera dinyalakan
  const prevAlprOnlineRef = useRef(false);

  // Deklarasi fungsi memoize fetchKamera untuk mengambil data perangkat kamera dari backend
  const fetchKamera = useCallback(async () => {
    try {
      // Mengirimkan permintaan HTTP GET ke endpoint daftar kamera
      const res = await fetch(`${API_BASE}/api/hardware/kamera`);
      // Jika respons berhasil, olah dan urutkan kamera berdasarkan posisi gerbang
      if (res.ok) {
        const data = await res.json();
        // Mengurutkan kamera masuk terlebih dahulu, kemudian kamera keluar
        const sorted = data.sort((a, b) => {
          if (a.posisiGerbang === b.posisiGerbang) return a.idKamera.localeCompare(b.idKamera);
          return a.posisiGerbang === 'MASUK' ? -1 : 1;
        });
        setKameraList(sorted);
      }
    } catch {
      // Menangkap galat jika backend offline
    }
  }, []);

  // Deklarasi fungsi memoize fetchLogDeteksi untuk mengambil rekam jejak deteksi plat nomor
  const fetchLogDeteksi = useCallback(async () => {
    try {
      // Mengirimkan permintaan HTTP GET ke endpoint log deteksi
      const res = await fetch(`${API_BASE}/api/gate/log`);
      // Jika respons sukses, simpan data ke state logDeteksi
      if (res.ok) {
        const data = await res.json();
        setLogDeteksi(data);
      }
    } catch {
      // Menangkap galat jika belum ada rekaman log
    }
  }, []);

  // Deklarasi fungsi memoize fetchAlprStatus untuk mengecek apakah kamera Edge ALPR sedang menyala dan siap stream
  const fetchAlprStatus = useCallback(async (overrideUrl = laptopUrl) => {
    try {
      // Menyusun query parameter laptopUrl jika petugas menentukan alamat IP khusus
      const query = overrideUrl && overrideUrl.trim()
        ? `?laptopUrl=${encodeURIComponent(overrideUrl.trim())}`
        : '';
      // Memanggil endpoint status ALPR di backend Spring Boot
      const res = await fetch(`${API_BASE}/api/gate/alpr-status${query}`);
      if (res.ok) {
        const data = await res.json();
        setAlprStatus(data);
        // Jika layanan ALPR baru saja beralih dari mati ke menyala, perbarui versi stream agar feed langsung tampil
        if (data.online && !prevAlprOnlineRef.current) {
          setStreamVersion(v => v + 1);
        }
        prevAlprOnlineRef.current = Boolean(data.online);
      }
    } catch {
      // Jika backend tidak dapat dijangkau, tandai status ALPR sebagai offline
      prevAlprOnlineRef.current = false;
      setAlprStatus(prev => ({ ...prev, online: false, cameraOpen: false, state: 'OFFLINE' }));
    }
  }, [laptopUrl]);

  // Deklarasi fungsi agregasi fetchAll untuk memuat kamera, log deteksi, dan status live ALPR secara paralel
  const fetchAll = useCallback(async (forceReconnectStream = false) => {
    setIsLoading(true);
    await Promise.all([fetchKamera(), fetchLogDeteksi(), fetchAlprStatus()]);
    if (forceReconnectStream) {
      setStreamVersion(v => v + 1);
    }
    setLastRefresh(new Date().toLocaleTimeString('id-ID'));
    setIsLoading(false);
  }, [fetchKamera, fetchLogDeteksi, fetchAlprStatus]);

  // Hook useEffect untuk memuat data awal serta polling berkala data gerbang setiap 10 detik
  useEffect(() => {
    fetchAll();
    const interval = setInterval(() => fetchAll(false), 10000);
    return () => clearInterval(interval);
  }, [fetchAll]);

  // Hook useEffect khusus untuk polling cepat status hidup/mati kamera Edge ALPR setiap 3 detik
  useEffect(() => {
    const alprInterval = setInterval(() => fetchAlprStatus(), 3000);
    return () => clearInterval(alprInterval);
  }, [fetchAlprStatus]);

  // Fungsi untuk mengganti mode tampilan live feed dan menyimpannya ke localStorage
  const handleToggleFeedMode = (mode) => {
    setFeedDisplayMode(mode);
    localStorage.setItem('spct_gate_feed_mode', mode);
    setStreamVersion(v => v + 1);
  };

  // Fungsi untuk menyimpan alamat IP kamera Edge ALPR dari modal pengaturan
  const handleSaveLaptopUrl = (e) => {
    e.preventDefault();
    const cleaned = tempLaptopUrl.trim();
    setLaptopUrl(cleaned);
    localStorage.setItem('spct_laptop_url', cleaned);
    setShowConfigModal(false);
    setStreamVersion(v => v + 1);
    fetchAlprStatus(cleaned);
  };

  // Fungsi pembantu untuk menemukan data deteksi terbaru dari ID kamera tertentu
  const getDeteksiTerakhir = (idKamera) => {
    const logsKamera = logDeteksi.filter(l => l.kameraAsal?.idKamera === idKamera);
    return logsKamera.length > 0 ? logsKamera[0] : null;
  };

  // Menentukan apakah kartu kamera tertentu harus menampilkan siaran langsung dari Edge ALPR
  const shouldShowLiveFeed = (kam) => {
    if (!alprStatus?.online || kam.statusKamera !== 'ON') return false;
    if (feedDisplayMode === 'ALL') return true;
    // Pada mode gerbang aktif, cocokkan dengan activeCameraId dari ALPR (fallback ke PG-IN-MOB)
    const activeId = alprStatus.activeCameraId || 'PG-IN-MOB';
    return kam.idKamera === activeId;
  };

  // Menghitung jumlah kamera berstatus ON (Online)
  const totalOnline  = kameraList.filter(k => k.statusKamera === 'ON').length;
  // Menghitung jumlah kamera berstatus OFF (Offline)
  const totalOffline = kameraList.filter(k => k.statusKamera === 'OFF').length;

  // Mengembalikan elemen antarmuka JSX halaman pemantauan feed kamera gerbang
  return (
    // Membungkus halaman dengan kerangka AppLayout dan judul jejak navigasi
    <AppLayout breadcrumb={t('topbar.gateOps', 'Gate OCR Feed')}>
      {/* Definisi animasi keyframes sinar pemindai kamera */}
      <style>{`
        @keyframes scan {
          0%   { top: -2px; }
          100% { top: 100%; }
        }
      `}</style>
      {/* Wadah isi utama halaman */}
      <div className="p-6 bg-bg-surface flex flex-col gap-6 min-h-full">

        {/* Baris header judul halaman, status koneksi Edge ALPR, dan tombol refresh */}
        <div className="flex flex-wrap justify-between items-end gap-4 border-b border-surface-container-highest pb-4">
          <div>
            <h1 className="text-4xl font-bold text-on-surface tracking-tight">{t('gate.title', 'Live OCR Feed')}</h1>
            <p className="text-text-muted font-mono text-sm mt-1">
              GATE_CLUSTER // {totalOnline} {lang === 'en' ? 'ACTIVE CAMERAS' : 'KAMERA AKTIF'} {totalOffline > 0 && `• ${totalOffline} OFFLINE`}
              {lastRefresh && <span className="ml-3 text-[#5d8099]">{t('gate.lastUpdate', 'Pembaruan terakhir')}: {lastRefresh}</span>}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {/* Lencana status koneksi langsung ke layanan kamera Edge ALPR */}
            <span className={`flex items-center gap-1.5 text-xs font-mono px-3 py-1.5 rounded border ${alprStatus.online ? 'text-eco-success bg-eco-success/10 border-eco-success/30' : 'text-on-surface-variant bg-surface-container border-outline-variant/40'}`}>
              <span className={`w-1.5 h-1.5 rounded-full ${alprStatus.online ? 'bg-eco-success animate-pulse' : 'bg-outline-variant'}`}></span>
              {alprStatus.online
                ? `${t('gate.alprLive', 'KAMERA ALPR AKTIF')} (${alprStatus.state || 'STANDBY'})`
                : t('gate.alprOffline', 'KAMERA ALPR MATI')}
            </span>

            {/* Pilihan mode penayangan live feed ketika layanan kamera ALPR sedang menyala */}
            {alprStatus.online && (
              <div className="flex items-center bg-surface-container p-0.5 rounded border border-outline-variant/40 text-xs font-mono">
                <button
                  type="button"
                  onClick={() => handleToggleFeedMode('ACTIVE')}
                  className={`px-2.5 py-1 rounded transition-colors ${feedDisplayMode === 'ACTIVE' ? 'bg-primary-container text-on-primary-container font-bold' : 'text-on-surface-variant hover:text-on-surface'}`}
                >
                  {t('gate.feedModeActive', 'Gerbang Aktif')}
                </button>
                <button
                  type="button"
                  onClick={() => handleToggleFeedMode('ALL')}
                  className={`px-2.5 py-1 rounded transition-colors ${feedDisplayMode === 'ALL' ? 'bg-primary-container text-on-primary-container font-bold' : 'text-on-surface-variant hover:text-on-surface'}`}
                >
                  {t('gate.feedModeAll', 'Semua Gerbang ON')}
                </button>
              </div>
            )}

            {/* Lencana ringkasan status online dan offline kamera di basis data */}
            <div className="flex gap-2">
              <span className="flex items-center gap-1.5 text-xs font-mono text-eco-success bg-eco-success/10 border border-eco-success/20 px-3 py-1.5 rounded">
                <span className="w-1.5 h-1.5 rounded-full bg-eco-success animate-pulse"></span>
                {totalOnline} Online
              </span>
              {totalOffline > 0 && (
                <span className="flex items-center gap-1.5 text-xs font-mono text-red-400 bg-red-950/30 border border-red-700/40 px-3 py-1.5 rounded">
                  <span className="w-1.5 h-1.5 rounded-full bg-red-500"></span>
                  {totalOffline} Offline
                </span>
              )}
            </div>

            {/* Tombol konfigurasi alamat IP kamera ALPR laptop */}
            <button
              type="button"
              onClick={() => { setTempLaptopUrl(laptopUrl); setShowConfigModal(true); }}
              className="bg-surface-container hover:bg-surface-container-high text-on-surface border border-outline-variant/40 px-3 py-1.5 rounded text-xs font-mono font-bold transition-all flex items-center gap-1.5"
              title={t('gate.alprConfigTitle', 'Konfigurasi Alamat Kamera ALPR')}
            >
              <span className="material-symbols-outlined text-[16px]">settings_ethernet</span>
              {t('gate.alprConfigBtn', 'IP Kamera')}
            </button>

            {/* Tombol manual untuk menyegarkan data feed dan menyambung ulang stream kamera */}
            <button
              onClick={() => fetchAll(true)}
              disabled={isLoading}
              className="bg-primary-container text-on-primary-container hover:brightness-110 disabled:opacity-50 px-3 py-1.5 rounded text-sm font-mono font-bold transition-all flex items-center gap-1.5"
            >
              <span className={`material-symbols-outlined text-[16px] ${isLoading ? 'animate-spin' : ''}`}>refresh</span>
              {t('gate.refreshFeed', 'REFRESH FEED')}
            </button>
          </div>
        </div>

        {/* Grid 4 kamera ANPR gerbang masuk dan keluar */}
        {isLoading && kameraList.length === 0 ? (
          <div className="h-[600px] flex items-center justify-center text-text-muted font-mono text-sm">
            <span className="material-symbols-outlined animate-spin mr-2">progress_activity</span>
            {t('dash.loadingCamera', 'Memuat data kamera...')}
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5" style={{ height: '600px' }}>
            {/* Looping untuk merender masing-masing kartu feed kamera */}
            {kameraList.map(kam => (
              <CameraCard
                key={kam.idKamera}
                kamera={kam}
                deteksiTerbaru={getDeteksiTerakhir(kam.idKamera)}
                alprStatus={alprStatus}
                showLiveFeed={shouldShowLiveFeed(kam)}
                streamVersion={streamVersion}
              />
            ))}
          </div>
        )}

        {/* Bagian panel Activity Stream rekam jejak deteksi plat nomor */}
        <div className="bg-surface-container rounded-xl border border-surface-container-highest p-5">
          <div className="flex justify-between items-center border-b border-surface-container-highest pb-3 mb-3">
            <h3 className="font-mono text-sm text-on-surface font-bold tracking-wider">
              {t('gate.activityStreamTitle', 'Activity Stream — Log Deteksi Plat')}
            </h3>
            <span className="text-xs text-text-muted font-mono">
              {logDeteksi.length > 0 ? `${logDeteksi.length} ${t('gate.recordsSuffix', 'REKAMAN')}` : (lang === 'en' ? 'NO DATA YET' : 'BELUM ADA DATA')}
            </span>
          </div>

          {/* Tampilan pesan kosong jika log deteksi belum ada data */}
          {logDeteksi.length === 0 ? (
            <div className="py-8 text-center text-text-muted font-mono text-xs">
              <span className="material-symbols-outlined text-[40px] mb-2 block opacity-30">history</span>
              {t('gate.noPlateLogs', 'Belum ada log deteksi plat. Simulasi ALPR akan mengisi tabel ini.')}
            </div>
          ) : (
            // Daftar baris log deteksi plat nomor
            <div className="flex flex-col gap-1">
              {logDeteksi.slice(0, 20).map((log, i) => {
                const isGagal = log.hasilDeteksi === 'GAGAL';
                const kamInfo = KAMERA_LABELS[log.kameraAsal?.idKamera];
                const kameraLabel = kamInfo ? (lang === 'en' ? kamInfo.en : kamInfo.id) : (log.kameraAsal?.idKamera || '-');
                return (
                  <div
                    key={log.idLogDeteksi || i}
                    className={`flex items-center justify-between py-2 border-b border-surface-container-lowest hover:bg-surface-container-high px-2 rounded transition-colors ${isGagal ? 'bg-alert-anomaly/5 border-l-2 border-l-alert-anomaly' : ''}`}
                  >
                    <div className="flex items-center gap-4">
                      {/* Waktu deteksi jam dan menit */}
                      <span className="font-mono text-xs text-text-muted">
                        {log.waktuDeteksi ? new Date(log.waktuDeteksi).toLocaleTimeString('id-ID') : '-'}
                      </span>
                      {/* Nomor plat kendaraan terdeteksi */}
                      <span className={`px-2 py-0.5 rounded text-xs font-mono border ${isGagal ? 'text-alert-anomaly border-alert-anomaly/30 bg-surface-container-highest' : 'text-primary border-surface-variant bg-surface-container-highest'}`}>
                        {log.kendaraanTerdeteksi?.platNomor || t('gate.unreadable', 'TIDAK TERBACA')}
                      </span>
                      {/* Label identitas kamera penangkap */}
                      <span className="text-xs text-on-surface-variant">{kameraLabel}</span>
                      {/* Arah pergerakan kendaraan (MASUK/KELUAR) */}
                      <span className="text-xs text-[#5d8099] font-mono">{translateGateDirection(log.arah, lang)}</span>
                    </div>
                    <div className="flex items-center gap-3">
                      {/* Persentase skor keyakinan OCR */}
                      {log.confidenceScore && (
                        <span className="text-xs font-mono text-[#5d8099]">
                          {(log.confidenceScore * 100).toFixed(1)}%
                        </span>
                      )}
                      {/* Status hasil pembacaan plat nomor */}
                      <span className={`text-xs font-mono ${isGagal ? 'text-alert-anomaly' : 'text-eco-success'}`}>
                        {translateDetectionResult(log.hasilDeteksi, lang)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Modal Konfigurasi Alamat IP Microservice Kamera ALPR */}
      {showConfigModal && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-surface-container border border-outline-variant rounded-xl p-6 w-full max-w-md shadow-2xl">
            <div className="flex items-center justify-between mb-3 pb-3 border-b border-surface-container-highest">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-primary">videocam</span>
                <h3 className="font-mono font-bold text-sm text-on-surface">
                  {t('gate.alprConfigTitle', 'Konfigurasi Alamat Kamera ALPR')}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowConfigModal(false)}
                className="text-text-muted hover:text-on-surface"
              >
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            </div>
            <p className="text-xs text-text-muted mb-4 leading-relaxed">
              {t('gate.alprConfigDesc', 'Kosongkan untuk memakai konfigurasi default backend (application.properties), atau masukkan URL Edge ALPR Laptop (misal http://192.168.1.50:5001).')}
            </p>
            <form onSubmit={handleSaveLaptopUrl} className="flex flex-col gap-4">
              <input
                type="text"
                value={tempLaptopUrl}
                onChange={(e) => setTempLaptopUrl(e.target.value)}
                placeholder={alprStatus?.alprBaseUrl || 'http://127.0.0.1:5001'}
                className="w-full bg-bg-surface border border-outline-variant rounded-lg px-3 py-2 text-sm font-mono text-on-surface focus:outline-none focus:border-primary"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowConfigModal(false)}
                  className="px-4 py-1.5 rounded-lg text-xs font-mono border border-outline-variant text-on-surface-variant hover:bg-surface-container-high"
                >
                  {t('gate.alprConfigCancel', 'Batal')}
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-lg text-xs font-mono font-bold bg-primary-container text-on-primary-container hover:brightness-110"
                >
                  {t('gate.alprConfigSave', 'Simpan & Hubungkan')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppLayout>
  );
}
