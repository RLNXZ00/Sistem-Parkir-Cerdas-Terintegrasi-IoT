// Import gambar logo resmi Smart Parking dari direktori aset lokal
import logoSmartParking from '../assets/Logo.png';

// Deklarasi fungsi komponen publik AuthBrand untuk logo dan identitas merek pada seluruh halaman autentikasi
export default function AuthBrand({ showBadge = true }) {
  // Mengembalikan elemen JSX header identitas sistem Smart Parking
  return (
    // Wadah header di posisi atas kartu autentikasi dengan penataan vertikal terpusat
    <header className="mb-6 flex flex-col items-center text-center select-none">
      {/* Baris logo resmi Smart Parking dan nama produk */}
      <div className={`flex items-center gap-2.5 ${showBadge ? 'mb-2' : ''}`}>
        {/* Gambar logo resmi Smart Parking */}
        <img
          src={logoSmartParking}
          alt="Logo Smart Parking"
          className="h-10 w-auto object-contain drop-shadow-[0_0_6px_rgba(255,255,255,0.22)]"
        />
        {/* Nama merek utama aplikasi */}
        <span className="font-bold text-xl tracking-tight text-white auth-brand-text transition-colors">Smart Parking</span>
      </div>
      {/* Lencana status integrasi teknologi Green-IoT (opsional berdasarkan properti showBadge) */}
      {showBadge && (
        <div className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-[#161c22] border border-[#2b3540] auth-brand-badge shadow-sm transition-colors">
          {/* Titik indikator berwarna hijau */}
          <span className="w-1.5 h-1.5 rounded-full bg-[#2e8b57]"></span>
          {/* Teks label lencana berhuruf kapital bergaya monospace */}
          <span className="font-mono text-xs uppercase tracking-widest text-[#7ed99e] font-medium">
            GREEN-IOT INTEGRATED
          </span>
        </div>
      )}
    </header>
  );
}
