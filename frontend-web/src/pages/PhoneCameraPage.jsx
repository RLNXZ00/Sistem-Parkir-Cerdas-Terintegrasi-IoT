// Halaman kamera HP mandiri (/cam-hp) untuk mengalirkan video langsung dari browser HP ke Kamera Pemantau Slot
import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AlertTriangle, Play, Square, SwitchCamera, VideoOff } from 'lucide-react';
import logoSmartParking from '../assets/Logo.png';

// Daftar pilihan slot standar (Lantai 1-3, Mobil B1-B3 & Motor M1-M3)
const SLOT_OPTIONS = [];
for (let lantai = 1; lantai <= 3; lantai++) {
  for (let i = 1; i <= 16; i++) {
    const num = String(i).padStart(2, '0');
    SLOT_OPTIONS.push({ id: `B${lantai}-${num}`, label: `B${lantai}-${num} (Mobil · Lt.${lantai})` });
  }
}
for (let lantai = 1; lantai <= 3; lantai++) {
  for (let i = 1; i <= 16; i++) {
    const num = String(i).padStart(2, '0');
    SLOT_OPTIONS.push({ id: `M${lantai}-${num}`, label: `B${lantai}-${num} (Motor · Lt.${lantai})` });
  }
}

export default function PhoneCameraPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialSlot = (searchParams.get('slot') || 'B1-01').trim().toUpperCase();

  const [slotId, setSlotId] = useState(initialSlot);
  const [facingMode, setFacingMode] = useState('environment'); // Default kamera belakang HP
  const [isStreaming, setIsStreaming] = useState(false);
  const [statusText, setStatusText] = useState('Menyiapkan kamera HP...');
  const [errorMsg, setErrorMsg] = useState(null);
  const [fps, setFps] = useState(0);
  const [sentCount, setSentCount] = useState(0);

  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const canvasRef = useRef(null);
  const streamingFlagRef = useRef(false);
  const slotIdRef = useRef(slotId);
  const wakeLockRef = useRef(null);

  useEffect(() => {
    slotIdRef.current = slotId;
  }, [slotId]);

  const displayCode = slotId.replace(/^M(\d+)/, 'B$1');
  const isMotorSlot = slotId.startsWith('M');

  // Lepaskan wake lock & kirim DELETE agar slot segera ditandai offline saat berhenti
  const notifyDisconnect = useCallback(async (targetSlot) => {
    if (!targetSlot) return;
    try {
      await fetch(`/api/slot-camera/${encodeURIComponent(targetSlot)}`, { method: 'DELETE' });
    } catch {
      // Abaikan kegagalan jaringan saat halaman ditutup
    }
  }, []);

  const stopCameraAndStream = useCallback(async () => {
    streamingFlagRef.current = false;
    setIsStreaming(false);
    setFps(0);
    setStatusText('Streaming dihentikan');

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    if (wakeLockRef.current) {
      try {
        await wakeLockRef.current.release();
      } catch {
        // Abaikan bila wakeLock sudah dilepas OS
      }
      wakeLockRef.current = null;
    }

    await notifyDisconnect(slotIdRef.current);
  }, [notifyDisconnect]);

  // Loop pengiriman frame JPEG secara berurutan (~10 FPS, bebas penumpukan antrean request)
  const runUploadLoop = useCallback(async () => {
    if (!canvasRef.current) {
      canvasRef.current = document.createElement('canvas');
    }
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');

    let framesThisSecond = 0;
    let lastFpsTs = performance.now();

    while (streamingFlagRef.current) {
      const loopStart = performance.now();
      const video = videoRef.current;

      if (video && video.readyState >= 2 && video.videoWidth > 0) {
        // Skala lebar 640px agar ringan di Wi-Fi namun tetap tajam di pop-up dashboard
        const targetW = 640;
        const targetH = Math.max(240, Math.round((video.videoHeight / video.videoWidth) * targetW));
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
        }

        ctx.drawImage(video, 0, 0, targetW, targetH);

        const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.68));
        if (blob && streamingFlagRef.current) {
          try {
            const res = await fetch(`/api/slot-camera/${encodeURIComponent(slotIdRef.current)}/frame`, {
              method: 'POST',
              headers: { 'Content-Type': 'image/jpeg' },
              body: blob,
            });
            if (res.ok) {
              framesThisSecond++;
              setSentCount((c) => c + 1);
              setErrorMsg(null);
              setStatusText(`LIVE: Terhubung ke Slot ${slotIdRef.current.replace(/^M(\d+)/, 'B$1')}`);
            } else {
              setErrorMsg(`Server menolak frame (HTTP ${res.status}). Pastikan Spring Boot aktif.`);
            }
          } catch {
            setErrorMsg('Koneksi ke server laptop terputus. Pastikan HP & laptop di Wi-Fi yang sama.');
          }
        }

        const now = performance.now();
        if (now - lastFpsTs >= 1000) {
          setFps(framesThisSecond);
          framesThisSecond = 0;
          lastFpsTs = now;
        }
      }

      // Target ~10 FPS (interval minimal 95ms)
      const elapsed = performance.now() - loopStart;
      const delay = Math.max(20, 95 - elapsed);
      await new Promise((r) => setTimeout(r, delay));
    }
  }, []);

  // Nyalakan kamera HP dan mulai aliran frame ke backend
  const startCameraAndStream = useCallback(async (requestedFacing = facingMode) => {
    setErrorMsg(null);
    setStatusText('Meminta izin kamera HP...');

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setErrorMsg(
        'Browser memblokir kamera. Pastikan membuka alamat ini menggunakan HTTPS (https://...) dan izinkan akses kamera.'
      );
      setStatusText('Kamera tidak tersedia');
      return;
    }

    // Matikan stream lama sebelum ganti kamera
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: requestedFacing },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });

      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }

      // Jaga layar HP tetap menyala selama streaming CCTV berlangsung
      if ('wakeLock' in navigator) {
        try {
          wakeLockRef.current = await navigator.wakeLock.request('screen');
        } catch {
          // Tidak masalah bila browser HP tidak mendukung wakeLock
        }
      }

      streamingFlagRef.current = true;
      setIsStreaming(true);
      setStatusText(`Menghubungkan ke Slot ${slotIdRef.current.replace(/^M(\d+)/, 'B$1')}...`);
      runUploadLoop();
    } catch (err) {
      console.error('[PHONE CAM ERROR]', err);
      setErrorMsg(
        err?.name === 'NotAllowedError'
          ? 'Izin kamera ditolak. Buka pengaturan situs di browser HP lalu pilih Izinkan Kamera.'
          : 'Gagal membuka kamera HP. Pastikan tidak sedang dipakai aplikasi lain.'
      );
      setStatusText('Gagal menyalakan kamera');
      setIsStreaming(false);
    }
  }, [facingMode, runUploadLoop]);

  // Mulai kamera otomatis saat halaman dibuka di HP
  useEffect(() => {
    startCameraAndStream(facingMode);

    const handleBeforeUnload = () => {
      streamingFlagRef.current = false;
      if (navigator.sendBeacon) {
        fetch(`/api/slot-camera/${encodeURIComponent(slotIdRef.current)}`, {
          method: 'DELETE',
          keepalive: true,
        }).catch(() => {});
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      stopCameraAndStream();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Ganti kamera belakang <-> depan
  const handleSwitchLens = async () => {
    const nextFacing = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(nextFacing);
    streamingFlagRef.current = false;
    await new Promise((r) => setTimeout(r, 120));
    startCameraAndStream(nextFacing);
  };

  // Ganti slot target langsung dari dropdown HP
  const handleSlotChange = async (newSlot) => {
    const oldSlot = slotIdRef.current;
    setSlotId(newSlot);
    setSearchParams({ slot: newSlot }, { replace: true });
    if (oldSlot && oldSlot !== newSlot) {
      await notifyDisconnect(oldSlot);
    }
  };

  return (
    <div className="min-h-screen w-full bg-[#090d11] text-slate-100 flex flex-col select-none">
      {/* Header HP selaras kanvas matte arsitektural SPCT AIoT */}
      <header className="px-4 py-3 bg-[#10161e] border-b border-white/[0.08] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <img src={logoSmartParking} alt="Logo SPCT AIoT" width="28" height="28" className="w-7 h-7 object-contain" />
          <div className="leading-tight">
            <h1 className="text-sm font-bold text-white">Kamera Pemantau HP</h1>
            <p className="text-[11px] text-emerald-400 font-mono">
              Slot {displayCode} · {isMotorSlot ? 'Motor' : 'Mobil'}
            </p>
          </div>
        </div>

        <span className={`px-2.5 py-1 rounded-full text-[11px] font-mono font-bold flex items-center gap-1.5 border ${
          isStreaming && !errorMsg
            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-400/40'
            : 'bg-[#161c24] text-slate-300 border-white/[0.09]'
        }`}>
          <span className={`w-2 h-2 rounded-full ${isStreaming && !errorMsg ? 'bg-emerald-400 animate-pulse' : 'bg-slate-400'}`} />
          {isStreaming && !errorMsg ? `LIVE · ${fps} FPS` : 'STANDBY'}
        </span>
      </header>

      {/* Preview Video Kamera HP */}
      <main className="flex-1 flex flex-col p-4 gap-4 max-w-xl w-full mx-auto">
        <div className="relative w-full aspect-video rounded-2xl overflow-hidden bg-[#0b1016] border border-white/[0.09] shadow-xl">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className="w-full h-full object-cover"
          />
          {!isStreaming && (
            <div className="absolute inset-0 bg-[#090d11]/85 flex flex-col items-center justify-center p-4 text-center gap-2">
              <VideoOff className="w-10 h-10 text-slate-400" strokeWidth={1.6} aria-hidden="true" />
              <span className="text-xs text-slate-300 font-medium">{statusText}</span>
            </div>
          )}
        </div>

        {/* Status / Pesan Error */}
        {errorMsg ? (
          <div className="p-3.5 rounded-xl bg-rose-500/15 border border-rose-400/35 text-rose-200 text-xs flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" strokeWidth={1.9} aria-hidden="true" />
            <span>{errorMsg}</span>
          </div>
        ) : (
          <div className="px-4 py-2.5 rounded-xl bg-emerald-500/10 border border-emerald-400/25 text-emerald-200 text-xs flex items-center justify-between">
            <span className="font-medium truncate">{statusText}</span>
            <span className="font-mono text-[11px] text-emerald-300 shrink-0 ml-2">{sentCount} frame</span>
          </div>
        )}

        {/* Pemilih Slot Parkir */}
        <div className="bg-[#10161e] border border-white/[0.08] rounded-2xl p-4 flex flex-col gap-2">
          <label htmlFor="select-slot-hp" className="text-xs font-semibold text-slate-300">
            Slot Parkir yang Dipantau
          </label>
          <select
            id="select-slot-hp"
            value={slotId}
            onChange={(e) => handleSlotChange(e.target.value)}
            className="w-full bg-[#0b1016] border border-white/[0.12] rounded-xl px-3.5 py-2.5 text-sm font-mono text-white focus:outline-none focus:border-emerald-400"
          >
            {SLOT_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id} className="bg-[#10161e]">
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        {/* Tombol Kontrol Kamera HP */}
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={handleSwitchLens}
            className="px-4 py-3.5 rounded-xl bg-[#161c24] hover:bg-[#1d2530] border border-white/[0.11] text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors"
          >
            <SwitchCamera className="w-4 h-4" strokeWidth={1.9} aria-hidden="true" />
            <span>{facingMode === 'environment' ? 'Kamera Depan' : 'Kamera Belakang'}</span>
          </button>

          {isStreaming ? (
            <button
              type="button"
              onClick={stopCameraAndStream}
              className="px-4 py-3.5 rounded-xl bg-rose-700 hover:bg-rose-600 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <Square className="w-4 h-4" strokeWidth={1.9} aria-hidden="true" />
              <span>Hentikan Stream</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => startCameraAndStream(facingMode)}
              className="px-4 py-3.5 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <Play className="w-4 h-4" strokeWidth={1.9} aria-hidden="true" />
              <span>Mulai Stream</span>
            </button>
          )}
        </div>
      </main>
    </div>
  );
}
