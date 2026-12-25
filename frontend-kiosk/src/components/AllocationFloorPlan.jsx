// Komponen visualisasi denah alokasi slot parkir 2D presisi tinggi (berbasis skema arsitektural SketchUp)
// Menampilkan pembatas dinding keliling, portal gerbang masuk di kiri (terdekat dari slot 01), koridor jalan + marka kuning,
// pasangan bay parkir dengan tiang beton & pembatas ban ganda (wheel-stop), sensor HC-SR04,
// status keterisian seluruh slot secara real-time, serta lintasan rute modern dengan panah berjalan menuju slot tujuan.
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { WifiOff } from 'lucide-react';

// Memformat kode tampilan slot (konvensi UI menampilkan M1-01 sebagai B1-01 pada zona motor)
function formatSlotCode(idSlot = '') {
  return String(idSlot).replace(/^M(\d+)/, 'B$1');
}

// Memecah daftar slot menjadi kelompok berpasangan 2 slot per bay struktural sesuai pilar denah
function groupIntoPairs(slotItems) {
  const pairs = [];
  for (let i = 0; i < slotItems.length; i += 2) {
    pairs.push(slotItems.slice(i, i + 2));
  }
  return pairs;
}

// Komponen SVG siluet mobil tampak atas (top-down)
function TopDownCarSvg({ isTopRow, variant = 'occupied' }) {
  const rotate = isTopRow ? 'rotate-0' : 'rotate-180';

  if (variant === 'target-approaching') {
    return (
      <svg viewBox="0 0 44 76" className={`w-7 h-11 sm:w-8 sm:h-12 ${rotate} transition-transform`} aria-hidden="true">
        <rect
          x="5"
          y="6"
          width="34"
          height="64"
          rx="9"
          fill="rgba(16, 185, 129, 0.16)"
          stroke="#34d399"
          strokeWidth="2"
          strokeDasharray="5 3"
        />
        <path d="M11 22 C11 18, 33 18, 33 22 L31 32 L13 32 Z" fill="rgba(52, 211, 153, 0.34)" />
        <rect x="12" y="34" width="20" height="16" rx="3" fill="rgba(52, 211, 153, 0.22)" />
        <rect x="9" y="7.5" width="7" height="2" rx="1" fill="#a7f3d0" opacity="0.9" />
        <rect x="28" y="7.5" width="7" height="2" rx="1" fill="#a7f3d0" opacity="0.9" />
      </svg>
    );
  }

  if (variant === 'reserved') {
    return (
      <svg viewBox="0 0 44 76" className={`w-7 h-11 sm:w-8 sm:h-12 ${rotate} opacity-80`} aria-hidden="true">
        <rect
          x="5"
          y="6"
          width="34"
          height="64"
          rx="9"
          fill="rgba(245, 158, 11, 0.13)"
          stroke="#f59e0b"
          strokeWidth="1.8"
          strokeDasharray="4 3"
        />
        <path d="M11 22 C11 18, 33 18, 33 22 L31 32 L13 32 Z" fill="rgba(245, 158, 11, 0.25)" />
        <rect x="12" y="34" width="20" height="16" rx="3" fill="rgba(245, 158, 11, 0.18)" />
      </svg>
    );
  }

  // Kendaraan lain yang sudah terparkir dibuat sedikit lebih tenang daripada slot tujuan pengendara
  const isTargetParked = variant === 'target-parked';
  const bodyFill = isTargetParked ? '#059669' : '#334155';
  const bodyStroke = isTargetParked ? '#34d399' : '#64748b';
  const glassFill = isTargetParked ? '#062c22' : '#0f172a';

  return (
    <svg
      viewBox="0 0 44 76"
      className={`w-7 h-11 sm:w-8 sm:h-12 ${rotate} ${isTargetParked ? 'drop-shadow-[0_2px_10px_rgba(16,185,129,0.45)]' : 'opacity-85'}`}
      aria-hidden="true"
    >
      <rect x="2" y="14" width="4" height="12" rx="1.5" fill="#1e293b" />
      <rect x="38" y="14" width="4" height="12" rx="1.5" fill="#1e293b" />
      <rect x="2" y="50" width="4" height="12" rx="1.5" fill="#1e293b" />
      <rect x="38" y="50" width="4" height="12" rx="1.5" fill="#1e293b" />
      <rect x="2.5" y="27" width="3" height="4" rx="1" fill={bodyFill} />
      <rect x="38.5" y="27" width="3" height="4" rx="1" fill={bodyFill} />
      <rect x="5" y="5" width="34" height="66" rx="9" fill={bodyFill} stroke={bodyStroke} strokeWidth="1.6" />
      <path d="M10 21 C10 17, 34 17, 34 21 L31 32 L13 32 Z" fill={glassFill} opacity="0.9" />
      <rect x="12" y="33" width="20" height="17" rx="3" fill="rgba(255,255,255,0.14)" />
      <path d="M13 52 L31 52 L32.5 59 C32.5 61, 11.5 61, 11.5 59 Z" fill={glassFill} opacity="0.82" />
      <rect x="9" y="6.5" width="7" height="2.2" rx="1" fill={isTargetParked ? '#fef08a' : '#cbd5e1'} opacity="0.85" />
      <rect x="28" y="6.5" width="7" height="2.2" rx="1" fill={isTargetParked ? '#fef08a' : '#cbd5e1'} opacity="0.85" />
    </svg>
  );
}

// Komponen SVG siluet motor tampak atas (top-down)
function TopDownMotoSvg({ isTopRow, variant = 'occupied' }) {
  const rotate = isTopRow ? 'rotate-0' : 'rotate-180';
  const isTargetApproaching = variant === 'target-approaching';
  const isTargetParked = variant === 'target-parked';
  const isReserved = variant === 'reserved';

  const strokeColor = isTargetApproaching || isTargetParked
    ? '#34d399'
    : isReserved
      ? '#f59e0b'
      : '#64748b';
  const bodyColor = isTargetApproaching
    ? 'rgba(16, 185, 129, 0.25)'
    : isTargetParked
      ? '#059669'
      : isReserved
        ? 'rgba(245, 158, 11, 0.2)'
        : '#334155';

  return (
    <svg
      viewBox="0 0 36 68"
      className={`w-6 h-10 sm:w-7 sm:h-11 ${rotate} ${isTargetParked ? 'drop-shadow-[0_2px_10px_rgba(16,185,129,0.45)]' : ''}`}
      aria-hidden="true"
    >
      <rect x="15" y="4" width="6" height="11" rx="3" fill="#0f172a" stroke={strokeColor} strokeWidth="1" />
      <rect x="14.5" y="51" width="7" height="12" rx="3" fill="#0f172a" stroke={strokeColor} strokeWidth="1" />
      <path d="M7 18 Q18 14 29 18" fill="none" stroke={strokeColor} strokeWidth="2.8" strokeLinecap="round" />
      <rect
        x="12"
        y="17"
        width="12"
        height="34"
        rx="5"
        fill={bodyColor}
        stroke={strokeColor}
        strokeWidth="1.4"
        strokeDasharray={isTargetApproaching || isReserved ? '3 2' : undefined}
      />
      <rect x="14" y="29" width="8" height="16" rx="3" fill="#0f172a" opacity="0.55" />
      <circle cx="18" cy="14" r="2.2" fill={isTargetApproaching || isTargetParked ? '#fef08a' : '#cbd5e1'} opacity="0.9" />
    </svg>
  );
}

// Ikon Wi-Fi terputus dari pustaka lucide-react untuk sensor IoT offline
function WifiOffMiniIcon() {
  return <WifiOff className="w-2.5 h-2.5" strokeWidth={2.4} aria-hidden="true" />;
}

// Komponen pembantu satu petak slot parkir detail lengkap dengan marka kuning & pembatas ban ganda
function AllocationBayStall({
  slot,
  isTopRow,
  jenisKendaraan,
  isTarget,
  isParked,
  targetPlat,
  bayRef,
}) {
  const displayCode = formatSlotCode(slot.idSlot);
  const status = slot.statusSlot || 'KOSONG';
  const isSensorOff = Boolean(slot._isSensorOff);
  const isOccupiedOther = !isTarget && status === 'TERISI';
  const isReservedOther = !isTarget && status === 'DIPESAN';
  const isMotor = (jenisKendaraan || slot.jenisKendaraan || 'MOBIL').toUpperCase() === 'MOTOR';
  const platBadge = isTarget ? targetPlat : (slot.kendaraanAktif?.platNomor || null);

  // Warna garis kuning marka atau sorotan slot tujuan
  const lineColor = isTarget
    ? 'border-emerald-400'
    : isSensorOff
      ? 'border-rose-500/70'
      : 'border-amber-400/75';

  // Latar petak aspal per kondisi
  const bayBg = isTarget
    ? (isParked ? 'bg-emerald-500/[0.22]' : 'bg-emerald-500/[0.14] ksp-target-bay')
    : isSensorOff
      ? 'bg-rose-500/[0.11]'
      : isOccupiedOther
        ? 'bg-slate-700/25'
        : isReservedOther
          ? 'bg-amber-500/[0.08]'
          : 'bg-[#12171e]';

  // Warna titik indikator sensor HC-SR04 di dinding belakang slot
  const sensorDotColor = isTarget
    ? (isParked ? 'bg-emerald-400' : 'bg-amber-400 animate-pulse')
    : isSensorOff
      ? 'bg-rose-500'
      : isOccupiedOther
        ? 'bg-slate-400'
        : isReservedOther
          ? 'bg-amber-400'
          : 'bg-emerald-400/75';

  const wheelStopClass = isTarget ? 'bg-emerald-400' : 'bg-amber-400/85';
  const borderSides = isTopRow
    ? `border-t-2 border-x ${lineColor}`
    : `border-b-2 border-x ${lineColor}`;

  const variant = isTarget
    ? (isParked ? 'target-parked' : 'target-approaching')
    : isOccupiedOther
      ? 'occupied'
      : 'reserved';

  const showVehicle = isTarget || isOccupiedOther || isReservedOther;

  return (
    <div
      ref={bayRef}
      data-slot-id={slot.idSlot}
      className={`relative flex-1 min-w-[74px] h-[126px] sm:h-[140px] ${borderSides} ${bayBg} flex flex-col justify-between pt-1.5 pb-1.5 items-center px-1 transition-all duration-300 ${
        isTarget
          ? 'z-20 ring-2 ring-emerald-400/85'
          : ''
      }`}
    >
      {/* T-cap marka ujung jalan menghadap koridor */}
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute ${isTopRow ? '-bottom-[1px]' : '-top-[1px]'} left-0 w-2 h-[2px] ${wheelStopClass}`}
      />
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute ${isTopRow ? '-bottom-[1px]' : '-top-[1px]'} right-0 w-2 h-[2px] ${wheelStopClass}`}
      />

      {/* Lencana penanda mencolok untuk slot yang dialokasikan kepada pengendara */}
      {isTarget && (
        <span
          className={`absolute ${
            isTopRow ? '-top-2.5' : '-bottom-2.5'
          } left-1/2 -translate-x-1/2 z-30 px-2 py-0.5 rounded-full text-[9px] font-mono font-bold tracking-wider uppercase whitespace-nowrap shadow-lg border ${
            isParked
              ? 'bg-emerald-500 text-slate-950 border-emerald-300'
              : 'bg-emerald-400 text-slate-950 border-white/60'
          }`}
        >
          {isParked ? 'TERPARKIR' : 'SLOT ANDA'}
        </span>
      )}

      {/* Lencana sensor IoT offline apabila slot tidak aktif */}
      {isSensorOff && !isTarget && (
        <span
          title="Sensor IoT Offline"
          className="absolute top-1.5 right-1.5 z-20 inline-flex items-center justify-center w-4 h-4 rounded-full bg-rose-600 text-white shadow"
        >
          <WifiOffMiniIcon />
        </span>
      )}

      {/* Bagian dinding belakang baris atas */}
      {isTopRow && (
        <div className="w-full flex flex-col items-center gap-1 pt-0.5">
          <div className="flex items-center justify-center gap-1">
            <span className={`w-1.5 h-1.5 rounded-full ${sensorDotColor}`} aria-hidden="true" />
            <span className={`font-mono text-[10px] font-bold tracking-tight leading-none ${
              isTarget
                ? 'text-emerald-300'
                : isSensorOff
                  ? 'text-rose-400'
                  : isOccupiedOther
                    ? 'text-slate-300'
                    : isReservedOther
                      ? 'text-amber-300'
                      : 'text-slate-400'
            }`}>
              {displayCode}
            </span>
          </div>
          <div className="flex items-center justify-center gap-2.5 w-full px-2">
            <span className={`h-[3px] flex-1 max-w-[16px] rounded-full ${wheelStopClass}`} />
            <span className={`h-[3px] flex-1 max-w-[16px] rounded-full ${wheelStopClass}`} />
          </div>
        </div>
      )}

      {/* Badan tengah bay: Siluet kendaraan / status kosong / sensor offline */}
      <div className="flex-1 flex flex-col items-center justify-center w-full my-0.5 relative">
        {showVehicle ? (
          isMotor ? (
            <TopDownMotoSvg isTopRow={isTopRow} variant={variant} />
          ) : (
            <TopDownCarSvg isTopRow={isTopRow} variant={variant} />
          )
        ) : isSensorOff ? (
          <span className="font-mono text-[9px] font-bold uppercase tracking-wider text-rose-400">
            OFFLINE
          </span>
        ) : (
          <span className="font-mono text-[9px] uppercase tracking-wider px-1.5 py-0.5 rounded border border-dashed border-slate-700/80 text-slate-500/80">
            KOSONG
          </span>
        )}
      </div>

      {/* Footer / dinding belakang sesuai baris */}
      {isTopRow ? (
        <div className="w-full flex items-center justify-center min-h-[16px]">
          {platBadge && (
            <span
              className={`font-mono text-[9px] font-semibold px-1.5 py-0.5 rounded truncate max-w-[92%] leading-none ${
                isTarget
                  ? 'bg-emerald-500/25 text-emerald-200 border border-emerald-400/50'
                  : isReservedOther
                    ? 'bg-amber-500/15 text-amber-200 border border-amber-500/30'
                    : 'bg-slate-800/90 text-slate-300 border border-slate-600/50'
              }`}
            >
              {platBadge}
            </span>
          )}
        </div>
      ) : (
        <div className="w-full flex flex-col items-center gap-1 pb-0.5">
          {platBadge && (
            <span
              className={`font-mono text-[9px] font-semibold px-1.5 py-0.5 rounded truncate max-w-[92%] leading-none mb-0.5 ${
                isTarget
                  ? 'bg-emerald-500/25 text-emerald-200 border border-emerald-400/50'
                  : isReservedOther
                    ? 'bg-amber-500/15 text-amber-200 border border-amber-500/30'
                    : 'bg-slate-800/90 text-slate-300 border border-slate-600/50'
              }`}
            >
              {platBadge}
            </span>
          )}
          <div className="flex items-center justify-center gap-2.5 w-full px-2">
            <span className={`h-[3px] flex-1 max-w-[16px] rounded-full ${wheelStopClass}`} />
            <span className={`h-[3px] flex-1 max-w-[16px] rounded-full ${wheelStopClass}`} />
          </div>
          <div className="flex items-center justify-center gap-1">
            <span className={`w-1.5 h-1.5 rounded-full ${sensorDotColor}`} aria-hidden="true" />
            <span className={`font-mono text-[10px] font-bold tracking-tight leading-none ${
              isTarget
                ? 'text-emerald-300'
                : isSensorOff
                  ? 'text-rose-400'
                  : isOccupiedOther
                    ? 'text-slate-300'
                    : isReservedOther
                      ? 'text-amber-300'
                      : 'text-slate-400'
            }`}>
              {displayCode}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

// Komponen tiang kolom beton struktural antara pasangan slot persis desain SketchUp
function StructuralPillar({ isTopRow }) {
  return (
    <div
      aria-hidden="true"
      className={`w-3 sm:w-3.5 shrink-0 flex ${
        isTopRow ? 'items-end pb-1' : 'items-start pt-1'
      } justify-center relative`}
    >
      <span className="absolute inset-y-0 w-[1px] bg-white/[0.06]" />
      <span className="relative z-10 w-2.5 h-3.5 rounded-[2px] border bg-[#2a3340] border-[#424f61]" />
    </div>
  );
}

export default function AllocationFloorPlan({
  slots = [],
  targetSlot = 'B1-01',
  jenisKendaraan = 'MOBIL',
  lantai = 1,
  platNomor = '',
  isParked = false,
}) {
  const uniqueId = useId().replace(/:/g, '');
  const gradId = `ksp-route-grad-${uniqueId}`;
  const glowFilterId = `ksp-route-glow-${uniqueId}`;

  const canvasInnerRef = useRef(null);
  const gateRef = useRef(null);
  const laneRef = useRef(null);
  const targetBayRef = useRef(null);

  const [routeGeo, setRouteGeo] = useState({
    width: 0,
    height: 0,
    pathD: '',
    startX: 0,
    laneY: 0,
    targetX: 0,
    endY: 0,
    pathLen: 0,
    isTopRow: true,
    turnDir: -1,
  });

  // Urutkan slot berdasarkan kode numerik lalu pasangkan atas-bawah per kolom (01 atas & 02 bawah, 03 atas & 04 bawah, dst.)
  const orderedSlots = [...slots].sort((a, b) =>
    String(a.idSlot || '').localeCompare(String(b.idSlot || ''), undefined, { numeric: true, sensitivity: 'base' })
  );
  const topSlots = orderedSlots.filter((_, idx) => idx % 2 === 0);
  const bottomSlots = orderedSlots.filter((_, idx) => idx % 2 === 1);

  const topPairs = groupIntoPairs(topSlots);
  const bottomPairs = groupIntoPairs(bottomSlots);

  const isTargetOnTopRow = topSlots.some((s) => s.idSlot === targetSlot);

  // Ukur posisi DOM presisi Gerbang Kiri -> Koridor -> Petak Slot Tujuan agar slot terdekat (01/09) paling dekat pintu masuk
  useLayoutEffect(() => {
    const computeRouteGeometry = () => {
      const container = canvasInnerRef.current;
      const gateEl = gateRef.current;
      const laneEl = laneRef.current;
      const targetEl = targetBayRef.current;

      if (!container || !gateEl || !laneEl || !targetEl) return;

      const cRect = container.getBoundingClientRect();
      const gRect = gateEl.getBoundingClientRect();
      const lRect = laneEl.getBoundingClientRect();
      const tRect = targetEl.getBoundingClientRect();

      if (cRect.width <= 0 || cRect.height <= 0) return;

      // Titik awal lintasan berada pada sisi kanan portal gerbang masuk yang terletak di sebelah kiri denah
      const startX = gRect.right - 2 - cRect.left;
      const laneY = lRect.top + lRect.height * 0.5 - cRect.top;
      const targetX = tRect.left + tRect.width * 0.5 - cRect.left;
      const endY = isTargetOnTopRow
        ? (tRect.top + tRect.height * 0.62 - cRect.top)
        : (tRect.top + tRect.height * 0.38 - cRect.top);
      const turnDir = isTargetOnTopRow ? -1 : 1;

      // Jarak horizontal melaju dari kiri (gerbang masuk) ke kanan menuju kolom slot tujuan
      const dx = Math.max(0, targetX - startX);
      const dy = Math.abs(endY - laneY);
      const radius = Math.min(20, dx * 0.45, dy * 0.45);

      let pathD = '';
      if (dx > 6 && radius > 3) {
        const cornerApproachX = targetX - radius;
        const cornerExitY = laneY + turnDir * radius;
        pathD = `M ${startX.toFixed(1)} ${laneY.toFixed(1)} L ${cornerApproachX.toFixed(1)} ${laneY.toFixed(1)} Q ${targetX.toFixed(1)} ${laneY.toFixed(1)} ${targetX.toFixed(1)} ${cornerExitY.toFixed(1)} L ${targetX.toFixed(1)} ${endY.toFixed(1)}`;
      } else {
        pathD = `M ${startX.toFixed(1)} ${laneY.toFixed(1)} L ${targetX.toFixed(1)} ${laneY.toFixed(1)} L ${targetX.toFixed(1)} ${endY.toFixed(1)}`;
      }

      setRouteGeo({
        width: cRect.width,
        height: cRect.height,
        pathD,
        startX,
        laneY,
        targetX,
        endY,
        pathLen: dx + dy,
        isTopRow: isTargetOnTopRow,
        turnDir,
      });
    };

    computeRouteGeometry();

    let observer;
    if (typeof ResizeObserver !== 'undefined' && canvasInnerRef.current) {
      observer = new ResizeObserver(computeRouteGeometry);
      observer.observe(canvasInnerRef.current);
    }
    window.addEventListener('resize', computeRouteGeometry);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', computeRouteGeometry);
    };
  }, [targetSlot, slots.length, isTargetOnTopRow, isParked]);

  const zoneLabel = String(jenisKendaraan).toUpperCase() === 'MOTOR' ? 'Zona Motor' : 'Zona Mobil';
  const targetDisplayCode = formatSlotCode(targetSlot);

  // Sesuaikan jumlah dan durasi panah chevron berjalan dengan panjang lintasan agar slot dekat (B1-01) tidak menumpuk
  const totalPathLen = routeGeo.pathLen || 240;
  const chevronDurNum = Number(Math.max(1.15, Math.min(2.5, totalPathLen / 260)).toFixed(2));
  const chevronDurStr = `${chevronDurNum}s`;
  const chevronCount = totalPathLen < 180 ? 2 : totalPathLen < 340 ? 3 : totalPathLen < 520 ? 4 : 5;
  const chevronOffsets = Array.from(
    { length: chevronCount },
    (_, i) => `${(-(i * (chevronDurNum / chevronCount))).toFixed(2)}s`
  );

  return (
    <div className="w-full rounded-2xl border border-white/[0.09] bg-[#0c1016] shadow-[0_24px_60px_rgba(0,0,0,0.55)] overflow-hidden">
      <style>{`
        @keyframes ksp-dash-flow {
          from { stroke-dashoffset: 0; }
          to { stroke-dashoffset: -28; }
        }
        .ksp-flowing-dashes {
          animation: ksp-dash-flow 0.85s linear infinite;
        }
        @keyframes ksp-bay-pulse {
          0%, 100% { box-shadow: inset 0 0 0 1px rgba(52, 211, 153, 0.35); }
          50% { box-shadow: inset 0 0 0 2px rgba(52, 211, 153, 0.72); }
        }
        .ksp-target-bay {
          animation: ksp-bay-pulse 2s ease-in-out infinite;
        }
      `}</style>

      {/* Header Arsitektural Denah Alokasi & Legenda Status */}
      <div className="px-4 sm:px-5 py-2.5 border-b border-white/[0.07] bg-[#10161e] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-mono text-slate-200">
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" aria-hidden="true" />
          <span className="font-semibold uppercase tracking-wider">
            Lantai {lantai} · {zoneLabel}
          </span>
          <span className="text-slate-500">({slots.length} Slot)</span>
          <span className="hidden sm:inline-block w-px h-3.5 bg-white/10 mx-1" />
          <span className="hidden sm:inline-flex items-center gap-1.5 text-[11px] text-emerald-300 font-semibold">
            Tujuan: {targetDisplayCode}
          </span>
        </div>

        {/* Legenda status slot & penanda arah gerak */}
        <div className="flex items-center flex-wrap gap-3 sm:gap-4 text-[11px] font-mono text-slate-400">
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-sky-400" />
            Gerbang Masuk
          </span>
          <span className="flex items-center gap-1.5 text-emerald-300">
            <span className="w-2.5 h-2.5 rounded-sm bg-emerald-400/40 border border-emerald-400" />
            Slot Tujuan
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-slate-600/70 border border-slate-500" />
            Terisi
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-[#12171e] border border-amber-400/75" />
            Kosong
          </span>
        </div>
      </div>

      {/* Kanvas Denah 2D dengan Dukungan Scroll Horizontal di Layar Sangat Kecil */}
      <div className="overflow-x-auto p-3 sm:p-4">
        <div ref={canvasInnerRef} className="min-w-[660px] relative flex items-stretch">
          {/* Portal Ramp / Gerbang Masuk di Sisi Kiri agar Slot 01/09 Menjadi Slot Terdekat dari Pintu Masuk */}
          <div className="w-8 sm:w-9 shrink-0 flex flex-col justify-center relative z-10">
            <div
              ref={gateRef}
              className="h-16 sm:h-20 rounded-l-md border-y-[4px] border-l-[4px] bg-[#1a222d] border-sky-400/55 text-sky-300 flex flex-col items-center justify-center gap-1 relative"
              title="Gerbang Masuk Basement"
            >
              <span aria-hidden="true" className="w-1 h-8 rounded-full bg-sky-400" />
              <span className="font-mono text-[8px] font-bold tracking-widest uppercase [writing-mode:vertical-rl] rotate-180 leading-none">
                GATE
              </span>
            </div>
          </div>

          {/* Bingkai Dinding Keliling Beton Area Parkir (Terbuka di sisi kiri menuju Ramp Gerbang Masuk) */}
          <div className="flex-1 rounded-r-lg border-y-[5px] border-r-[5px] border-l-[3px] border-[#252e3a] bg-[#10151c] relative">
            {/* Tekstur grid halus arsitektural */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-[size:22px_22px] bg-[linear-gradient(rgba(255,255,255,0.025)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.025)_1px,transparent_1px)]"
            />

            {/* Baris Slot Atas + Koridor Jalan Utama + Baris Slot Bawah */}
            <div className="relative z-10 py-3.5 px-2 sm:px-3 flex flex-col">
              {/* BARIS ATAS: 4 Pasang Bay Parkir dengan Kolom Beton Struktural */}
              <div className="flex items-stretch gap-1">
                {topPairs.map((pair, idx) => (
                  <div key={`top-pair-${idx}`} className="flex flex-1 items-stretch gap-1">
                    <div className="flex flex-1 items-stretch gap-[2px]">
                      {pair.map((slot) => {
                        const isTarget = slot.idSlot === targetSlot;
                        return (
                          <AllocationBayStall
                            key={slot.idSlot}
                            slot={slot}
                            isTopRow
                            jenisKendaraan={jenisKendaraan}
                            isTarget={isTarget}
                            isParked={isParked}
                            targetPlat={platNomor}
                            bayRef={isTarget ? targetBayRef : null}
                          />
                        );
                      })}
                    </div>
                    {idx < topPairs.length - 1 && <StructuralPillar isTopRow />}
                  </div>
                ))}
              </div>

              {/* KORIDOR JALAN TENGAH: Garis Marka Kuning + Panah Mengarah ke Kanan dari Gerbang Kiri */}
              <div
                ref={laneRef}
                aria-label="Koridor Utama Kendaraan"
                className="relative h-14 sm:h-16 my-0.5 flex items-center justify-between px-6 border-y-2 bg-[#171e27] border-amber-400/75"
              >
                {/* Garis pembagi tengah aspal putus-putus */}
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-3 top-1/2 -translate-y-1/2 border-t border-dashed border-slate-600/55"
                />

                {/* Marka panah lalu lintas aspal mengarah ke kanan dari pintu masuk kiri */}
                {[0, 1, 2, 3].map((arrowIdx) => (
                  <div key={arrowIdx} className="relative z-10 flex items-center justify-center opacity-35" aria-hidden="true">
                    <svg viewBox="0 0 36 16" className="w-8 h-3.5 sm:w-9 sm:h-4">
                      <path
                        d="M2 8 L26 8 M26 8 L20 3 M26 8 L20 13"
                        fill="none"
                        stroke="#facc15"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </div>
                ))}
              </div>

              {/* BARIS BAWAH: 4 Pasang Bay Parkir Menghadap Koridor */}
              <div className="flex items-stretch gap-1">
                {bottomPairs.map((pair, idx) => (
                  <div key={`bot-pair-${idx}`} className="flex flex-1 items-stretch gap-1">
                    <div className="flex flex-1 items-stretch gap-[2px]">
                      {pair.map((slot) => {
                        const isTarget = slot.idSlot === targetSlot;
                        return (
                          <AllocationBayStall
                            key={slot.idSlot}
                            slot={slot}
                            isTopRow={false}
                            jenisKendaraan={jenisKendaraan}
                            isTarget={isTarget}
                            isParked={isParked}
                            targetPlat={platNomor}
                            bayRef={isTarget ? targetBayRef : null}
                          />
                        );
                      })}
                    </div>
                    {idx < bottomPairs.length - 1 && <StructuralPillar isTopRow={false} />}
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Lapisan Overlay SVG Rute Pergerakan & Panah Berjalan Modern */}
          {routeGeo.pathD && routeGeo.width > 0 && routeGeo.height > 0 && (
            <svg
              key={routeGeo.pathD}
              viewBox={`0 0 ${routeGeo.width} ${routeGeo.height}`}
              className="pointer-events-none absolute inset-0 w-full h-full z-30 overflow-visible"
              aria-hidden="true"
            >
              <defs>
                <linearGradient
                  id={gradId}
                  gradientUnits="userSpaceOnUse"
                  x1={routeGeo.startX}
                  y1={routeGeo.laneY}
                  x2={routeGeo.targetX}
                  y2={routeGeo.endY}
                >
                  <stop offset="0%" stopColor="#38bdf8" />
                  <stop offset="45%" stopColor="#10b981" />
                  <stop offset="100%" stopColor="#34d399" />
                </linearGradient>

                <filter id={glowFilterId} x="-20%" y="-20%" width="140%" height="140%">
                  <feDropShadow dx="0" dy="0" stdDeviation="3.2" floodColor="#10b981" floodOpacity="0.65" />
                </filter>
              </defs>

              {/* Layer 1: Pita latar rute ambient */}
              <path
                d={routeGeo.pathD}
                fill="none"
                stroke={isParked ? 'rgba(16, 185, 129, 0.20)' : 'rgba(16, 185, 129, 0.16)'}
                strokeWidth="18"
                strokeLinecap="round"
                strokeLinejoin="round"
              />

              {/* Layer 2: Tulang lintasan gradasi biru langit -> emerald */}
              <path
                d={routeGeo.pathD}
                fill="none"
                stroke={`url(#${gradId})`}
                strokeWidth={isParked ? '3' : '3.6'}
                strokeLinecap="round"
                strokeLinejoin="round"
                opacity={isParked ? 0.55 : 0.9}
                filter={`url(#${glowFilterId})`}
              />

              {/* Layer 3: Aliran energi putus-putus & barisan panah chevron berjalan modern */}
              {!isParked && (
                <>
                  <path
                    d={routeGeo.pathD}
                    fill="none"
                    stroke="rgba(236, 253, 245, 0.85)"
                    strokeWidth="2.2"
                    strokeDasharray="10 18"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="ksp-flowing-dashes"
                  />

                  {/* Panah Chevron Modern Berjalan Mengikuti Kurva Lintasan (Kiri -> Kanan -> Slot Tujuan) */}
                  {chevronOffsets.map((beginOffset, idx) => (
                    <g key={idx}>
                      <animateMotion
                        path={routeGeo.pathD}
                        dur={chevronDurStr}
                        begin={beginOffset}
                        repeatCount="indefinite"
                        rotate="auto"
                        calcMode="linear"
                      />
                      <animate
                        attributeName="opacity"
                        values="0;1;1;0.9;0"
                        keyTimes="0;0.08;0.78;0.92;1"
                        dur={chevronDurStr}
                        begin={beginOffset}
                        repeatCount="indefinite"
                      />
                      {/* Kapsul halo halus di belakang panah agar tajam di atas garis marka */}
                      <circle r="7.5" fill="rgba(6, 13, 24, 0.72)" stroke="rgba(52, 211, 153, 0.65)" strokeWidth="1" />
                      {/* Panah chevron geometris modern menunjuk searah laju (+X relatif terhadap kurva) */}
                      <path
                        d="M -3.5 -4 L 4 0 L -3.5 4 L -1 0 Z"
                        fill="#ecfdf5"
                        stroke="#10b981"
                        strokeWidth="0.7"
                        strokeLinejoin="round"
                      />
                    </g>
                  ))}

                  {/* Panah penunjuk ujung masuk bay agar arah belokan terakhir langsung terbaca */}
                  <g
                    transform={`translate(${routeGeo.targetX}, ${routeGeo.endY}) rotate(${routeGeo.isTopRow ? -90 : 90})`}
                  >
                    <circle r="9" fill="rgba(16, 185, 129, 0.25)">
                      <animate attributeName="r" values="7;13;7" dur="1.6s" repeatCount="indefinite" />
                      <animate attributeName="opacity" values="0.7;0.15;0.7" dur="1.6s" repeatCount="indefinite" />
                    </circle>
                    <path
                      d="M -4.5 -5.5 L 5.5 0 L -4.5 5.5 L -1.5 0 Z"
                      fill="#34d399"
                      stroke="#064e3b"
                      strokeWidth="0.8"
                      strokeLinejoin="round"
                    />
                  </g>
                </>
              )}

              {/* Titik pangkal Gate Masuk (Start Beacon) */}
              <g transform={`translate(${routeGeo.startX}, ${routeGeo.laneY})`}>
                <circle r="9" fill="rgba(56, 189, 248, 0.25)">
                  {!isParked && (
                    <>
                      <animate attributeName="r" values="6;11;6" dur="1.8s" repeatCount="indefinite" />
                      <animate attributeName="opacity" values="0.75;0.15;0.75" dur="1.8s" repeatCount="indefinite" />
                    </>
                  )}
                </circle>
                <circle r="4.5" fill="#0ea5e9" stroke="#e0f2fe" strokeWidth="1.5" />
              </g>
            </svg>
          )}
        </div>
      </div>
    </div>
  );
}
