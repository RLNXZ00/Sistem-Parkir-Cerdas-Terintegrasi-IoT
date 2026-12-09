// Import hook React untuk manajemen state, siklus hidup polling, dan referensi status sebelumnya
import { useEffect, useRef, useState } from 'react';

// Helper normalisasi alamat URL Edge ALPR Microservice
function normalizeBaseUrl(rawUrl) {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return '';
  const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
  return withProto.replace(/\/+$/, '');
}

// Komponen AlprLiveFeed: mendeteksi apakah alpr_microservice.py sudah terbuka/aktif,
// lalu menampilkan rekaman kamera live dan membekukan (freeze) snapshot frame saat proses scan berjalan
export default function AlprLiveFeed({ laptopUrl = '', isMotor = false, accent = 'emerald', frozen = false, onStatusChange }) {
  const [alprState, setAlprState] = useState({
    checked: false,
    online: false,
    cameraOpen: false,
    streamUrl: '',
    alprBaseUrl: '',
  });
  const [streamVersion, setStreamVersion] = useState(1);
  const [imgError, setImgError] = useState(false);
  // Timestamp tangkapan snapshot tunggal agar frame kamera tampak pause/freeze saat tombol pemindaian ditekan
  const [frozenStamp, setFrozenStamp] = useState(0);
  const prevReadyRef = useRef(false);
  const prevStreamUrlRef = useRef('');
  const prevFrozenRef = useRef(false);

  // Kelola transisi live stream <-> frozen snapshot setiap kali prop frozen berubah
  useEffect(() => {
    if (frozen && !prevFrozenRef.current) {
      setFrozenStamp(Date.now());
      setImgError(false);
    } else if (!frozen && prevFrozenRef.current) {
      setImgError(false);
      setStreamVersion((v) => v + 1);
    }
    prevFrozenRef.current = frozen;
  }, [frozen]);

  useEffect(() => {
    let active = true;
    const normalizedOverride = normalizeBaseUrl(laptopUrl);

    const checkStatus = async () => {
      let nextOnline = false;
      let nextCameraOpen = false;
      let nextStreamUrl = '';
      let nextBaseUrl = '';

      try {
        const query = normalizedOverride
          ? `?laptopUrl=${encodeURIComponent(normalizedOverride)}`
          : '';
        const res = await fetch(`/api/gate/alpr-status${query}`, { cache: 'no-store' });
        if (res.ok) {
          const data = await res.json();
          nextOnline = Boolean(data.online);
          nextCameraOpen = Boolean(data.cameraOpen);
          nextStreamUrl = data.streamUrl || '';
          nextBaseUrl = data.alprBaseUrl || '';
        }
      } catch {
        // Fallback langsung ke microservice lokal/override bila backend Spring Boot belum menyala
        const fallbackBase = normalizedOverride || 'http://127.0.0.1:5001';
        try {
          const directRes = await fetch(`${fallbackBase}/api/alpr/status`, { cache: 'no-store' });
          if (directRes.ok) {
            const directData = await directRes.json();
            nextOnline = directData.status === 'ONLINE';
            nextCameraOpen = Boolean(directData.cameraOpen);
            nextStreamUrl = `${fallbackBase}/api/alpr/video_feed`;
            nextBaseUrl = fallbackBase;
          }
        } catch {
          // alpr_microservice.py belum dibuka/dijalankan
        }
      }

      if (!active) return;

      const isNowReady = nextOnline && nextCameraOpen && Boolean(nextStreamUrl);
      const urlChanged = nextStreamUrl !== prevStreamUrlRef.current;

      if (isNowReady && (!prevReadyRef.current || urlChanged)) {
        setImgError(false);
        setStreamVersion((v) => v + 1);
      }

      prevReadyRef.current = isNowReady;
      prevStreamUrlRef.current = nextStreamUrl;

      const nextState = {
        checked: true,
        online: nextOnline,
        cameraOpen: nextCameraOpen,
        streamUrl: nextStreamUrl,
        alprBaseUrl: nextBaseUrl,
      };
      setAlprState(nextState);
      onStatusChange?.(nextState);
    };

    checkStatus();
    const interval = setInterval(checkStatus, 3000);

    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [laptopUrl, onStatusChange]);

  const isLive = alprState.online && alprState.cameraOpen && Boolean(alprState.streamUrl) && !imgError;

  // Bangun URL snapshot frame tunggal (/api/alpr/frame) dari base URL atau stream URL aktif
  const frameUrl = alprState.alprBaseUrl
    ? `${alprState.alprBaseUrl}/api/alpr/frame`
    : (alprState.streamUrl ? alprState.streamUrl.replace(/\/video_feed(\?.*)?$/, '/frame') : '');

  // Saat mode frozen aktif (tombol fisik/UI ditekan), bekukan tampilan pada snapshot frame momen pemotretan
  if (isLive && frozen && frameUrl) {
    const isRose = accent === 'rose';
    return (
      <div className="relative w-full h-full overflow-hidden">
        <img
          key={`frozen-${frozenStamp}`}
          src={`${frameUrl}?t=${frozenStamp}`}
          alt="Snapshot Kamera ALPR Sedang Dipindai"
          onError={() => setImgError(true)}
          className="w-full h-full object-cover block brightness-90"
        />
        {/* Garis pemindai halus di atas foto yang dibekukan untuk menandakan ALPR sedang membaca plat */}
        <div
          className={`absolute left-3 right-3 h-[2px] animate-scan-sweep z-20 ${
            isRose
              ? 'bg-gradient-to-r from-transparent via-rose-400 to-transparent shadow-[0_0_16px_rgba(251,113,133,0.95)]'
              : 'bg-gradient-to-r from-transparent via-emerald-400 to-transparent shadow-[0_0_16px_rgba(52,211,153,0.95)]'
          }`}
        />
        {/* Lencana ringkas penanda kamera telah memotret dan sedang menganalisis plat */}
        <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 z-20 px-3 py-1 rounded-full bg-slate-950/85 border border-white/15 backdrop-blur-sm flex items-center gap-2 text-[11px] font-bold tracking-wider uppercase text-white shadow-lg">
          <span className={`w-2 h-2 rounded-full animate-pulse ${isRose ? 'bg-rose-400' : 'bg-emerald-400'}`} />
          <span>Memotret &amp; Membaca Plat...</span>
        </div>
      </div>
    );
  }

  if (isLive) {
    return (
      <img
        key={`${alprState.streamUrl}-${streamVersion}`}
        src={`${alprState.streamUrl}?v=${streamVersion}`}
        alt="Rekaman Langsung Kamera ALPR"
        onError={() => setImgError(true)}
        className="w-full h-full object-cover block"
      />
    );
  }

  const iconColor = accent === 'rose' ? 'text-rose-400/80' : 'text-emerald-400/80';

  return (
    <div className="relative z-10 flex flex-col items-center gap-2 px-5 text-center">
      <div className="w-16 h-16 rounded-2xl flex items-center justify-center border bg-white/[0.04] border-white/10">
        <span className={`material-symbols-outlined text-[36px] ${iconColor}`}>
          {alprState.checked ? 'videocam_off' : (isMotor ? 'two_wheeler' : 'directions_car')}
        </span>
      </div>
      <span className="text-xs font-medium text-slate-300 mt-1">
        {!alprState.checked
          ? 'Memeriksa status alpr_microservice.py...'
          : alprState.online && !alprState.cameraOpen
            ? 'Webcam fisik tidak terdeteksi pada alpr_microservice.py'
            : 'Kamera tidak aktif'}
      </span>
      {alprState.checked && !alprState.online && (
        <span className="text-[11px] text-slate-500">
          Jalankan alpr_microservice.py untuk menampilkan rekaman kamera
        </span>
      )}
    </div>
  );
}
