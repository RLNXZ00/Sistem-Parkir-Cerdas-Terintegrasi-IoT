// Import hook React untuk manajemen state, siklus hidup polling, dan referensi status sebelumnya
import { useEffect, useRef, useState } from 'react';
// Import ikon vektor SVG untuk kondisi fallback kamera siaga
import { BikeIcon, CarIcon, VideoOffIcon } from './KioskIcons';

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
  const imgErrorRef = useRef(false);
  // Timestamp tangkapan snapshot tunggal agar frame kamera tampak pause/freeze saat tombol pemindaian ditekan
  const [frozenStamp, setFrozenStamp] = useState(0);
  const prevReadyRef = useRef(false);
  const prevStreamUrlRef = useRef('');
  const prevFrozenRef = useRef(false);

  // Kelola transisi live stream <-> frozen snapshot setiap kali prop frozen berubah
  useEffect(() => {
    if (frozen && !prevFrozenRef.current) {
      setFrozenStamp(Date.now());
      imgErrorRef.current = false;
      setImgError(false);
    } else if (!frozen && prevFrozenRef.current) {
      imgErrorRef.current = false;
      setImgError(false);
      setStreamVersion((v) => v + 1);
    }
    prevFrozenRef.current = frozen;
  }, [frozen]);

  useEffect(() => {
    let active = true;
    const normalizedOverride = normalizeBaseUrl(laptopUrl);

    const checkViaBackend = async (override) => {
      try {
        const query = override ? `?laptopUrl=${encodeURIComponent(override)}` : '';
        const res = await fetch(`/api/gate/alpr-status${query}`, { cache: 'no-store' });
        if (!res.ok) return null;
        const data = await res.json();
        return {
          online: Boolean(data.online),
          cameraOpen: Boolean(data.cameraOpen),
          streamUrl: data.streamUrl || '',
          alprBaseUrl: data.alprBaseUrl || '',
        };
      } catch {
        return null;
      }
    };

    const checkDirect = async (baseUrl) => {
      try {
        const directRes = await fetch(`${baseUrl}/api/alpr/status`, { cache: 'no-store' });
        if (!directRes.ok) return null;
        const directData = await directRes.json();
        return {
          online: directData.status === 'ONLINE',
          cameraOpen: Boolean(directData.cameraOpen),
          streamUrl: `${baseUrl}/api/alpr/video_feed`,
          alprBaseUrl: baseUrl,
        };
      } catch {
        return null;
      }
    };

    const checkStatus = async () => {
      let resolved = null;

      // 1. Cek via backend Spring Boot (dengan laptopUrl override bila diisi)
      if (normalizedOverride) {
        const resOverride = await checkViaBackend(normalizedOverride);
        if (resOverride?.online) resolved = resOverride;
      }

      // 2. Jika belum online (atau tanpa override), cek default backend Spring Boot (127.0.0.1:5001)
      if (!resolved?.online) {
        const resDefault = await checkViaBackend('');
        if (resDefault?.online) resolved = resDefault;
      }

      // 3. Fallback langsung ke alpr_microservice.py jika Spring Boot sedang restart / error 5xx
      if (!resolved?.online) {
        const directCandidates = normalizedOverride
          ? [normalizedOverride, 'http://127.0.0.1:5001']
          : ['http://127.0.0.1:5001'];
        for (const base of directCandidates) {
          const direct = await checkDirect(base);
          if (direct?.online) {
            resolved = direct;
            break;
          }
        }
      }

      const nextOnline = Boolean(resolved?.online);
      const nextCameraOpen = Boolean(resolved?.cameraOpen);
      const nextStreamUrl = resolved?.streamUrl || '';
      const nextBaseUrl = resolved?.alprBaseUrl || '';

      if (!active) return;

      const isNowReady = nextOnline && nextCameraOpen && Boolean(nextStreamUrl);
      const urlChanged = nextStreamUrl !== prevStreamUrlRef.current;

      if (isNowReady && (!prevReadyRef.current || urlChanged || imgErrorRef.current)) {
        imgErrorRef.current = false;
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
          onError={() => {
            imgErrorRef.current = true;
            setImgError(true);
          }}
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
        <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 z-20 px-3 py-1 rounded-lg bg-[#090d11]/90 border border-white/15 backdrop-blur-sm flex items-center gap-2 text-[11px] font-mono font-semibold tracking-wide text-white">
          <span className={`w-1.5 h-1.5 rounded-full animate-pulse ${isRose ? 'bg-rose-400' : 'bg-emerald-400'}`} />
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
        onError={() => {
          imgErrorRef.current = true;
          setImgError(true);
        }}
        className="w-full h-full object-cover block"
      />
    );
  }

  const iconColor = accent === 'rose' ? 'text-rose-400/85' : 'text-emerald-400/85';

  return (
    <div className="relative z-10 flex flex-col items-center gap-2 px-5 text-center">
      <div className="w-14 h-14 rounded-xl flex items-center justify-center border bg-white/[0.03] border-white/[0.09]">
        {alprState.checked ? (
          <VideoOffIcon className={`w-7 h-7 ${iconColor}`} />
        ) : isMotor ? (
          <BikeIcon className={`w-7 h-7 ${iconColor}`} />
        ) : (
          <CarIcon className={`w-7 h-7 ${iconColor}`} />
        )}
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
