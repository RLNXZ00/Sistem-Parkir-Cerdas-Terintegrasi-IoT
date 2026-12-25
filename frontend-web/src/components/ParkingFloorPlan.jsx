// Komponen visualisasi denah parkir 2 dimensi presisi tinggi (berbasis skema arsitektural SketchUp)
// Menampilkan pembatas dinding keliling, portal gerbang masuk, koridor jalan + marka panah kuning,
// pasangan bay parkir dengan pembatas ban ganda (wheel-stop), tiang kolom struktural, sensor HC-SR04,
// serta siluet kendaraan top-down dan indikator status real-time untuk mode gelap maupun terang.
import { useEffect, useState } from 'react';
import { AlertTriangle, Camera, WifiOff } from 'lucide-react';
import { EVENT_THEME_CHANGE, EVENT_USER_CHANGE } from '../utils/userPreferences';

// Memformat kode tampilan slot (konvensi UI menampilkan M1-01 sebagai B1-01 pada tab masing-masing)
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

// Komponen SVG siluet mobil tampak atas (top-down) untuk mengisi slot terisi atau terpesan
function TopDownCarSvg({ isTopRow, variant = 'occupied', isLight = false }) {
  const rotate = isTopRow ? 'rotate-0' : 'rotate-180';
  if (variant === 'reserved') {
    return (
      <svg
        viewBox="0 0 44 76"
        className={`w-7 h-11 sm:w-8 sm:h-12 ${rotate} transition-transform`}
        aria-hidden="true"
      >
        <rect
          x="5"
          y="6"
          width="34"
          height="64"
          rx="9"
          fill={isLight ? 'rgba(245, 158, 11, 0.12)' : 'rgba(245, 158, 11, 0.16)'}
          stroke="#f59e0b"
          strokeWidth="2"
          strokeDasharray="4 3"
        />
        <path
          d="M11 22 C11 18, 33 18, 33 22 L31 32 L13 32 Z"
          fill="rgba(245, 158, 11, 0.28)"
        />
        <rect x="12" y="34" width="20" height="16" rx="3" fill="rgba(245, 158, 11, 0.2)" />
      </svg>
    );
  }

  const bodyFill = variant === 'anomaly'
    ? (isLight ? '#ef4444' : '#dc2626')
    : (isLight ? '#10b981' : '#059669');
  const bodyStroke = variant === 'anomaly'
    ? (isLight ? '#b91c1c' : '#f87171')
    : (isLight ? '#047857' : '#34d399');
  const glassFill = variant === 'anomaly'
    ? '#450a0a'
    : '#062c22';

  return (
    <svg
      viewBox="0 0 44 76"
      className={`w-7 h-11 sm:w-8 sm:h-12 ${rotate} drop-shadow-sm transition-transform`}
      aria-hidden="true"
    >
      {/* Ban kecil kiri-kanan */}
      <rect x="2" y="14" width="4" height="12" rx="1.5" fill="#1e293b" />
      <rect x="38" y="14" width="4" height="12" rx="1.5" fill="#1e293b" />
      <rect x="2" y="50" width="4" height="12" rx="1.5" fill="#1e293b" />
      <rect x="38" y="50" width="4" height="12" rx="1.5" fill="#1e293b" />
      {/* Spion */}
      <rect x="2.5" y="27" width="3" height="4" rx="1" fill={bodyFill} />
      <rect x="38.5" y="27" width="3" height="4" rx="1" fill={bodyFill} />
      {/* Bodi utama mobil */}
      <rect
        x="5"
        y="5"
        width="34"
        height="66"
        rx="9"
        fill={bodyFill}
        stroke={bodyStroke}
        strokeWidth="1.6"
      />
      {/* Kaca depan, atap kabin, kaca belakang */}
      <path d="M10 21 C10 17, 34 17, 34 21 L31 32 L13 32 Z" fill={glassFill} opacity="0.88" />
      <rect x="12" y="33" width="20" height="17" rx="3" fill="rgba(255,255,255,0.16)" />
      <path d="M13 52 L31 52 L32.5 59 C32.5 61, 11.5 61, 11.5 59 Z" fill={glassFill} opacity="0.82" />
      {/* Lampu depan */}
      <rect x="9" y="6.5" width="7" height="2.2" rx="1" fill="#fef08a" opacity="0.95" />
      <rect x="28" y="6.5" width="7" height="2.2" rx="1" fill="#fef08a" opacity="0.95" />
    </svg>
  );
}

// Komponen SVG siluet motor tampak atas (top-down)
function TopDownMotoSvg({ isTopRow, variant = 'occupied', isLight = false }) {
  const rotate = isTopRow ? 'rotate-0' : 'rotate-180';
  const strokeColor = variant === 'reserved'
    ? '#f59e0b'
    : variant === 'anomaly'
      ? '#f87171'
      : (isLight ? '#047857' : '#34d399');
  const bodyColor = variant === 'reserved'
    ? 'rgba(245, 158, 11, 0.25)'
    : variant === 'anomaly'
      ? '#dc2626'
      : (isLight ? '#10b981' : '#059669');

  return (
    <svg
      viewBox="0 0 36 68"
      className={`w-6 h-10 sm:w-7 sm:h-11 ${rotate} transition-transform`}
      aria-hidden="true"
    >
      {/* Ban depan & belakang */}
      <rect x="15" y="4" width="6" height="11" rx="3" fill="#0f172a" stroke={strokeColor} strokeWidth="1" />
      <rect x="14.5" y="51" width="7" height="12" rx="3" fill="#0f172a" stroke={strokeColor} strokeWidth="1" />
      {/* Setang kemudi */}
      <path d="M7 18 Q18 14 29 18" fill="none" stroke={strokeColor} strokeWidth="2.8" strokeLinecap="round" />
      {/* Spakbor & bodi jok motor */}
      <rect
        x="12"
        y="17"
        width="12"
        height="34"
        rx="5"
        fill={bodyColor}
        stroke={strokeColor}
        strokeWidth="1.4"
        strokeDasharray={variant === 'reserved' ? '3 2' : undefined}
      />
      {/* Jok duduk */}
      <rect x="14" y="29" width="8" height="16" rx="3" fill="#0f172a" opacity="0.55" />
      {/* Lampu depan */}
      <circle cx="18" cy="14" r="2.2" fill="#fef08a" opacity="0.9" />
    </svg>
  );
}

// Komponen pembantu satu petak slot parkir detail lengkap dengan marka kuning, pembatas ban ganda, dan node sensor
function ParkingBayStall({
  slot,
  isTopRow,
  jenisKendaraan,
  isLight,
  isSelected,
  hasActivePhone,
  anomalyCount,
  onSlotClick,
  lang,
}) {
  const idSlot = slot.idSlot;
  const displayCode = formatSlotCode(idSlot);
  const status = slot.statusSlot || 'KOSONG';
  const isSensorOff = Boolean(slot._isSensorOff);
  const isAnomali = Boolean(slot._isAnomali);
  const isReserved = !isAnomali && status === 'DIPESAN';
  const isOccupied = !isAnomali && status === 'TERISI';
  const isMotor = (jenisKendaraan || slot.jenisKendaraan || 'MOBIL').toUpperCase() === 'MOTOR';
  const platNomor = slot.kendaraanAktif?.platNomor || slot._platNomor || null;

  // Warna garis kuning marka sesuai skema SketchUp
  const lineColor = isAnomali
    ? 'border-rose-500/85'
    : isReserved
      ? 'border-amber-400/90'
      : isLight
        ? 'border-amber-500/85'
        : 'border-amber-400/75';

  // Latar petak aspal per kondisi
  const bayBg = isAnomali
    ? (isLight ? 'bg-rose-500/[0.12]' : 'bg-rose-500/[0.14]')
    : isOccupied
      ? (isLight ? 'bg-emerald-500/[0.10]' : 'bg-emerald-500/[0.10]')
      : isReserved
        ? (isLight ? 'bg-amber-500/[0.12]' : 'bg-amber-500/[0.10]')
        : (isLight ? 'bg-white/60 hover:bg-white/95' : 'bg-[#12171e] hover:bg-[#171e27]');

  // Warna dot status sensor HC-SR04 di dinding belakang slot
  const sensorDotColor = isSensorOff
    ? 'bg-rose-500'
    : isAnomali
      ? 'bg-rose-500'
      : isOccupied
        ? 'bg-emerald-500'
        : isReserved
          ? 'bg-amber-400'
          : (isLight ? 'bg-emerald-600/80' : 'bg-emerald-400/80');

  const wheelStopClass = isLight
    ? 'bg-amber-500/90'
    : 'bg-amber-400/85';

  // Susunan arah hadap ke koridor: baris atas terbuka di BAWAH; baris bawah terbuka di ATAS
  const borderSides = isTopRow
    ? `border-t-2 border-x ${lineColor}`
    : `border-b-2 border-x ${lineColor}`;

  const variant = isAnomali ? 'anomaly' : isOccupied ? 'occupied' : 'reserved';

  const statusLabel = isSensorOff
    ? 'OFFLINE'
    : isAnomali
      ? 'ANOMALI'
      : isOccupied
        ? 'TERISI'
        : isReserved
          ? 'DIPESAN'
          : 'KOSONG';

  const titleTooltip = `${displayCode} · ${
    isSensorOff ? 'SENSOR OFFLINE' : statusLabel
  }${platNomor ? ` | ${platNomor}` : ''}`;

  return (
    <button
      type="button"
      onClick={() => onSlotClick?.(slot)}
      title={titleTooltip}
      className={`group relative flex-1 min-w-[74px] h-[118px] sm:h-[126px] ${borderSides} ${bayBg} flex flex-col ${
        isTopRow ? 'justify-between pt-1.5 pb-1.5' : 'justify-between pt-1.5 pb-1.5'
      } items-center px-1 transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:z-20 ${
        isAnomali ? 'pulse-anomaly' : ''
      } ${
        isSelected
          ? 'ring-2 ring-sky-400 z-20 shadow-[0_0_0_2px_rgba(56,189,248,0.28)]'
          : ''
      }`}
    >
      {/* T-cap marka ujung jalan (mengarah ke koridor) */}
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute ${
          isTopRow ? '-bottom-[1px]' : '-top-[1px]'
        } left-0 w-2 h-[2px] ${wheelStopClass}`}
      />
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute ${
          isTopRow ? '-bottom-[1px]' : '-top-[1px]'
        } right-0 w-2 h-[2px] ${wheelStopClass}`}
      />

      {/* Indikator kamera HP live atau jumlah insiden anomali */}
      {!isSensorOff && hasActivePhone && (
        <span
          title={lang === 'en' ? 'Phone camera live' : 'Kamera HP aktif'}
          className={`absolute top-1.5 right-1.5 z-20 inline-flex items-center gap-1 px-1 py-0.5 rounded border ${
            isLight
              ? 'bg-emerald-100 border-emerald-300'
              : 'bg-emerald-500/20 border-emerald-500/40'
          }`}
        >
          <span className={`w-1.5 h-1.5 rounded-full animate-pulse ${isLight ? 'bg-emerald-600' : 'bg-emerald-400'}`} />
          <span className={`font-mono text-[8px] font-bold leading-none ${isLight ? 'text-emerald-700' : 'text-emerald-300'}`}>CAM</span>
        </span>
      )}

      {isSensorOff && (
        <span
          title="Sensor IoT Offline"
          className="absolute top-1.5 right-1.5 z-20 inline-flex items-center justify-center w-4 h-4 rounded-full bg-rose-600 text-white shadow"
        >
          <WifiOff className="w-2.5 h-2.5" strokeWidth={2.4} aria-hidden="true" />
        </span>
      )}

      {!isSensorOff && anomalyCount > 0 && (
        <span className="absolute -top-2 -right-1.5 z-20 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-mono font-bold flex items-center justify-center shadow">
          {anomalyCount}
        </span>
      )}

      {/* Bagian ujung dinding belakang (berisi sensor HC-SR04 + dual wheel-stops untuk baris atas) */}
      {isTopRow && (
        <div className="w-full flex flex-col items-center gap-1">
          <div className="flex items-center justify-center gap-1">
            <span className={`w-1.5 h-1.5 rounded-full ${sensorDotColor}`} aria-hidden="true" />
            <span className={`font-mono text-[10px] font-bold tracking-tight leading-none ${
              isAnomali
                ? (isLight ? 'text-rose-600' : 'text-rose-400')
                : isOccupied
                  ? (isLight ? 'text-emerald-700' : 'text-emerald-300')
                  : isReserved
                    ? (isLight ? 'text-amber-700' : 'text-amber-300')
                    : (isLight ? 'text-slate-700' : 'text-slate-300')
            }`}>
              {displayCode}
            </span>
          </div>
          {/* Dual wheel-stops persis desain SketchUp */}
          <div className="flex items-center justify-center gap-2.5 w-full px-2">
            <span className={`h-[3px] flex-1 max-w-[16px] rounded-full ${wheelStopClass}`} />
            <span className={`h-[3px] flex-1 max-w-[16px] rounded-full ${wheelStopClass}`} />
          </div>
        </div>
      )}

      {/* Badan tengah bay: Siluet kendaraan / slot kosong */}
      <div className="flex-1 flex flex-col items-center justify-center w-full my-0.5 relative">
        {(isOccupied || isReserved || (isAnomali && platNomor)) ? (
          isMotor ? (
            <TopDownMotoSvg isTopRow={isTopRow} variant={variant} isLight={isLight} />
          ) : (
            <TopDownCarSvg isTopRow={isTopRow} variant={variant} isLight={isLight} />
          )
        ) : isAnomali ? (
          <div className="flex flex-col items-center gap-0.5 text-rose-500">
            <AlertTriangle className="w-5 h-5" strokeWidth={2} aria-hidden="true" />
            <span className="font-mono text-[9px] font-bold uppercase tracking-tight">
              {isSensorOff ? 'OFFLINE' : 'ANOMALI'}
            </span>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-1 opacity-55 group-hover:opacity-100 transition-opacity">
            <span className={`font-mono text-[9px] uppercase tracking-wider px-1.5 py-0.5 rounded border border-dashed ${
              isLight ? 'border-slate-300 text-slate-500' : 'border-slate-700 text-slate-500'
            }`}>
              {lang === 'en' ? 'EMPTY' : 'KOSONG'}
            </span>
            <Camera
              className={`w-3.5 h-3.5 opacity-0 group-hover:opacity-80 transition-opacity ${
                isLight ? 'text-slate-600' : 'text-slate-400'
              }`}
              strokeWidth={1.8}
              aria-hidden="true"
            />
          </div>
        )}
      </div>

      {/* Footer atau dinding belakang untuk baris bawah */}
      {isTopRow ? (
        <div className="w-full flex items-center justify-center min-h-[16px]">
          {platNomor ? (
            <span
              className={`font-mono text-[9px] font-semibold px-1.5 py-0.5 rounded truncate max-w-[92%] leading-none ${
                isOccupied
                  ? (isLight ? 'bg-emerald-600 text-white' : 'bg-emerald-500/20 text-emerald-200 border border-emerald-500/35')
                  : isReserved
                    ? (isLight ? 'bg-amber-600 text-white' : 'bg-amber-500/20 text-amber-200 border border-amber-500/35')
                    : 'bg-rose-500/20 text-rose-200 border border-rose-500/35'
              }`}
            >
              {platNomor}
            </span>
          ) : (
            <span className={`font-mono text-[9px] opacity-0 group-hover:opacity-75 transition-opacity ${
              isLight ? 'text-slate-600' : 'text-slate-400'
            }`}>
              CCTV
            </span>
          )}
        </div>
      ) : (
        <div className="w-full flex flex-col items-center gap-1">
          {platNomor && (
            <span
              className={`font-mono text-[9px] font-semibold px-1.5 py-0.5 rounded truncate max-w-[92%] leading-none mb-0.5 ${
                isOccupied
                  ? (isLight ? 'bg-emerald-600 text-white' : 'bg-emerald-500/20 text-emerald-200 border border-emerald-500/35')
                  : isReserved
                    ? (isLight ? 'bg-amber-600 text-white' : 'bg-amber-500/20 text-amber-200 border border-amber-500/35')
                    : 'bg-rose-500/20 text-rose-200 border border-rose-500/35'
              }`}
            >
              {platNomor}
            </span>
          )}
          {/* Dual wheel-stops di sisi dinding bawah */}
          <div className="flex items-center justify-center gap-2.5 w-full px-2">
            <span className={`h-[3px] flex-1 max-w-[16px] rounded-full ${wheelStopClass}`} />
            <span className={`h-[3px] flex-1 max-w-[16px] rounded-full ${wheelStopClass}`} />
          </div>
          <div className="flex items-center justify-center gap-1">
            <span className={`w-1.5 h-1.5 rounded-full ${sensorDotColor}`} aria-hidden="true" />
            <span className={`font-mono text-[10px] font-bold tracking-tight leading-none ${
              isAnomali
                ? (isLight ? 'text-rose-600' : 'text-rose-400')
                : isOccupied
                  ? (isLight ? 'text-emerald-700' : 'text-emerald-300')
                  : isReserved
                    ? (isLight ? 'text-amber-700' : 'text-amber-300')
                    : (isLight ? 'text-slate-700' : 'text-slate-300')
            }`}>
              {displayCode}
            </span>
          </div>
        </div>
      )}

      {/* Kotak tooltip detail saat hover jika slot anomali / sensor offline */}
      {isAnomali && (
        <div className={`pointer-events-none hidden group-hover:block absolute ${
          isTopRow ? 'top-full mt-2' : 'bottom-full mb-2'
        } left-1/2 -translate-x-1/2 w-52 border border-rose-500/70 p-2.5 rounded-lg shadow-xl z-50 text-left ${
          isLight ? 'bg-white text-slate-800' : 'bg-[#121821] text-slate-100'
        }`}>
          <p className="text-xs text-rose-500 font-semibold mb-1">
            {isSensorOff ? 'Sensor IoT Offline' : 'Anomali Terdeteksi'}
          </p>
          <p className="text-[11px] font-mono text-text-muted">Slot: {displayCode}</p>
          {isSensorOff ? (
            <p className="text-[11px] text-rose-400 mt-1 leading-snug">
              Sensor offline. Slot ini dilewati dari alokasi parkir.
            </p>
          ) : platNomor ? (
            <p className="text-[11px] font-mono text-text-muted mt-0.5">Plat: {platNomor}</p>
          ) : null}
        </div>
      )}
    </button>
  );
}

// Komponen tiang kolom beton struktural di tepi jalan antara pasangan slot
function StructuralPillar({ isLight, isTopRow }) {
  return (
    <div
      aria-hidden="true"
      className={`w-3 sm:w-3.5 shrink-0 flex ${
        isTopRow ? 'items-end pb-1' : 'items-start pt-1'
      } justify-center relative`}
    >
      {/* Balok langit-langit / struktur bay tipis */}
      <span
        className={`absolute inset-y-0 w-[1px] ${
          isLight ? 'bg-slate-300/70' : 'bg-white/[0.06]'
        }`}
      />
      {/* Kolom tiang beton kotak di tepi koridor persis referensi SketchUp */}
      <span
        className={`relative z-10 w-2.5 h-3.5 rounded-[2px] border ${
          isLight
            ? 'bg-slate-300 border-slate-400 shadow-xs'
            : 'bg-[#2a3340] border-[#424f61]'
        }`}
      />
    </div>
  );
}

export default function ParkingFloorPlan({
  slots = [],
  jenisKendaraan = 'MOBIL',
  lantai = 1,
  activePhoneSlots = [],
  selectedSlotId = null,
  onSlotClick,
  lang = 'id',
  isLight: isLightProp,
  headerRight = null,
}) {
  // Deteksi tema terang reaktif bila komponen induk tidak meneruskan prop isLight eksplisit
  const [domIsLight, setDomIsLight] = useState(() =>
    typeof document !== 'undefined' && document.documentElement.classList.contains('light-theme')
  );

  useEffect(() => {
    if (typeof isLightProp === 'boolean') return undefined;
    const sync = () => {
      setDomIsLight(document.documentElement.classList.contains('light-theme'));
    };
    window.addEventListener(EVENT_THEME_CHANGE, sync);
    window.addEventListener(EVENT_USER_CHANGE, sync);
    return () => {
      window.removeEventListener(EVENT_THEME_CHANGE, sync);
      window.removeEventListener(EVENT_USER_CHANGE, sync);
    };
  }, [isLightProp]);

  const isLight = typeof isLightProp === 'boolean' ? isLightProp : domIsLight;

  // Urutkan slot berdasarkan kode numerik lalu pasangkan atas-bawah per kolom (01 atas & 02 bawah, 03 atas & 04 bawah, dst.)
  const orderedSlots = [...slots].sort((a, b) =>
    String(a.idSlot || '').localeCompare(String(b.idSlot || ''), undefined, { numeric: true, sensitivity: 'base' })
  );
  const topSlots = orderedSlots.filter((_, idx) => idx % 2 === 0);
  const bottomSlots = orderedSlots.filter((_, idx) => idx % 2 === 1);

  const topPairs = groupIntoPairs(topSlots);
  const bottomPairs = groupIntoPairs(bottomSlots);

  const floorLabel = lang === 'en' ? `Floor ${lantai}` : `Lantai ${lantai}`;
  const zoneLabel = jenisKendaraan === 'MOTOR'
    ? (lang === 'en' ? 'Motorcycle Zone' : 'Zona Motor')
    : (lang === 'en' ? 'Car Zone' : 'Zona Mobil');

  return (
    <div
      className={`rounded-xl border transition-colors overflow-hidden ${
        isLight
          ? 'bg-[#e9eef5] border-slate-300'
          : 'bg-[#0c1016] border-white/[0.08]'
      }`}
    >
      {/* Header Arsitektural Denah Lantai & Zona */}
      <div
        className={`px-4 py-2.5 border-b flex flex-wrap items-center justify-between gap-2 ${
          isLight
            ? 'bg-slate-200/75 border-slate-300 text-slate-700'
            : 'bg-[#10161e] border-white/[0.07] text-slate-300'
        }`}
      >
        <div className="flex items-center gap-2 text-xs font-mono">
          <span className="w-2 h-2 rounded-full bg-emerald-500" aria-hidden="true" />
          <span className="font-semibold uppercase tracking-wider">
            {floorLabel} · {zoneLabel}
          </span>
          <span className={isLight ? 'text-slate-500' : 'text-slate-500'}>
            ({slots.length} Slot)
          </span>
        </div>
        {headerRight}
      </div>

      {/* Kanvas Denah 2D dengan Pengguliran Horizontal Aman di Layar Kecil */}
      <div className="overflow-x-auto p-3 sm:p-4">
        <div className="min-w-[660px] relative flex items-stretch">
          {/* Portal Ramp / Gerbang Masuk di Sisi Kiri agar Slot 01/09 Menjadi Slot Terdekat dari Pintu Masuk */}
          <div className="w-8 sm:w-9 shrink-0 flex flex-col justify-center">
            <div
              className={`h-16 sm:h-20 rounded-l-md border-y-[4px] border-l-[4px] flex flex-col items-center justify-center gap-1 relative ${
                isLight
                  ? 'bg-slate-300 border-slate-400 text-slate-700'
                  : 'bg-[#1a222d] border-[#2e3846] text-slate-300'
              }`}
              title={lang === 'en' ? 'Basement Entry Ramp' : 'Akses Masuk Basement'}
            >
              {/* Palang barrier kecil */}
              <span
                aria-hidden="true"
                className="w-1 h-8 rounded-full bg-amber-400/90"
              />
              <span className="font-mono text-[8px] font-bold tracking-widest uppercase [writing-mode:vertical-rl] rotate-180 leading-none">
                GATE
              </span>
            </div>
          </div>

          {/* Bingkai Dinding Keliling Beton Area Parkir (Terbuka di sisi kiri untuk ramp masuk) */}
          <div
            className={`flex-1 rounded-r-lg border-y-[5px] border-r-[5px] border-l-[3px] relative ${
              isLight
                ? 'border-slate-400 bg-[#edf1f7]'
                : 'border-[#252e3a] bg-[#10151c]'
            }`}
          >
            {/* Tekstur grid halus blueprint / aspal */}
            <div
              aria-hidden="true"
              className={`pointer-events-none absolute inset-0 bg-[size:22px_22px] ${
                isLight
                  ? 'bg-[linear-gradient(rgba(15,23,42,0.035)_1px,transparent_1px),linear-gradient(90deg,rgba(15,23,42,0.035)_1px,transparent_1px)]'
                  : 'bg-[linear-gradient(rgba(255,255,255,0.025)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.025)_1px,transparent_1px)]'
              }`}
            />

            {/* Konten Baris Atas + Koridor Jalan + Baris Bawah */}
            <div className="relative z-10 p-2 sm:p-2.5 flex flex-col">
              {/* BARIS ATAS: Pasangan Bay Parkir dengan Kolom Beton Antar Pasangan */}
              <div className="flex items-stretch gap-1">
                {topPairs.map((pair, idx) => (
                  <div key={`top-pair-${idx}`} className="flex flex-1 items-stretch gap-1">
                    <div className="flex flex-1 items-stretch gap-[2px]">
                      {pair.map((slot) => (
                        <ParkingBayStall
                          key={slot.idSlot}
                          slot={slot}
                          isTopRow
                          jenisKendaraan={jenisKendaraan}
                          isLight={isLight}
                          isSelected={selectedSlotId === slot.idSlot}
                          hasActivePhone={activePhoneSlots.includes(slot.idSlot?.toUpperCase())}
                          anomalyCount={slot._anomalyCount || 0}
                          onSlotClick={onSlotClick}
                          lang={lang}
                        />
                      ))}
                    </div>
                    {idx < topPairs.length - 1 && <StructuralPillar isLight={isLight} isTopRow />}
                  </div>
                ))}
              </div>

              {/* KORIDOR JALAN TENGAH: Garis Marka Kuning + Panah Arah Kanan dari Gerbang Masuk Kiri */}
              <div
                aria-label="Koridor Utama Kendaraan"
                className={`relative h-12 sm:h-14 my-0.5 flex items-center justify-between px-6 border-y-2 ${
                  isLight
                    ? 'bg-[#dfe5ee] border-amber-500/85'
                    : 'bg-[#171e27] border-amber-400/75'
                }`}
              >
                {/* Garis tengah jalan putus-putus */}
                <span
                  aria-hidden="true"
                  className={`pointer-events-none absolute inset-x-3 top-1/2 -translate-y-1/2 border-t border-dashed ${
                    isLight ? 'border-slate-400/70' : 'border-slate-600/60'
                  }`}
                />

                {/* 4 Panah arah lalu lintas kuning mengarah ke kanan dari gerbang masuk kiri */}
                {[0, 1, 2, 3].map((arrowIdx) => (
                  <div
                    key={arrowIdx}
                    className="relative z-10 flex items-center justify-center"
                    aria-hidden="true"
                  >
                    <svg viewBox="0 0 36 16" className="w-8 h-3.5 sm:w-9 sm:h-4">
                      <path
                        d="M2 8 L26 8 M26 8 L20 3 M26 8 L20 13"
                        fill="none"
                        stroke={isLight ? '#d97706' : '#facc15'}
                        strokeWidth="2.4"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </div>
                ))}
              </div>

              {/* BARIS BAWAH: Pasangan Bay Parkir Terbalik Menghadap Koridor */}
              <div className="flex items-stretch gap-1">
                {bottomPairs.map((pair, idx) => (
                  <div key={`bot-pair-${idx}`} className="flex flex-1 items-stretch gap-1">
                    <div className="flex flex-1 items-stretch gap-[2px]">
                      {pair.map((slot) => (
                        <ParkingBayStall
                          key={slot.idSlot}
                          slot={slot}
                          isTopRow={false}
                          jenisKendaraan={jenisKendaraan}
                          isLight={isLight}
                          isSelected={selectedSlotId === slot.idSlot}
                          hasActivePhone={activePhoneSlots.includes(slot.idSlot?.toUpperCase())}
                          anomalyCount={slot._anomalyCount || 0}
                          onSlotClick={onSlotClick}
                          lang={lang}
                        />
                      ))}
                    </div>
                    {idx < bottomPairs.length - 1 && <StructuralPillar isLight={isLight} isTopRow={false} />}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
