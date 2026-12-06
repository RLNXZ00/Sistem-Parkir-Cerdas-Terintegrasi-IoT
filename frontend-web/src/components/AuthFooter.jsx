// Deklarasi fungsi komponen publik AuthFooter untuk catatan kaki bersama pada seluruh halaman autentikasi
export default function AuthFooter() {
  // Mengembalikan elemen antarmuka JSX catatan kaki sistem
  return (
    // Wadah footer di bagian bawah layar dengan batas garis atas dan penataan fleksibel responsif
    <footer className="w-full py-4 px-6 border-t border-[#182028] auth-footer-border flex flex-col sm:flex-row items-center justify-between text-xs text-[#6e8294] transition-colors">
      {/* Teks hak cipta sistem SPCT IoT Universitas Sanata Dharma */}
      <span>© 2026 SPCT IoT Systems — Universitas Sanata Dharma. All rights reserved.</span>
    </footer>
  );
}
