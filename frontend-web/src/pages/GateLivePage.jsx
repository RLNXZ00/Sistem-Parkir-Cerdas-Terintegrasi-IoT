// =================================================================================================
// [MODUL ANTARMUKA: PETUGAS LAPANGAN — OPERASIONAL GERBANG] — Rute: /gate-live
// Catatan Pengubahan Teks UI:
//   Label tampilan halaman ini merujuk pada kunci `'gate.*'` di `src/i18n/translations.js`.
// =================================================================================================
// Import hook useState, useEffect, useCallback, dan useRef dari pustaka react untuk state dan lifecycle
import { useState, useEffect, useCallback, useRef } from 'react';
// Import ikon SVG standar modern (Lucide) untuk tampilan kamera dan status gerbang
import {
  Cctv,
  History,
  Loader2,
  Network,
  ParkingSquare,
  RefreshCw,
  Video,
  VideoOff,
  X,
} from 'lucide-react';
// Import komponen AppLayout sebagai kerangka halaman aplikasi web
import AppLayout from '../components/AppLayout';
// Import komponen panel konfirmasi Payment Gateway QRIS OLED untuk petugas gerbang keluar
import QrisExitConfirmationCard from '../components/QrisExitConfirmationCard';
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

// Objek konfigurasi gaya tampilan visual status deteksi kamera ANPR yang nyaman di mata
const statusStyles = {
  success: { labelKey: 'gate.statusReadable',   defaultLabel: 'TERBACA',      cls: 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30', dot: 'bg-emerald-400', border: 'border-outline-variant/60' },
  anomaly: { labelKey: 'gate.statusBalanceLow', defaultLabel: 'SALDO KURANG', cls: 'bg-rose-500/15 text-rose-400 border border-rose-500/35',         dot: 'bg-rose-400',    border: 'border-rose-500/45' },
  idle:    { labelKey: null,                    defaultLabel: 'IDLE',         cls: 'bg-white/10 text-slate-300 border border-white/15',               dot: 'bg-slate-400',   border: 'border-outline-variant/60' },
  offline: { labelKey: null,                    defaultLabel: 'OFFLINE',      cls: 'bg-rose-950/60 text-rose-300 border border-rose-500/40',         dot: 'bg-rose-500',    border: 'border-rose-500/45' },
};

// Komponen pembantu CameraCard untuk merender siaran langsung kamera gerbang dan HUD OCR
function CameraCard({ kamera, deteksiTerbaru, alprStatus, showLiveFeed, liveFrameUrl }) {
  // Mengambil helper translasi t dan kode bahasa aktif lang dari LanguageContext
  const { t, lang } = useLanguage();

  // Evaluasi boolean apakah perangkat kamera berstatus mati (OFF) di basis data
  const isOffline = kamera.statusKamera === 'OFF';
  // Evaluasi boolean apakah frame siaran langsung dari Edge ALPR layak ditampilkan di kartu ini
  const isLiveVisible = !isOffline && showLiveFeed && Boolean(alprStatus?.online) && Boolean(liveFrameUrl);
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
  // Mengembalikan elemen JSX kartu visual kamera live OCR
  return (
    // Wadah kartu kamera monitor bersih dengan border natural dan bayangan lembut
    <div className={`relative isolate z-0 bg-[#0b1016] rounded-xl border overflow-hidden shadow-md transition-colors ${isScanningHere ? 'border-amber-400/70 ring-1 ring-amber-400/30' : (isLiveVisible ? 'border-emerald-500/50' : style.border)}`}>
      {/* Lapisan video siaran langsung berbasis live frame JPEG anti-stuck ketika kamera gerbang ALPR menyala */}
      {isLiveVisible ? (
        <img
          src={liveFrameUrl}
          alt={cameraLabel}
          className="absolute inset-0 w-full h-full object-cover bg-black"
        />
      ) : (
        <div className="absolute inset-0 bg-[#0b1016] flex items-center justify-center">
          {isOffline ? (
            <VideoOff className="w-16 h-16 text-rose-500/30" strokeWidth={1.4} aria-hidden="true" />
          ) : hasDeteksi ? (
            <ParkingSquare className="w-16 h-16 text-slate-600/30" strokeWidth={1.4} aria-hidden="true" />
          ) : (
            <Cctv className="w-16 h-16 text-slate-600/25" strokeWidth={1.4} aria-hidden="true" />
          )}
        </div>
      )}

      {/* Animasi garis pemindai halus saat kamera online tetapi belum menampilkan video live */}
      {!isOffline && !isLiveVisible && (
        <div className="absolute inset-0 pointer-events-none overflow-hidden opacity-15">
          <div className="absolute w-full h-[2px] bg-gradient-to-r from-transparent via-emerald-400 to-transparent" style={{ animation: 'scan 3s linear infinite' }} />
        </div>
      )}
      {/* Lapisan aksen lembut saat terjadi anomali */}
      {styleKey === 'anomaly' && <div className="absolute inset-0 bg-rose-500/[0.06] pointer-events-none" />}

      {/* Bagian HUD atas kartu kamera memuat label lokasi, badge LIVE, dan status aktif */}
      <div className="absolute top-0 left-0 w-full p-3.5 flex justify-between items-start bg-gradient-to-b from-black/80 via-black/40 to-transparent z-[2]">
        <div className="flex items-center gap-2">
          <Video className={`w-3.5 h-3.5 ${isOffline ? 'text-rose-400' : isLiveVisible ? 'text-emerald-400' : hasDeteksi ? 'text-sky-400' : 'text-slate-400'}`} strokeWidth={1.9} aria-hidden="true" />
          <span className={`font-mono text-xs font-semibold tracking-wider ${isOffline ? 'text-rose-300' : 'text-slate-100'}`}>{cameraLabel}</span>
        </div>
        <div className="flex items-center gap-1.5 flex-wrap justify-end">
          {/* Lencana siaran langsung LIVE atau SCANNING saat terhubung ke Edge ALPR */}
          {isLiveVisible && (
            <span className={`px-2 py-0.5 rounded-md text-[10px] font-mono font-semibold tracking-wider backdrop-blur-sm flex items-center gap-1 ${isScanningHere ? 'bg-amber-500/20 text-amber-300 border border-amber-400/40' : 'bg-rose-600/90 text-white border border-rose-400/50'}`}>
              <span className={`w-1.5 h-1.5 rounded-full ${isScanningHere ? 'bg-amber-300 animate-pulse' : 'bg-white animate-pulse'}`} />
              {isScanningHere ? t('gate.scanningBadge', 'MEMINDAI') : t('gate.liveBadge', 'LIVE')}
            </span>
          )}
          <span className="font-mono text-[10px] text-slate-300 bg-black/60 px-2 py-0.5 rounded-md border border-white/10">{kamera.idKamera}</span>
          <span className={`px-2 py-0.5 rounded-md text-[10px] font-mono font-semibold tracking-wider backdrop-blur-sm flex items-center gap-1 ${style.cls}`}>
            <span className={`w-1.5 h-1.5 rounded-full ${style.dot}`} />
            {statusLabel}
          </span>
        </div>
      </div>

      {/* Bagian HUD bawah kartu kamera menampilkan hasil deteksi plat nomor dan tingkat keyakinan */}
      <div className="absolute bottom-0 left-0 w-full p-4 bg-gradient-to-t from-black/85 via-black/55 to-transparent z-[2]">
        {isOffline ? (
          <p className="font-mono text-xs text-rose-300 tracking-wider text-center">{t('gate.cameraOfflineMsg', 'KAMERA OFFLINE, PERLU PERAWATAN')}</p>
        ) : plateTampil ? (
          <div className="flex justify-between items-end">
            <div>
              <p className="text-[10px] text-slate-400 font-mono uppercase tracking-wider mb-0.5">{t('gate.lastPlate', 'Plat Terdeteksi Terakhir')}</p>
              <p className="font-mono text-xl font-bold tracking-wider text-slate-100">
                {plateTampil}
              </p>
            </div>
            <div className="text-right">
              <p className="text-[10px] text-slate-400 font-mono uppercase tracking-wider mb-0.5">{t('gate.confidence', 'Confidence')}</p>
              <p className="font-mono text-sm text-emerald-400 font-semibold">
                {confTampil ? `${(Number(confTampil) * 100).toFixed(1)}%` : 'N/A'}
              </p>
            </div>
          </div>
        ) : (
          <p className="font-mono text-xs text-slate-400 tracking-wider text-center">
            {isLiveVisible
              ? t('gate.waitingVehicle', 'MENUNGGU KENDARAAN…')
              : t('gate.alprWaitingService', 'MENUNGGU KAMERA ALPR MENYALA…')}
          </p>
        )}
      </div>

      {/* Garis bingkai halus jika deteksi teridentifikasi atau sedang memindai */}
      {(hasDeteksi || isScanningHere) && (
        <div className={`absolute inset-0 border m-5 rounded-lg pointer-events-none ${isScanningHere ? 'border-amber-400/45' : 'border-emerald-400/20'}`} />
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
  // State versi stream untuk memicu penyambungan ulang secara bersih saat tombol Muat Ulang ditekan
  const [streamVersion, setStreamVersion] = useState(1);
  // State Blob URL frame JPEG live tunggal bersama (dibagikan ke seluruh kartu kamera agar hanya 1 koneksi Wi-Fi)
  const [liveFrameUrl, setLiveFrameUrl] = useState(null);
  // Ref untuk melacak ObjectURL sebelumnya agar selalu dibersihkan (bebas kebocoran memori browser)
  const liveFrameUrlRef = useRef(null);
  // Ref untuk melacak transisi status online Edge ALPR agar stream otomatis menyambung saat kamera dinyalakan
  const prevAlprOnlineRef = useRef(false);
  // Ref penghitung kegagalan polling berturut-turut (anti-flicker: butuh 3x gagal berturut-turut sebelum dianggap OFFLINE)
  const alprFailStreakRef = useRef(0);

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
      const res = await fetch(`${API_BASE}/api/gate/alpr-status${query}`, { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        if (data.online) {
          alprFailStreakRef.current = 0;
          setAlprStatus(data);
          // Jika layanan ALPR baru saja beralih dari mati ke menyala, perbarui versi stream agar feed langsung tampil
          if (!prevAlprOnlineRef.current) {
            setStreamVersion(v => v + 1);
          }
          prevAlprOnlineRef.current = true;
        } else {
          // Terapkan histeresis anti-flicker: abaikan 1-2 kali jitter Wi-Fi sebelum memutus video stream
          alprFailStreakRef.current += 1;
          if (!prevAlprOnlineRef.current || alprFailStreakRef.current >= 3) {
            prevAlprOnlineRef.current = false;
            setAlprStatus(data);
          }
        }
      }
    } catch {
      alprFailStreakRef.current += 1;
      if (!prevAlprOnlineRef.current || alprFailStreakRef.current >= 3) {
        prevAlprOnlineRef.current = false;
        setAlprStatus(prev => ({ ...prev, online: false, cameraOpen: false, state: 'OFFLINE' }));
      }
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

  // Hook useEffect khusus untuk polling status hidup/mati kamera Edge ALPR setiap 4 detik (hemat bandwidth Wi-Fi)
  useEffect(() => {
    const alprInterval = setInterval(() => fetchAlprStatus(), 4000);
    return () => clearInterval(alprInterval);
  }, [fetchAlprStatus]);

  // Hook useEffect loop penarikan frame JPEG self-pacing via proxy HTTPS /api/gate/alpr-frame (anti-stuck & nol buffering)
  useEffect(() => {
    if (!alprStatus.online) {
      if (liveFrameUrlRef.current) {
        URL.revokeObjectURL(liveFrameUrlRef.current);
        liveFrameUrlRef.current = null;
      }
      setLiveFrameUrl(null);
      return;
    }

    let cancelled = false;
    let activeController = null;
    const laptopParam = laptopUrl && laptopUrl.trim()
      ? `&laptopUrl=${encodeURIComponent(laptopUrl.trim())}`
      : '';

    const pumpFrames = async () => {
      while (!cancelled) {
        // Jeda sejenak saat tab browser disembunyikan agar tidak membuang bandwidth Wi-Fi
        if (typeof document !== 'undefined' && document.hidden) {
          await new Promise(r => setTimeout(r, 300));
          continue;
        }

        const t0 = performance.now();
        activeController = new AbortController();
        const timeoutId = setTimeout(() => activeController.abort(), 2500);

        try {
          const res = await fetch(
            `${API_BASE}/api/gate/alpr-frame?t=${Date.now()}${laptopParam}`,
            { cache: 'no-store', signal: activeController.signal }
          );
          clearTimeout(timeoutId);

          if (!cancelled && res.ok) {
            const blob = await res.blob();
            if (!cancelled && blob.size > 0) {
              const nextUrl = URL.createObjectURL(blob);
              const prevUrl = liveFrameUrlRef.current;
              liveFrameUrlRef.current = nextUrl;
              setLiveFrameUrl(nextUrl);
              if (prevUrl) {
                setTimeout(() => URL.revokeObjectURL(prevUrl), 500);
              }
            }
          }
        } catch {
          clearTimeout(timeoutId);
          // Jika jaringan Wi-Fi sempat tersendat, tunggu sebentar lalu lanjutkan otomatis tanpa membeku
          if (!cancelled) {
            await new Promise(r => setTimeout(r, 400));
          }
        }

        // Jaga ritme halus ~14 FPS (minimal 70 ms antar frame) agar lancar tanpa membebani router Wi-Fi
        const elapsed = performance.now() - t0;
        const waitMs = Math.max(15, 70 - elapsed);
        if (!cancelled) {
          await new Promise(r => setTimeout(r, waitMs));
        }
      }
    };

    pumpFrames();

    return () => {
      cancelled = true;
      if (activeController) {
        activeController.abort();
      }
    };
  }, [alprStatus.online, laptopUrl, streamVersion]);

  // Bersihkan ObjectURL terakhir saat komponen GateLivePage dilepas
  useEffect(() => {
    return () => {
      if (liveFrameUrlRef.current) {
        URL.revokeObjectURL(liveFrameUrlRef.current);
        liveFrameUrlRef.current = null;
      }
    };
  }, []);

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
      <div className="p-6 bg-background flex flex-col gap-5 min-h-full">

        {/* Baris header judul halaman, status koneksi Edge ALPR, dan tombol refresh */}
        <div className="flex flex-wrap justify-between items-end gap-4 pb-4 border-b border-outline-variant/50">
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold text-on-surface tracking-tight leading-tight">{t('gate.title', 'Live OCR Feed')}</h1>
            <p className="text-[13px] text-on-surface-variant mt-1">
              <span>{lang === 'en' ? 'Live gate ANPR camera streams and OCR reads' : 'Siaran langsung kamera ANPR gerbang masuk/keluar dan hasil OCR'}</span>
              <span className="font-mono text-xs text-text-muted ml-2">
                · {totalOnline} {lang === 'en' ? 'active' : 'aktif'}{totalOffline > 0 ? ` · ${totalOffline} offline` : ''}
                {lastRefresh ? ` · ${t('gate.lastUpdate', 'Pembaruan terakhir')}: ${lastRefresh}` : ''}
              </span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {/* Lencana status koneksi langsung ke layanan kamera Edge ALPR */}
            <span className={`inline-flex items-center gap-1.5 h-9 text-xs font-mono px-3 rounded-lg border ${alprStatus.online ? 'spct-tone-emerald bg-emerald-500/10 border-emerald-500/25' : 'text-text-muted bg-surface-container border-outline-variant/50'}`}>
              <span className={`w-1.5 h-1.5 rounded-full ${alprStatus.online ? 'bg-emerald-500' : 'bg-outline-variant'}`} />
              {alprStatus.online
                ? `${t('gate.alprLive', 'KAMERA ALPR AKTIF')} (${alprStatus.state || 'STANDBY'})`
                : t('gate.alprOffline', 'KAMERA ALPR MATI')}
            </span>

            {/* Pilihan mode penayangan live feed ketika layanan kamera ALPR sedang menyala */}
            {alprStatus.online && (
              <div className="flex items-center bg-surface-container p-1 rounded-lg border border-outline-variant/50 text-xs">
                <button
                  type="button"
                  onClick={() => handleToggleFeedMode('ACTIVE')}
                  className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 ${feedDisplayMode === 'ACTIVE' ? 'spct-seg-active border font-semibold' : 'border border-transparent text-text-muted hover:text-on-surface'}`}
                >
                  {t('gate.feedModeActive', 'Gerbang Aktif')}
                </button>
                <button
                  type="button"
                  onClick={() => handleToggleFeedMode('ALL')}
                  className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 ${feedDisplayMode === 'ALL' ? 'spct-seg-active border font-semibold' : 'border border-transparent text-text-muted hover:text-on-surface'}`}
                >
                  {t('gate.feedModeAll', 'Semua Gerbang ON')}
                </button>
              </div>
            )}

            {/* Lencana ringkasan status online dan offline kamera di basis data */}
            <div className="flex gap-2">
              <span className="inline-flex items-center gap-1.5 h-9 text-xs font-mono spct-tone-emerald bg-emerald-500/10 border border-emerald-500/20 px-3 rounded-lg">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                {totalOnline} Online
              </span>
              {totalOffline > 0 && (
                <span className="inline-flex items-center gap-1.5 h-9 text-xs font-mono spct-tone-rose bg-rose-500/10 border border-rose-500/25 px-3 rounded-lg">
                  <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                  {totalOffline} Offline
                </span>
              )}
            </div>

            {/* Tombol konfigurasi alamat IP kamera ALPR laptop */}
            <button
              type="button"
              onClick={() => { setTempLaptopUrl(laptopUrl); setShowConfigModal(true); }}
              className="spct-btn-secondary h-9 px-3.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              title={t('gate.alprConfigTitle', 'Konfigurasi Alamat Kamera ALPR')}
            >
              <Network className="w-3.5 h-3.5 text-text-muted" strokeWidth={1.9} aria-hidden="true" />
              <span>{t('gate.alprConfigBtn', 'IP Kamera')}</span>
            </button>

            {/* Tombol manual untuk menyegarkan data feed dan menyambung ulang stream kamera */}
            <button
              type="button"
              onClick={() => fetchAll(true)}
              disabled={isLoading}
              className="spct-btn-primary disabled:opacity-50 h-9 px-3.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} strokeWidth={2} aria-hidden="true" />
              <span>{t('gate.refreshFeed', 'Muat Ulang')}</span>
            </button>
          </div>
        </div>

        {/* Panel Konfirmasi Payment Gateway QRIS Gerbang Keluar (OLED + Pembukaan Palang) */}
        <QrisExitConfirmationCard
          compact={false}
          onPaymentConfirmed={() => fetchAll(false)}
        />

        {/* Grid 4 kamera ANPR gerbang masuk dan keluar */}
        {isLoading && kameraList.length === 0 ? (
          <div className="h-[520px] flex items-center justify-center text-text-muted font-mono text-xs gap-2">
            <Loader2 className="w-5 h-5 animate-spin text-emerald-500" strokeWidth={2} aria-hidden="true" />
            <span>{t('dash.loadingCamera', 'Memuat data kamera…')}</span>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4" style={{ minHeight: '520px' }}>
            {/* Looping untuk merender masing-masing kartu feed kamera */}
            {kameraList.map(kam => (
              <CameraCard
                key={kam.idKamera}
                kamera={kam}
                deteksiTerbaru={getDeteksiTerakhir(kam.idKamera)}
                alprStatus={alprStatus}
                showLiveFeed={shouldShowLiveFeed(kam)}
                liveFrameUrl={liveFrameUrl}
              />
            ))}
          </div>
        )}

        {/* Bagian panel Activity Stream rekam jejak deteksi plat nomor */}
        <div className="dashboard-card rounded-xl border p-5">
          <div className="flex justify-between items-center border-b border-outline-variant/50 pb-3 mb-3">
            <h3 className="text-sm text-on-surface font-semibold">
              {t('gate.activityStreamTitle', 'Log Deteksi Plat')}
            </h3>
            <span className="text-xs text-text-muted font-mono">
              {logDeteksi.length > 0 ? `${logDeteksi.length} ${t('gate.recordsSuffix', 'REKAMAN')}` : (lang === 'en' ? 'NO DATA YET' : 'BELUM ADA DATA')}
            </span>
          </div>

          {/* Tampilan pesan kosong jika log deteksi belum ada data */}
          {logDeteksi.length === 0 ? (
            <div className="py-10 text-center text-text-muted text-xs flex flex-col items-center gap-2">
              <History className="w-8 h-8 opacity-35" strokeWidth={1.6} aria-hidden="true" />
              <span>{t('gate.noPlateLogs', 'Belum ada log deteksi plat. Data dari kamera ALPR akan muncul di sini.')}</span>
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
                    className={`flex items-center justify-between py-2 border-b border-outline-variant/30 hover:bg-surface-container/60 px-2.5 rounded-lg transition-colors ${isGagal ? 'bg-rose-500/[0.06] border-l-2 border-l-rose-500' : ''}`}
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      {/* Waktu deteksi jam dan menit */}
                      <span className="font-mono text-xs text-text-muted">
                        {log.waktuDeteksi ? new Date(log.waktuDeteksi).toLocaleTimeString('id-ID') : '-'}
                      </span>
                      {/* Nomor plat kendaraan terdeteksi */}
                      <span className={`px-2 py-0.5 rounded-md text-xs font-mono border ${isGagal ? 'spct-tone-rose border-rose-500/30 bg-rose-500/10' : 'spct-tone-emerald border-emerald-500/25 bg-emerald-500/10'}`}>
                        {log.kendaraanTerdeteksi?.platNomor || t('gate.unreadable', 'TIDAK TERBACA')}
                      </span>
                      {/* Label identitas kamera penangkap */}
                      <span className="text-xs text-on-surface-variant truncate">{kameraLabel}</span>
                      {/* Arah pergerakan kendaraan (MASUK/KELUAR) */}
                      <span className="text-xs text-text-muted font-mono">{translateGateDirection(log.arah, lang)}</span>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      {/* Persentase skor keyakinan OCR */}
                      {log.confidenceScore && (
                        <span className="text-xs font-mono text-text-muted">
                          {(log.confidenceScore * 100).toFixed(1)}%
                        </span>
                      )}
                      {/* Status hasil pembacaan plat nomor */}
                      <span className={`text-xs font-mono font-medium ${isGagal ? 'spct-tone-rose' : 'spct-tone-emerald'}`}>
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
          <div className="bg-surface border border-outline-variant/60 rounded-2xl p-6 w-full max-w-md shadow-2xl">
            <div className="flex items-center justify-between mb-3 pb-3 border-b border-outline-variant/50">
              <div className="flex items-center gap-2">
                <Video className="w-4 h-4 text-emerald-500" strokeWidth={1.9} aria-hidden="true" />
                <h3 className="font-semibold text-sm text-on-surface">
                  {t('gate.alprConfigTitle', 'Konfigurasi Alamat Kamera ALPR')}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowConfigModal(false)}
                aria-label="Tutup"
                className="w-7 h-7 rounded-lg flex items-center justify-center text-text-muted hover:text-on-surface hover:bg-surface-variant transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
              </button>
            </div>
            <p className="text-xs text-text-muted mb-4 leading-relaxed">
              {t('gate.alprConfigDesc', 'Kosongkan untuk memakai pengaturan bawaan backend (application.properties), atau isi alamat Edge ALPR Laptop (misal http://192.168.1.50:5001).')}
            </p>
            <form onSubmit={handleSaveLaptopUrl} className="flex flex-col gap-4">
              <input
                type="text"
                value={tempLaptopUrl}
                onChange={(e) => setTempLaptopUrl(e.target.value)}
                placeholder={alprStatus?.alprBaseUrl || 'http://127.0.0.1:5001'}
                className="w-full auth-input border rounded-lg px-3 py-2 text-sm font-mono transition-colors"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowConfigModal(false)}
                  className="spct-btn-secondary h-9 px-4 rounded-lg text-xs font-medium cursor-pointer"
                >
                  {t('gate.alprConfigCancel', 'Batal')}
                </button>
                <button
                  type="submit"
                  className="spct-btn-primary h-9 px-4 rounded-lg text-xs font-semibold cursor-pointer"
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
