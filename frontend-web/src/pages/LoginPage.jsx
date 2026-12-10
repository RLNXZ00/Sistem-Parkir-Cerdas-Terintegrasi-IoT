// Import hook useState dan useEffect dari pustaka react untuk manajemen state lokal dan sinkronisasi tema
import { useState, useEffect } from 'react';
// Import hook useNavigate dari react-router-dom untuk perpindahan antar halaman
import { useNavigate } from 'react-router-dom';
// Import ikon Lucide profesional untuk form login
import { AlertCircle, ArrowRight, Eye, EyeOff, Loader2, Lock, LogIn, User } from 'lucide-react';
// Import komponen AuthBrand untuk identitas visual logo SPCT
import AuthBrand from '../components/AuthBrand';
// Import komponen AuthFooter untuk catatan kaki halaman autentikasi
import AuthFooter from '../components/AuthFooter';
// Import komponen AuthThemeToggle untuk beralih antara mode gelap dan terang di portal tamu
import AuthThemeToggle from '../components/AuthThemeToggle';
// Import utilitas preferensi per akun agar tema dan bahasa tiap akun terisolasi
import { notifyUserSessionChanged, syncCurrentUserTheme } from '../utils/userPreferences';

// Mendefinisikan alamat dasar server backend Spring Boot (gunakan proxy Vite '/api' saat berjalan di HTTPS)
const API_BASE =
  typeof window !== 'undefined' && window.location.protocol === 'https:'
    ? ''
    : 'http://localhost:8081';

// Deklarasi fungsi komponen publik LoginPage untuk antarmuka masuk akun petugas atau manajer
export default function LoginPage() {
  // Inisialisasi state showPassword bertipe boolean dengan nilai awal false untuk status visibilitas kata sandi
  const [showPassword, setShowPassword] = useState(false);
  // Inisialisasi state username bertipe string dengan nilai awal string kosong
  const [username, setUsername] = useState('');
  // Inisialisasi state password bertipe string dengan nilai awal string kosong
  const [password, setPassword] = useState('');
  // Inisialisasi state isLoading bertipe boolean dengan nilai awal false untuk indikator loading proses login
  const [isLoading, setIsLoading] = useState(false);
  // Inisialisasi state error bertipe string dengan nilai awal string kosong untuk menampilkan pesan galat
  const [error, setError] = useState('');
  // Inisialisasi fungsi navigate menggunakan hook useNavigate
  const navigate = useNavigate();

  // Menyinkronkan tema portal autentikasi dari kunci tamu terisolasi tanpa membawa tema akun lain
  useEffect(() => {
    syncCurrentUserTheme(null, '/');
  }, []);

  // Deklarasi fungsi asinkron handleSubmit untuk memvalidasi dan mengirim kredensial login ke backend
  const handleSubmit = async (e) => {
    // Mencegah perilaku default pengiriman formulir HTML (refresh halaman)
    e.preventDefault();
    // Mengaktifkan status loading saat proses otentikasi berlangsung
    setIsLoading(true);
    // Mereset pesan galat sebelumnya menjadi string kosong
    setError('');

    try {
      // Mengirimkan permintaan HTTP POST ke endpoint backend /api/auth/login dengan body JSON
      const res = await fetch(`${API_BASE}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });

      // Mengonversi data respons backend ke format objek JSON
      const data = await res.json();

      // Jika respons HTTP tidak berhasil (misalnya kode 401 Unauthorized atau 403 Forbidden)
      if (!res.ok) {
        // Tampilkan pesan galat dari backend atau pesan peringatan standar
        setError(data.pesan || 'Login gagal. Periksa Username / NIP dan kata sandi Anda.');
        return;
      }

      // Menyimpan data sesi login pengguna ke dalam sessionStorage peramban
      sessionStorage.setItem('spct_user', JSON.stringify(data));

      // Menerapkan preferensi tema dan bahasa milik akun yang baru masuk secara mandiri
      notifyUserSessionChanged(data);

      // Mereset filter denah slot parkir agar kembali ke konfigurasi bawaan Mobil Lantai 1
      sessionStorage.removeItem('spct_peta_slot');

      // Mengarahkan rute pengguna berdasarkan peran otorisasi (Role-Based Access Control)
      if (data.role === 'ADMIN' || data.role === 'Manajemen RS') {
        // Jika peran administrator atau manajemen rumah sakit, arahkan ke dashboard manajemen
        navigate('/dashboard-management');
      } else {
        // Jika peran petugas lapangan biasa, arahkan ke dashboard operasional lapangan
        navigate('/dashboard');
      }
    } catch {
      // Menangkap kegagalan jaringan jika server backend tidak dapat dihubungi
      setError('Tidak dapat terhubung ke server. Pastikan backend berjalan di port 8081.');
    } finally {
      // Mematikan status loading setelah proses otentikasi selesai dieksekusi
      setIsLoading(false);
    }
  };

  // Mengembalikan elemen antarmuka JSX halaman autentikasi masuk (Login)
  return (
    // Wadah utama layar penuh dengan tata letak vertikal responsif
    <div className="min-h-screen auth-page-wrapper flex flex-col justify-between transition-colors duration-200 relative overflow-hidden">
      {/* Lapisan kisi arsitektural tipis di latar belakang */}
      <div className="pointer-events-none absolute inset-0 auth-grid-overlay" aria-hidden="true" />

      {/* Pengalih mode gelap/terang khusus halaman tamu */}
      <AuthThemeToggle />

      {/* Area tengah pembungkus kartu login */}
      <div className="relative z-10 flex-1 flex flex-col items-center justify-center px-4 py-10 sm:p-6">
        {/* Komponen logo dan header merek bersama SPCT */}
        <AuthBrand />

        {/* Kontainer utama kartu otentikasi */}
        <main className="w-full max-w-[420px]">
          <div className="auth-card border rounded-2xl p-6 sm:p-8 flex flex-col gap-6 transition-colors duration-200">

            {/* Bagian judul selamat datang dan petunjuk pengisian */}
            <div className="flex flex-col gap-1.5">
              <h1 className="text-[22px] font-semibold tracking-tight auth-title">
                Selamat Datang
              </h1>
              <p className="text-[13px] auth-subtitle leading-relaxed">
                Masukkan username atau NIP terdaftar untuk mengakses Sistem Parkir Cerdas Terintegrasi IoT.
              </p>
            </div>

            {/* Tampilan spanduk pesan galat jika login gagal */}
            {error && (
              <div
                role="alert"
                aria-live="polite"
                className="flex items-start gap-2.5 border auth-error-banner rounded-lg px-3.5 py-3 text-[13px] leading-snug"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={2} aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            {/* Formulir masukan data login */}
            <form className="flex flex-col gap-4" onSubmit={handleSubmit}>

              {/* Kolom isian Username atau Nomor Induk Pegawai (NIP) */}
              <div className="flex flex-col gap-1.5">
                <label className="text-[13px] font-medium auth-label" htmlFor="username">
                  Username atau NIP
                </label>
                <div className="relative group">
                  <User
                    className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 group-focus-within:text-emerald-500 transition-colors"
                    strokeWidth={1.8}
                    aria-hidden="true"
                  />
                  <input
                    id="username"
                    name="username"
                    type="text"
                    autoComplete="username"
                    spellCheck={false}
                    placeholder="Masukkan username atau NIP…"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    required
                    className="w-full h-11 auth-input border rounded-lg pl-10 pr-3.5 text-sm transition-colors"
                  />
                </div>
              </div>

              {/* Kolom isian Kata Sandi (Password) */}
              <div className="flex flex-col gap-1.5">
                <div className="flex justify-between items-center gap-2">
                  <label className="text-[13px] font-medium auth-label" htmlFor="password">
                    Kata Sandi
                  </label>
                  {/* Tombol navigasi lupa kata sandi */}
                  <button
                    type="button"
                    onClick={() => navigate('/reset-password')}
                    className="text-xs font-medium auth-link rounded px-1 -mr-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 cursor-pointer"
                  >
                    Lupa kata sandi?
                  </button>
                </div>
                <div className="relative group">
                  <Lock
                    className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 group-focus-within:text-emerald-500 transition-colors"
                    strokeWidth={1.8}
                    aria-hidden="true"
                  />
                  <input
                    id="password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    placeholder="Masukkan kata sandi…"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    className="w-full h-11 auth-input border rounded-lg pl-10 pr-10 text-sm transition-colors"
                  />
                  {/* Tombol untuk memperlihatkan atau menyembunyikan karakter kata sandi */}
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                    className="auth-icon-btn absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-md flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 cursor-pointer"
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" strokeWidth={1.8} aria-hidden="true" />
                    ) : (
                      <Eye className="w-4 h-4" strokeWidth={1.8} aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              {/* Tombol pemicu proses login */}
              <button
                id="btn-login"
                type="submit"
                disabled={isLoading}
                className="spct-btn-primary mt-2 w-full h-11 rounded-lg font-semibold text-sm flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#10161e] cursor-pointer"
              >
                {isLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" strokeWidth={2} aria-hidden="true" />
                    <span>Memverifikasi…</span>
                  </>
                ) : (
                  <>
                    <LogIn className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
                    <span>Masuk ke Sistem</span>
                  </>
                )}
              </button>
            </form>

            {/* Bagian tautan menuju halaman pendaftaran akun baru */}
            <div className="flex items-center justify-between pt-4 border-t auth-card-header text-[13px]">
              <span className="auth-subtitle">Belum memiliki akun?</span>
              <button
                type="button"
                onClick={() => navigate('/registrasi')}
                className="auth-link font-medium inline-flex items-center gap-1 rounded px-1 -mr-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 cursor-pointer"
              >
                <span>Daftar di sini</span>
                <ArrowRight className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
              </button>
            </div>
          </div>
        </main>
      </div>
      {/* Komponen footer merek dagang dan status simpul */}
      <AuthFooter />
    </div>
  );
}
