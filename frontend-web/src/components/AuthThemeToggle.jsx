// Import hook useState dan useEffect dari pustaka react untuk manajemen state lokal dan siklus hidup komponen
import { useState, useEffect } from 'react';
// Import ikon Lucide presisi untuk pengalih tema terang dan gelap
import { Moon, Sun } from 'lucide-react';
// Import utilitas preferensi tema per akun agar perubahan tema tidak saling menimpa antar akun
import { getCurrentUserTheme, setCurrentUserTheme, syncCurrentUserTheme } from '../utils/userPreferences';

// Deklarasi fungsi komponen publik AuthThemeToggle untuk tombol pengubah tema (Dark/Light) pada halaman autentikasi
export default function AuthThemeToggle() {
  // Inisialisasi state theme bertipe string sesuai preferensi akun/tamu saat ini
  const [theme, setTheme] = useState(() => getCurrentUserTheme());

  // Hook useEffect untuk menyelaraskan kelas tema pada elemen root HTML saat awal render
  useEffect(() => {
    syncCurrentUserTheme();
  }, []);

  // Deklarasi fungsi toggleTheme untuk membalik status tema antara mode gelap dan terang
  const toggleTheme = () => {
    const nextTheme = theme === 'dark' ? 'light' : 'dark';
    setTheme(setCurrentUserTheme(nextTheme));
  };

  // Evaluasi boolean apakah tema aktif saat ini adalah mode terang
  const isLight = theme === 'light';

  // Mengembalikan elemen antarmuka JSX tombol floating pengubah tema
  return (
    // Wadah tombol mengambang di pojok kanan atas layar dengan indeks z tinggi
    <div className="fixed top-4 right-4 sm:top-6 sm:right-6 z-30 select-none">
      {/* Tombol pemicu penggantian tema dengan permukaan arsitektural rapi dan fokus aksesibel */}
      <button
        type="button"
        onClick={toggleTheme}
        aria-label={isLight ? 'Mode Terang, beralih ke mode gelap' : 'Mode Gelap, beralih ke mode terang'}
        title={isLight ? 'Beralih ke Mode Gelap' : 'Beralih ke Mode Terang'}
        className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full border text-xs font-medium transition-colors duration-150 cursor-pointer backdrop-blur-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 ${
          isLight
            ? 'bg-white/90 border-slate-200 text-slate-700 hover:bg-slate-50 hover:border-slate-300 shadow-sm'
            : 'bg-[#10161e]/85 border-white/10 text-slate-300 hover:bg-[#17202b] hover:border-white/20 hover:text-white shadow-sm'
        }`}
      >
        {isLight ? (
          <Sun className="w-3.5 h-3.5 text-amber-500 shrink-0" strokeWidth={2} aria-hidden="true" />
        ) : (
          <Moon className="w-3.5 h-3.5 text-emerald-400 shrink-0" strokeWidth={2} aria-hidden="true" />
        )}
        <span>{isLight ? 'Mode Terang' : 'Mode Gelap'}</span>
      </button>
    </div>
  );
}
