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
// lalu langsung menampilkan rekaman kamera live tanpa overlay UI
export default function AlprLiveFeed({ laptopUrl = '', isMotor = false, accent = 'emerald', onStatusChange }) {
  const [alprState, setAlprState] = useState({
    checked: false,
    online: false,
    cameraOpen: false,
    streamUrl: '',
    alprBaseUrl: '',
  });
  const [streamVersion, setStreamVersion] = useState(1);
  const [imgError, setImgError] = useState(false);
  const prevReadyRef = useRef(false);
  const prevStreamUrlRef = useRef('');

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
