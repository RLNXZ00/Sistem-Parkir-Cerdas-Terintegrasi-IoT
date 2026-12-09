// Definisi konstanta array OPSI untuk daftar opsi jenis kendaraan yang didukung sistem (Mobil dan Motor)
const OPSI = [
  // Objek opsi jenis kendaraan MOBIL dengan label 'Mobil' dan ikon Material Symbols 'directions_car'
  { key: 'MOBIL', label: 'Mobil', icon: 'directions_car' },
  // Objek opsi jenis kendaraan MOTOR dengan label 'Motor' dan ikon Material Symbols 'two_wheeler'
  { key: 'MOTOR', label: 'Motor', icon: 'two_wheeler' },
];

// Deklarasi fungsi komponen publik JenisKendaraanToggle dengan parameter props jenis, onChange, dan accent
export default function JenisKendaraanToggle({ jenis, onChange, accent = 'sky' }) {
  // Menentukan kelas CSS warna aktif berdasarkan nilai prop accent (rose untuk exit, emerald-sky untuk entry)
  const warnaAktif = accent === 'red'
    ? 'bg-rose-500/20 text-rose-200 border-rose-400/50 shadow-[0_0_16px_rgba(244,63,94,0.25)]'
    : 'bg-emerald-500/20 text-emerald-200 border-emerald-400/50 shadow-[0_0_16px_rgba(16,185,129,0.22)]';

  // Mengembalikan elemen JSX antarmuka tombol sakelar jenis kendaraan berbentuk kapsul modern
  return (
    <div
      role="tablist"
      aria-label="Pilih jenis kendaraan"
      className="kiosk-pill flex items-center gap-1 p-1 rounded-full"
    >
      {OPSI.map((o) => {
        const aktif = o.key === jenis;
        return (
          <button
            key={o.key}
            id={`btn-jenis-${o.key.toLowerCase()}`}
            type="button"
            role="tab"
            aria-selected={aktif}
            onClick={() => !aktif && onChange(o.key)}
            className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border text-xs font-semibold tracking-wide transition-all duration-200 cursor-pointer ${
              aktif
                ? warnaAktif
                : 'border-transparent text-slate-400 hover:text-slate-100 hover:bg-white/[0.06]'
            }`}
          >
            <span className="material-symbols-outlined text-[17px]">{o.icon}</span>
            <span>{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}
