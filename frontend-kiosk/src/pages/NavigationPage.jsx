// Import hook useNavigate dan useLocation dari react-router-dom untuk manipulasi dan akses state navigasi
import { useNavigate, useLocation } from 'react-router-dom';
// Import hook useCallback, useEffect, useMemo, dan useState dari react untuk lifecycle, memo, callback, dan state
import { useCallback, useEffect, useMemo, useState } from 'react';
// Import logo resmi Smart Parking
import logoSmartParking from '../assets/Logo.png';
// Import komponen IotModeBanner untuk menampilkan indikator mode simulasi dan status koneksi MQTT
import IotModeBanner from '../components/IotModeBanner';
// Import komponen AllocationFloorPlan arsitektural SketchUp 2D dengan lintasan panah berjalan modern
import AllocationFloorPlan from '../components/AllocationFloorPlan';

// Kumpulan ikon SVG modern standar Figma/Lucide untuk bilah navigasi & panel aksi kios
function TimerIcon({ className = 'w-4 h-4' }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <line x1="10" x2="14" y1="2" y2="2" />
      <line x1="12" x2="15" y1="14" y2="11" />
      <circle cx="12" cy="14" r="8" />
    </svg>
  );
}

function ArrowLeftIcon({ className = 'w-4 h-4' }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m12 19-7-7 7-7" />
      <path d="M19 12H5" />
    </svg>
  );
}

function ArrowRightIcon({ className = 'w-4 h-4' }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 12h14" />
      <path d="m12 5 7 7-7 7" />
    </svg>
  );
}

function CheckCircleIcon({ className = 'w-6 h-6' }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="10" />
      <path d="m9 12 2 2 4-4" />
    </svg>
  );
}

function NavigationRouteIcon({ className = 'w-5 h-5' }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polygon points="3 11 22 2 13 21 11 13 3 11" />
    </svg>
  );
}

function RadioSensorIcon({ className = 'w-4 h-4' }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4.9 19.1C1 15.2 1 8.8 4.9 4.9" />
      <path d="M7.8 16.2c-2.3-2.3-2.3-6.1 0-8.5" />
      <circle cx="12" cy="12" r="2" />
      <path d="M16.2 7.8c2.3 2.3 2.3 6.1 0 8.5" />
      <path d="M19.1 4.9C23 8.8 23 15.1 19.1 19" />
    </svg>
  );
}

function TerminalIcon({ className = 'w-4 h-4' }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polyline points="4 17 10 11 4 5" />
      <line x1="12" x2="20" y1="19" y2="19" />
    </svg>
  );
}

function CopyIcon({ className = 'w-3.5 h-3.5' }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect width="14" height="14" x="8" y="8" rx="2" ry="2" />
      <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
    </svg>
  );
}

function CheckIcon({ className = 'w-3.5 h-3.5' }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}

// Deklarasi fungsi komponen publik NavigationPage untuk visualisasi denah alokasi slot & panah navigasi modern
export default function NavigationPage() {
  const navigate = useNavigate();
  const location = useLocation();

  // Membaca data slot tujuan, plat nomor, jenis kendaraan, dan penanda asal pemicu tombol fisik IoT
  const { slotData, platNomor, jenisKendaraan = 'MOBIL', fromIotButton = false } = location.state || {};
  const targetSlot = slotData?.idSlotDialokasikan || 'B1-01';
  const prefixZona = targetSlot.split('-')[0] || 'B1';
  const targetLantai = Number.parseInt(prefixZona.replace(/^\D+/, ''), 10) || 1;
  const normalizedJenis = (prefixZona.startsWith('M') || String(jenisKendaraan).toUpperCase() === 'MOTOR')
    ? 'MOTOR'
    : 'MOBIL';
  const jalurKembali = normalizedJenis === 'MOTOR' ? '/motor' : '/';

  const formatSlotDisplay = (id) => (id ? id.replace(/^M(\d+)/, 'B$1') : '');

  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [isParked, setIsParked] = useState(false);
  const [copied, setCopied] = useState(false);
  // Data real-time seluruh slot dan status sensor IoT untuk digambarkan pada denah 2D
  const [liveSlots, setLiveSlots] = useState([]);
  const [sensorList, setSensorList] = useState([]);
  // State hitung mundur kembali otomatis ke layar gerbang masuk setelah sensor fisik HC-SR04 mengonfirmasi kedatangan
  const [autoReturnSeconds, setAutoReturnSeconds] = useState(4);
  // State status integrasi diorama IoT yang diterima dari komponen IotModeBanner
  const [iotStatus, setIotStatus] = useState({
    mode: fromIotButton ? 'IOT_DIORAMA' : 'FULL_APP',
    mqttConnected: false,
    fullMobil: false,
    fullMotor: false,
    loaded: false,
  });

  // Callback memoize untuk menerima pembaruan status mode IoT dari IotModeBanner
  const handleIotStatusChange = useCallback((statusObj) => {
    setIotStatus(statusObj);
  }, []);

  // Evaluasi apakah halaman navigasi saat ini berjalan dalam mode Diorama IoT fisik
  const isIotDiorama = iotStatus.loaded ? iotStatus.mode === 'IOT_DIORAMA' : Boolean(fromIotButton);

  // Timer stopwatch durasi perjalanan menuju slot parkir
  useEffect(() => {
    if (isParked) return;
    const interval = setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(interval);
  }, [isParked]);

  // Polling status slot & kesehatan sensor ke backend (GET /api/monitoring/slots & /api/hardware/sensor)
  useEffect(() => {
    let isMounted = true;

    const checkSlotStatus = async () => {
      try {
        const [slotsRes, sensorRes] = await Promise.allSettled([
          fetch('/api/monitoring/slots', { cache: 'no-store' }),
          fetch('/api/hardware/sensor', { cache: 'no-store' }),
        ]);

        if (isMounted && slotsRes.status === 'fulfilled' && slotsRes.value.ok) {
          const slots = await slotsRes.value.json();
          if (Array.isArray(slots)) {
            setLiveSlots(slots);
            const target = slots.find((s) => s.idSlot === targetSlot);
            // Jika sensor fisik/virtual telah mengubah status slot tujuan dari DIPESAN menjadi TERISI, konfirmasi tiba
            if (!isParked && target && target.statusSlot === 'TERISI') {
              setIsParked(true);
            }
          }
        }

        if (isMounted && sensorRes.status === 'fulfilled' && sensorRes.value.ok) {
          const sensors = await sensorRes.value.json();
          if (Array.isArray(sensors)) {
            setSensorList(sensors);
          }
        }
      } catch (e) {
        console.error('Gagal polling status slot:', e);
      }
    };

    checkSlotStatus();
    const pollInterval = setInterval(checkSlotStatus, isIotDiorama ? 2000 : 1500);
    return () => {
      isMounted = false;
      clearInterval(pollInterval);
    };
  }, [targetSlot, isParked, isIotDiorama]);

  // Hook useEffect hitung mundur otomatis kembali ke ScanPage saat sensor HC-SR04 fisik telah mengonfirmasi kedatangan di mode IOT_DIORAMA
  useEffect(() => {
    if (!isParked || !isIotDiorama) return;

    const countdownInterval = setInterval(() => {
      setAutoReturnSeconds((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);

    const redirectTimer = setTimeout(() => {
      navigate(jalurKembali);
    }, 4000);

    return () => {
      clearInterval(countdownInterval);
      clearTimeout(redirectTimer);
    };
  }, [isParked, isIotDiorama, navigate, jalurKembali]);

  const formatTime = (secs) => {
    const mins = Math.floor(secs / 60);
    const remainingSecs = secs % 60;
    return `${mins.toString().padStart(2, '0')}:${remainingSecs.toString().padStart(2, '0')}`;
  };

  const curlCommand = `curl -X POST "http://localhost:8081/api/monitoring/webhook?idSlot=${targetSlot}&statusSensor=TERISI"`;

  const copyCurl = () => {
    navigator.clipboard.writeText(curlCommand);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  const triggerWebhookDirectly = async () => {
    try {
      await fetch(`/api/monitoring/webhook?idSlot=${encodeURIComponent(targetSlot)}&statusSensor=TERISI`, {
        method: 'POST',
      });
      setIsParked(true);
    } catch (e) {
      console.error('Gagal trigger webhook langsung:', e);
    }
  };

  // Susun daftar 16 slot terurut pada lantai & kategori yang sama (dengan fallback presisi bila data belum tiba)
  const floorSlots = useMemo(() => {
    const offMap = new Set(
      sensorList
        .filter((s) => String(s.statusSensor || '').toUpperCase() === 'OFF')
        .map((s) => s.slotDipantau?.idSlot)
        .filter(Boolean)
    );

    const matching = liveSlots
      .filter((s) => {
        const sJenis = (s.jenisKendaraan || (String(s.idSlot).startsWith('M') ? 'MOTOR' : 'MOBIL')).toUpperCase();
        return (s.lantai || 1) === targetLantai && sJenis === normalizedJenis;
      })
      .sort((a, b) => a.idSlot.localeCompare(b.idSlot, undefined, { numeric: true, sensitivity: 'base' }));

    const baseList = matching.length > 0
      ? matching
      : Array.from({ length: 16 }, (_, idx) => {
          const num = String(idx + 1).padStart(2, '0');
          const idSlot = `${prefixZona}-${num}`;
          return {
            idSlot,
            lantai: targetLantai,
            jenisKendaraan: normalizedJenis,
            statusSlot: idSlot === targetSlot ? (isParked ? 'TERISI' : 'DIPESAN') : 'KOSONG',
          };
        });

    return baseList.map((slot) => ({
      ...slot,
      _isSensorOff: offMap.has(slot.idSlot),
    }));
  }, [liveSlots, sensorList, targetLantai, normalizedJenis, prefixZona, targetSlot, isParked]);

  // Informasi baris letak bay tujuan (Baris Atas: indeks 0..7, Baris Bawah: indeks 8..15) untuk teks panduan jelas
  const targetBayIdx = floorSlots.findIndex((s) => s.idSlot === targetSlot);
  const bayRowHint = targetBayIdx >= Math.ceil(floorSlots.length / 2) ? 'Baris Bawah' : 'Baris Atas';

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden select-none text-slate-100 relative">
      {/* Header navigasi peta modern */}
      <header className="kiosk-header flex flex-wrap justify-between items-center gap-3 w-full px-5 sm:px-6 py-3 relative z-10 shrink-0">
        <div className="flex items-center gap-3">
          <img src={logoSmartParking} alt="Smart Parking" className="w-8 h-8 object-contain" />
          <div className="flex flex-col leading-tight">
            <span className="text-sm font-bold text-white tracking-tight">Denah Navigasi Alokasi Slot</span>
            <span className="text-[11px] text-emerald-400 font-medium">Panduan Slot Parkir Real-Time</span>
          </div>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          {/* Lencana indikator mode simulasi / Diorama IoT dan status koneksi broker MQTT */}
          <IotModeBanner jenis={normalizedJenis} onStatusChange={handleIotStatusChange} />

          {/* Lencana stopwatch perjalanan */}
          <div className={`flex items-center gap-2 px-3.5 py-1.5 rounded-full border text-xs font-semibold ${
            isParked
              ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300'
              : 'bg-amber-500/15 border-amber-400/35 text-amber-300'
          }`}>
            <TimerIcon className="w-4 h-4" />
            <span className="font-mono font-bold tabular-nums">{formatTime(elapsedSeconds)}</span>
            <span className="text-[10px] uppercase tracking-wider">
              {isParked ? 'Tiba' : 'Menuju Slot'}
            </span>
          </div>

          {/* Info plat nomor & target slot */}
          <div className="kiosk-pill flex items-center gap-3 px-4 py-1.5 rounded-full text-xs">
            <span className="text-slate-400">
              Plat: <strong className="font-mono text-sky-300 ml-1">{platNomor || 'D 1234 SPCT'}</strong>
            </span>
            <span className="w-px h-3.5 bg-white/15" />
            <span className="text-slate-400">
              Slot: <strong className="font-mono text-emerald-400 ml-1">{formatSlotDisplay(targetSlot)}</strong>
            </span>
          </div>

          {/* Tombol kembali */}
          <button
            type="button"
            onClick={() => navigate(jalurKembali)}
            className="kiosk-pill hover:bg-white/[0.1] text-slate-200 hover:text-white px-3.5 py-1.5 rounded-full transition-colors text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowLeftIcon className="w-4 h-4" />
            <span>Kembali</span>
          </button>
        </div>
      </header>

      {/* Konten utama denah visualisasi 2D arsitektural SketchUp + lintasan panah berjalan modern */}
      <main className="flex-1 min-h-0 relative overflow-hidden flex items-center justify-center px-4 sm:px-6 py-3">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-60 bg-[size:24px_24px] bg-[linear-gradient(to_right,rgba(56,189,248,0.04)_1px,transparent_1px),linear-gradient(to_bottom,rgba(56,189,248,0.04)_1px,transparent_1px)]"
        />

        <div className="relative z-10 w-full max-w-6xl max-h-full flex flex-col justify-center">
          <AllocationFloorPlan
            slots={floorSlots}
            targetSlot={targetSlot}
            jenisKendaraan={normalizedJenis}
            lantai={targetLantai}
            platNomor={platNomor || 'D 1234 SPCT'}
            isParked={isParked}
          />
        </div>
      </main>

      {/* Footer status kedatangan atau instruksi rute & simulasi sensor webhook */}
      <footer className="w-full pb-4 pt-1 flex flex-col items-center gap-2 relative z-10 px-5 sm:px-6 shrink-0">
        {isParked ? (
          <div className="w-full max-w-6xl bg-emerald-500/15 border border-emerald-400/45 text-emerald-200 py-3 px-5 rounded-2xl flex items-center justify-between gap-4 shadow-[0_12px_32px_rgba(16,185,129,0.22)] backdrop-blur-xl">
            <div className="flex items-center gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center shrink-0">
                <CheckCircleIcon className="w-6 h-6 text-emerald-300" />
              </div>
              <div>
                <div className="text-sm sm:text-base font-bold text-white">
                  {isIotDiorama
                    ? `Kendaraan Tiba di Slot ${formatSlotDisplay(targetSlot)} (Sensor IoT Terkonfirmasi)!`
                    : `Kendaraan Telah Tiba di Slot ${formatSlotDisplay(targetSlot)}!`}
                </div>
                <div className="text-xs text-emerald-200/85">
                  Waktu tempuh aktual: <strong className="font-mono tabular-nums">{elapsedSeconds} detik</strong> ({formatTime(elapsedSeconds)}) tercatat & diakumulasikan ke metrik reduksi CO₂.
                  {isIotDiorama && (
                    <span className="ml-1.5 text-emerald-300 font-semibold">
                      • Kembali otomatis ke gerbang masuk dalam {autoReturnSeconds} dtk...
                    </span>
                  )}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => navigate(jalurKembali)}
              className="kiosk-btn-entry px-5 py-2.5 rounded-xl text-xs font-bold cursor-pointer flex items-center gap-1.5 shrink-0"
            >
              <span>Selesai</span>
              <ArrowRightIcon className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <div className="w-full max-w-6xl flex flex-col gap-2">
            <div className="kiosk-surface py-2.5 px-5 rounded-2xl flex flex-wrap items-center justify-between gap-3 border-emerald-400/30">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-400/35 flex items-center justify-center shrink-0">
                  <NavigationRouteIcon className="w-4 h-4 text-emerald-300" />
                </div>
                <span className="text-sm sm:text-[15px] font-semibold text-white tracking-wide">
                  Masuk dari Gerbang Kanan & ikuti panah hijau menuju{' '}
                  <span className="font-mono font-bold text-emerald-300">{formatSlotDisplay(targetSlot)}</span>{' '}
                  <span className="text-xs font-mono text-slate-400">
                    (Lantai {targetLantai} · {bayRowHint})
                  </span>
                </span>
              </div>
              <div className="flex items-center gap-2 text-xs bg-slate-950/70 px-3.5 py-1.5 rounded-full border border-white/10 shrink-0">
                <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping" />
                <span className="text-slate-400">Durasi:</span>
                <strong className="text-amber-300 font-mono tabular-nums text-sm">{formatTime(elapsedSeconds)}</strong>
              </div>
            </div>

            {/* Tampilan konteks bawah peta: status menunggu sensor HC-SR04 fisik saat IOT_DIORAMA, atau panel simulasi webhook saat FULL_APP */}
            {isIotDiorama ? (
              <div className="kiosk-pill rounded-2xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-4 text-xs border border-sky-400/30 bg-sky-500/10">
                <div className="flex items-center gap-2.5 text-sky-200">
                  <RadioSensorIcon className="w-4 h-4 text-sky-300 animate-pulse shrink-0" />
                  <span className="font-medium">
                    Menunggu sensor ultrasonik fisik mendeteksi kendaraan di slot tujuan{' '}
                    <strong className="font-mono text-emerald-300">{formatSlotDisplay(targetSlot)}</strong>...
                  </span>
                </div>
                <span className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/15 border border-amber-400/35 text-amber-200 font-mono text-[10px] font-bold uppercase tracking-wider">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-ping" />
                  HC-SR04 AKTIF • LED KUNING
                </span>
              </div>
            ) : (
              /* Kotak bantuan simulasi webhook sensor IoT khusus mode FULL_APP */
              <div className="kiosk-pill rounded-2xl px-4 py-2 flex flex-wrap items-center justify-between gap-4 text-xs">
                <div className="flex items-center gap-2 overflow-hidden text-slate-300">
                  <TerminalIcon className="w-4 h-4 text-sky-400 shrink-0" />
                  <span className="text-slate-400 font-semibold shrink-0">Webhook:</span>
                  <code className="text-sky-300 font-mono text-[11px] truncate bg-slate-950/70 px-2.5 py-1 rounded-lg border border-white/[0.06]">
                    {curlCommand}
                  </code>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={copyCurl}
                    className="bg-white/[0.06] hover:bg-white/[0.12] text-slate-200 px-3 py-1.5 rounded-xl border border-white/10 transition-colors flex items-center gap-1.5 cursor-pointer font-semibold"
                    title="Salin Perintah cURL"
                  >
                    {copied ? <CheckIcon className="w-3.5 h-3.5 text-emerald-400" /> : <CopyIcon className="w-3.5 h-3.5" />}
                    <span>{copied ? 'Tersalin' : 'Salin'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={triggerWebhookDirectly}
                    className="kiosk-btn-entry px-3.5 py-1.5 rounded-xl flex items-center gap-1.5 cursor-pointer font-semibold"
                    title="Klik untuk simulasi tiba tanpa buka terminal"
                  >
                    <RadioSensorIcon className="w-3.5 h-3.5" />
                    <span>Simulasi Tiba</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </footer>
    </div>
  );
}
