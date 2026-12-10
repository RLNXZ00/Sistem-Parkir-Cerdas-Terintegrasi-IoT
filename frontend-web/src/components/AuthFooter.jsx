// Deklarasi fungsi komponen publik AuthFooter untuk catatan kaki bersama pada seluruh halaman autentikasi
export default function AuthFooter() {
  // Mengembalikan elemen antarmuka JSX catatan kaki sistem
  return (
    // Wadah footer di bagian bawah layar dengan batas hairline atas dan penataan fleksibel responsif
    <footer className="relative z-10 w-full py-4 px-6 border-t auth-footer-border flex flex-col sm:flex-row items-center justify-between gap-2 text-xs transition-colors">
      {/* Teks hak cipta sistem SPCT IoT Universitas Sanata Dharma */}
      <span>© 2026 SPCT IoT Systems — Universitas Sanata Dharma.</span>
      <span className="font-mono text-[11px] opacity-80">v2.0 · Smart Parking Control Tower</span>
    </footer>
  );
}
