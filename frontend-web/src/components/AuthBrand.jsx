// Import gambar logo resmi Smart Parking dari direktori aset lokal
import logoSmartParking from '../assets/Logo.png';

// Deklarasi fungsi komponen publik AuthBrand untuk logo dan identitas merek bersama pada seluruh halaman autentikasi
export default function AuthBrand() {
  // Mengembalikan elemen JSX header identitas sistem Smart Parking
  return (
    // Wadah header di posisi atas kartu autentikasi dengan penataan terpusat
    <header className="mb-7 flex flex-col items-center text-center select-none">
      {/* Baris logo resmi Smart Parking dan nama produk */}
      <div className="flex items-center gap-3">
        {/* Gambar logo resmi SPCT AIoT */}
        <img
          src={logoSmartParking}
          alt="Logo SPCT AIoT"
          width="36"
          height="36"
          className="h-9 w-9 object-contain shrink-0"
        />
        <div className="flex flex-col items-start text-left">
          {/* Nama merek utama aplikasi selaras dengan bilah samping */}
          <span className="font-bold text-lg leading-tight tracking-tight auth-brand-text transition-colors">
            SPCT AIoT
          </span>
          {/* Subjudul ringkas platform SPCT AIoT */}
          <span className="font-mono text-[11px] leading-tight auth-subtitle tracking-tight">
            Sistem Monitoring Parkir Terpadu
          </span>
        </div>
      </div>
    </header>
  );
}
