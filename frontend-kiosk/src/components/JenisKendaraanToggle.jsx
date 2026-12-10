// Import ikon SVG standar Figma untuk opsi jenis kendaraan Mobil dan Motor
import { BikeIcon, CarIcon } from './KioskIcons';

// Definisi konstanta array OPSI untuk daftar opsi jenis kendaraan yang didukung sistem (Mobil dan Motor)
const OPSI = [
  { key: 'MOBIL', label: 'Mobil', Icon: CarIcon },
  { key: 'MOTOR', label: 'Motor', Icon: BikeIcon },
];

// Deklarasi fungsi komponen publik JenisKendaraanToggle dengan parameter props jenis, onChange, dan accent
export default function JenisKendaraanToggle({ jenis, onChange, accent = 'sky' }) {
  const activeClass = accent === 'red' ? 'kiosk-seg-exit font-semibold' : 'kiosk-seg-entry font-semibold';

  // Mengembalikan elemen JSX kontrol segmen jenis kendaraan seragam dengan kontrol header lain (h-9 rounded-lg)
  return (
    <div
      role="tablist"
      aria-label="Pilih jenis kendaraan"
      className="kiosk-pill h-9 inline-flex items-center gap-1 p-1 rounded-lg"
    >
      {OPSI.map((o) => {
        const aktif = o.key === jenis;
        const IconComp = o.Icon;
        return (
          <button
            key={o.key}
            id={`btn-jenis-${o.key.toLowerCase()}`}
            type="button"
            role="tab"
            aria-selected={aktif}
            onClick={() => !aktif && onChange(o.key)}
            className={`h-7 inline-flex items-center gap-1.5 px-3 rounded-md text-xs transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/60 ${
              aktif
                ? activeClass
                : 'border border-transparent font-medium text-slate-400 hover:text-slate-100 hover:bg-white/[0.05]'
            }`}
          >
            <IconComp className="w-3.5 h-3.5 shrink-0" />
            <span>{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}
