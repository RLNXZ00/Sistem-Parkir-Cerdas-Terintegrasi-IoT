// Import hook useNavigate dan useLocation dari react-router-dom untuk manipulasi dan akses state navigasi
import { useNavigate, useLocation } from 'react-router-dom';
// Import hook useCallback, useEffect, dan useState dari react untuk lifecycle, callback, dan state
import { useCallback, useEffect, useState } from 'react';
// Import logo resmi Smart Parking
import logoSmartParking from '../assets/Logo.png';
// Import komponen IotModeBanner untuk menampilkan indikator mode simulasi dan status koneksi MQTT
import IotModeBanner from '../components/IotModeBanner';

// Deklarasi fungsi komponen publik NavigationPage untuk visualisasi rute graf A* dan panduan slot parkir
export default function NavigationPage() {
  const navigate = useNavigate();
  const location = useLocation();

  // Membaca data slot tujuan, plat nomor, jenis kendaraan, dan penanda asal pemicu tombol fisik IoT
  const { slotData, platNomor, jenisKendaraan = 'MOBIL', fromIotButton = false } = location.state || {};
  const targetSlot = slotData?.idSlotDialokasikan || 'B1-01';
  const prefixZona = targetSlot.split('-')[0] || 'B1';
  const jalurKembali = jenisKendaraan === 'MOTOR' ? '/motor' : '/';
  const ruteKoordinat = slotData?.urutan || [];

  const formatSlotDisplay = (id) => (id ? id.replace(/^M(\d+)/, 'B$1') : '');

  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [isParked, setIsParked] = useState(false);
  const [copied, setCopied] = useState(false);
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

  // Polling status slot ke backend (GET /api/monitoring/slots) tiap 2 detik pada mode IOT_DIORAMA untuk mendeteksi sensor HC-SR04 fisik
  useEffect(() => {
    if (isParked) return;

    const checkSlotStatus = async () => {
      try {
        // Mengambil daftar status seluruh slot secara real-time tanpa cache peramban
        const res = await fetch('/api/monitoring/slots', { cache: 'no-store' });
        if (res.ok) {
          const slots = await res.json();
          const target = slots.find((s) => s.idSlot === targetSlot);
          // Jika sensor fisik/virtual telah mengubah status slot tujuan dari DIPESAN menjadi TERISI, konfirmasi tiba
          if (target && target.statusSlot === 'TERISI') {
            setIsParked(true);
          }
        }
      } catch (e) {
        console.error('Gagal polling status slot:', e);
      }
    };

    // Lakukan pengecekan awal segera lalu lanjutkan dengan interval 2000 ms (IOT_DIORAMA) atau 1500 ms (FULL_APP)
    checkSlotStatus();
    const pollInterval = setInterval(checkSlotStatus, isIotDiorama ? 2000 : 1500);
    return () => clearInterval(pollInterval);
  }, [targetSlot, isParked, isIotDiorama]);

  // Hook useEffect hitung mundur otomatis kembali ke ScanPage saat sensor HC-SR04 fisik telah mengonfirmasi kedatangan di mode IOT_DIORAMA
  useEffect(() => {
    // Hanya aktifkan auto-return ketika kendaraan sudah terdeteksi parkir dan berjalan pada mode IOT_DIORAMA
    if (!isParked || !isIotDiorama) return;

    // Kurangi hitung mundur tiap 1 detik
    const countdownInterval = setInterval(() => {
      setAutoReturnSeconds((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);

    // Jadwalkan perpindahan otomatis kembali ke layar gerbang masuk setelah 4 detik agar siap menerima kendaraan ke-2
    const redirectTimer = setTimeout(() => {
      navigate(jalurKembali);
    }, 4000);

    // Membersihkan interval dan timer apabila pengguna menekan tombol Selesai lebih awal atau komponen unmount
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
        method: 'POST'
      });
      setIsParked(true);
    } catch (e) {
      console.error('Gagal trigger webhook langsung:', e);
    }
  };

  // Daftar 16 slot parkir sebagai latar belakang denah visualisasi parkir
  const allSlots = Array.from({ length: 16 }, (_, i) => {
    const id = i + 1;
    const col = Math.floor((id + 1) / 2);
    const x = 20 * col;
    const y = (id % 2 !== 0) ? 30 : 70;
    const slotId = `${prefixZona}-${id.toString().padStart(2, '0')}`;
    return { id: slotId, x, y, isTarget: slotId === targetSlot };
  });

  const buildSvgPath = () => {
    if (!ruteKoordinat || ruteKoordinat.length === 0) return '';
    return `M ${ruteKoordinat.map((p) => `${p.x} ${p.y}`).join(' L ')}`;
  };

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden select-none text-slate-100 relative">
      {/* Animasi SVG lintasan rute A* dan pergerakan kendaraan */}
      <style>{`
        .map-grid {
          background-image:
            linear-gradient(to right, rgba(56, 189, 248, 0.05) 1px, transparent 1px),
            linear-gradient(to bottom, rgba(56, 189, 248, 0.05) 1px, transparent 1px);
          background-size: 24px 24px;
        }
        .glowing-route {
          filter: drop-shadow(0 0 6px #34d399);
          stroke-dasharray: 500;
          stroke-dashoffset: 500;
          animation: dash 3s ease-out forwards;
        }
        @keyframes dash {
          to { stroke-dashoffset: 0; }
        }
        .pulse-glow {
          animation: pulse-ring 2s cubic-bezier(0.215, 0.61, 0.355, 1) infinite;
        }
        @keyframes pulse-ring {
          0% { box-shadow: 0 0 0 0 rgba(52, 211, 153, 0.7); }
          70% { box-shadow: 0 0 0 8px rgba(52, 211, 153, 0); }
          100% { box-shadow: 0 0 0 0 rgba(52, 211, 153, 0); }
        }
        .car-anim {
          offset-path: path('${buildSvgPath()}');
          animation: move-car 4s ease-in-out forwards;
        }
        @keyframes move-car {
          0% { offset-distance: 0%; opacity: 0; }
          5% { opacity: 1; }
          100% { offset-distance: 100%; opacity: 1; }
        }
      `}</style>

      {/* Header navigasi peta modern */}
      <header className="kiosk-header flex flex-wrap justify-between items-center gap-3 w-full px-6 py-3.5 relative z-10">
        <div className="flex items-center gap-3">
          <img src={logoSmartParking} alt="Smart Parking" className="w-8 h-8 object-contain" />
          <div className="flex flex-col leading-tight">
            <span className="text-sm font-bold text-white tracking-tight">Peta Navigasi Rute A*</span>
            <span className="text-[11px] text-emerald-400 font-medium">Panduan Slot Parkir Real-Time</span>
          </div>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          {/* Lencana indikator mode simulasi / Diorama IoT dan status koneksi broker MQTT */}
          <IotModeBanner jenis={jenisKendaraan} onStatusChange={handleIotStatusChange} />

          {/* Lencana stopwatch perjalanan */}
          <div className={`flex items-center gap-2 px-3.5 py-1.5 rounded-full border text-xs font-semibold ${
            isParked
              ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300'
              : 'bg-amber-500/15 border-amber-400/35 text-amber-300'
          }`}>
            <span className="material-symbols-outlined text-[16px]">timer</span>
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
            <span className="material-symbols-outlined text-[16px]">arrow_back</span>
            <span>Kembali</span>
          </button>
        </div>
      </header>

      {/* Konten utama denah visualisasi SVG interaktif */}
      <main className="flex-1 relative overflow-hidden flex items-center justify-center p-5">
        <div className="absolute inset-0 map-grid pointer-events-none" />

        <div className="kiosk-surface relative w-full max-w-5xl aspect-video rounded-3xl p-5 overflow-hidden z-10 flex items-center justify-center">
          {/* Legenda ringkas di sudut kanan atas peta */}
          <div className="absolute top-4 right-5 flex items-center gap-4 text-[11px] text-slate-400 z-20 bg-slate-950/65 px-3.5 py-1.5 rounded-full border border-white/[0.08]">
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-sky-400" />
              Gerbang
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-emerald-400/70 border border-emerald-400" />
              Slot Tujuan
            </span>
          </div>

          <svg className="w-full h-full overflow-visible" viewBox="-10 10 190 80" xmlns="http://www.w3.org/2000/svg">
            {/* Koridor jalan utama */}
            <path d="M 0 50 L 160 50" fill="none" stroke="rgba(148,163,184,0.12)" strokeWidth="15" strokeLinecap="round" />
            <path d="M 0 50 L 160 50" fill="none" stroke="rgba(148,163,184,0.18)" strokeWidth="0.6" strokeDasharray="3 3" />

            {/* Seluruh kotak slot parkir */}
            {allSlots.map((slot) => (
              <g key={slot.id}>
                <line x1={slot.x} y1={50} x2={slot.x} y2={slot.y} stroke="rgba(148,163,184,0.08)" strokeWidth="8" />
                <rect
                  x={slot.x - 6}
                  y={slot.y === 30 ? 15 : 65}
                  width="12"
                  height="20"
                  rx="2"
                  fill={slot.isTarget ? (isParked ? 'rgba(16,185,129,0.38)' : 'rgba(52,211,153,0.18)') : 'rgba(15,23,42,0.85)'}
                  stroke={slot.isTarget ? (isParked ? '#10b981' : '#34d399') : 'rgba(148,163,184,0.28)'}
                  strokeWidth={slot.isTarget ? '1.4' : '0.5'}
                  className={slot.isTarget ? 'pulse-glow' : ''}
                />
                <text
                  x={slot.x}
                  y={slot.y === 30 ? 26 : 76}
                  fontSize="3"
                  fill={slot.isTarget ? (isParked ? '#6ee7b7' : '#34d399') : '#64748b'}
                  textAnchor="middle"
                  fontFamily="JetBrains Mono, monospace"
                  fontWeight="700"
                >
                  {formatSlotDisplay(slot.id)}
                </text>
              </g>
            ))}

            {/* Titik gerbang masuk */}
            <circle cx="0" cy="50" r="3.2" fill="#0ea5e9" stroke="#7dd3fc" strokeWidth="1" />
            <text x="0" y="57" fontSize="3" fill="#7dd3fc" textAnchor="middle" fontFamily="Poppins, sans-serif" fontWeight="700">GATE</text>

            {/* Lintasan rute optimal A* */}
            {ruteKoordinat && ruteKoordinat.length > 0 && (
              <path
                className="glowing-route"
                d={buildSvgPath()}
                fill="none"
                stroke="#34d399"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2.2"
              />
            )}
          </svg>

          {/* Ikon penunjuk kendaraan bergerak menyusuri rute */}
          {ruteKoordinat && ruteKoordinat.length > 0 && (
            <div className="absolute car-anim w-4 h-4 rounded-full bg-white shadow-[0_0_12px_#34d399] z-50 pointer-events-none flex items-center justify-center mix-blend-screen" style={{ marginTop: '-2px', marginLeft: '-2px' }}>
              <span className="material-symbols-outlined text-emerald-500 text-[10px]">my_location</span>
            </div>
          )}
        </div>
      </main>

      {/* Footer status kedatangan atau instruksi & simulasi sensor webhook */}
      <footer className="w-full pb-5 pt-1 flex flex-col items-center gap-2.5 relative z-10 px-6">
        {isParked ? (
          <div className="w-full max-w-5xl bg-emerald-500/15 border border-emerald-400/45 text-emerald-200 py-3.5 px-6 rounded-2xl flex items-center justify-between gap-4 shadow-[0_12px_32px_rgba(16,185,129,0.22)] backdrop-blur-xl">
            <div className="flex items-center gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[24px] text-emerald-300">check_circle</span>
              </div>
              <div>
                <div className="text-base font-bold text-white">
                  {isIotDiorama
                    ? `Kendaraan Tiba di Slot ${formatSlotDisplay(targetSlot)} (Sensor IoT Terkonfirmasi)!`
                    : `Kendaraan Telah Tiba di Slot ${formatSlotDisplay(targetSlot)}!`}
                </div>
                <div className="text-xs text-emerald-200/85">
                  Waktu tempuh aktual: <strong className="font-mono">{elapsedSeconds} detik</strong> ({formatTime(elapsedSeconds)}) tercatat & diakumulasikan ke metrik reduksi CO₂.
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
              <span className="material-symbols-outlined text-[16px]">arrow_forward</span>
            </button>
          </div>
        ) : (
          <div className="w-full max-w-5xl flex flex-col gap-2">
            <div className="kiosk-surface py-3 px-5 rounded-2xl flex items-center justify-between gap-4 border-emerald-400/30">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-400/35 flex items-center justify-center">
                  <span className="material-symbols-outlined text-[20px] text-emerald-300">directions</span>
                </div>
                <span className="text-sm sm:text-base font-bold text-white tracking-wide">
                  Silakan ikuti rute hijau menuju slot{' '}
                  <span className="font-mono text-emerald-300">{formatSlotDisplay(targetSlot)}</span>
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
              <div className="kiosk-pill rounded-2xl px-4 py-2.5 flex items-center justify-between gap-4 text-xs border border-sky-400/30 bg-sky-500/10">
                <div className="flex items-center gap-2.5 text-sky-200">
                  {/* Ikon sensor ultrasonik berdenyut menandakan pemantauan perangkat keras aktif */}
                  <span className="material-symbols-outlined text-sky-300 text-[18px] animate-pulse">sensors</span>
                  {/* Teks instruksi pemantauan sensor HC-SR04 fisik sesuai kontrak Peran 3 */}
                  <span className="font-medium">
                    Menunggu sensor ultrasonik fisik mendeteksi kendaraan di slot tujuan{' '}
                    <strong className="font-mono text-emerald-300">{formatSlotDisplay(targetSlot)}</strong>...
                  </span>
                </div>
                {/* Lencana penanda konfirmasi otomatis LED & sensor */}
                <span className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/15 border border-amber-400/35 text-amber-200 font-mono text-[10px] font-bold uppercase tracking-wider">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-ping" />
                  HC-SR04 AKTIF • LED KUNING
                </span>
              </div>
            ) : (
              /* Kotak bantuan simulasi webhook sensor IoT khusus mode FULL_APP */
              <div className="kiosk-pill rounded-2xl px-4 py-2 flex items-center justify-between gap-4 text-xs">
                <div className="flex items-center gap-2 overflow-hidden text-slate-300">
                  <span className="material-symbols-outlined text-sky-400 text-[16px]">terminal</span>
                  <span className="text-slate-400 font-semibold shrink-0">Webhook:</span>
                  <code className="text-sky-300 font-mono text-[11px] truncate bg-slate-950/70 px-2.5 py-1 rounded-lg border border-white/[0.06]">
                    {curlCommand}
                  </code>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={copyCurl}
                    className="bg-white/[0.06] hover:bg-white/[0.12] text-slate-200 px-3 py-1.5 rounded-xl border border-white/10 transition-colors flex items-center gap-1 cursor-pointer font-semibold"
                    title="Salin Perintah cURL"
                  >
                    <span className="material-symbols-outlined text-[14px]">{copied ? 'done' : 'content_copy'}</span>
                    <span>{copied ? 'Tersalin' : 'Salin'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={triggerWebhookDirectly}
                    className="kiosk-btn-entry px-3.5 py-1.5 rounded-xl flex items-center gap-1.5 cursor-pointer font-semibold"
                    title="Klik untuk simulasi tiba tanpa buka terminal"
                  >
                    <span className="material-symbols-outlined text-[15px]">sensors</span>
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
