// Import gambar logo resmi Smart Parking dari direktori aset lokal
import logoSmartParking from '../assets/Logo.png';

// Deklarasi fungsi komponen publik AuthBrand untuk logo dan identitas merek bersama pada seluruh halaman autentikasi
export default function AuthBrand() {
  // Mengembalikan elemen JSX header identitas sistem Smart Parking
  return (
    // Wadah header di posisi atas kartu autentikasi dengan penataan vertikal terpusat
    <header className="mb-6 flex flex-col items-center text-center select-none">
      {/* Baris logo resmi Smart Parking dan nama produk */}
      <div className="flex items-center gap-2.5">
        {/* Gambar logo resmi Smart Parking */}
        <img
          src={logoSmartParking}
          alt="Logo Smart Parking"
          className="h-10 w-auto object-contain drop-shadow-[0_0_6px_rgba(255,255,255,0.22)]"
        />
        {/* Nama merek utama aplikasi */}
        <span className="font-bold text-xl tracking-tight text-white auth-brand-text transition-colors">Smart Parking</span>
      </div>
    </header>
  );
}
