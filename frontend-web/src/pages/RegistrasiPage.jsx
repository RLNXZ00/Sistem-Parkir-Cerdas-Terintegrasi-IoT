// Import hook useState dan useEffect dari pustaka react untuk penanganan state dan sinkronisasi tema
import { useState, useEffect } from 'react';
// Import hook useNavigate dari react-router-dom untuk navigasi antar halaman
import { useNavigate } from 'react-router-dom';
// Import ikon Lucide profesional untuk form registrasi
import {
  AlertCircle,
  ArrowRight,
  AtSign,
  CheckCircle2,
  ChevronDown,
  Circle,
  Eye,
  EyeOff,
  IdCard,
  Loader2,
  Lock,
  LogIn,
  ShieldCheck,
  User,
} from 'lucide-react';
// Import komponen AuthBrand untuk identitas visual logo SPCT
import AuthBrand from '../components/AuthBrand';
// Import komponen AuthFooter untuk catatan kaki halaman registrasi
import AuthFooter from '../components/AuthFooter';
// Import komponen AuthThemeToggle untuk beralih antara mode gelap dan terang di portal tamu
import AuthThemeToggle from '../components/AuthThemeToggle';
// Import utilitas sinkronisasi tema tamu terisolasi
import { syncCurrentUserTheme } from '../utils/userPreferences';

// Mendefinisikan alamat dasar server backend Spring Boot (gunakan proxy Vite '/api' saat berjalan di HTTPS)
const API_BASE =
  typeof window !== 'undefined' && window.location.protocol === 'https:'
    ? ''
    : 'http://localhost:8081';

// Konfigurasi lencana tampilan untuk masing-masing tingkatan peran hak akses pengguna
const ROLE_CONFIG = {
  rs: { label: 'Level 2 · Pengawas', className: 'bg-sky-500/10 border-sky-500/25 text-sky-400 auth-role-badge-rs' },
  field: { label: 'Level 1 · Operator Barrier', className: 'bg-emerald-500/10 border-emerald-500/25 text-emerald-400 auth-role-badge-field' }
};

// Deklarasi fungsi komponen publik RegistrasiPage untuk antarmuka pendaftaran akun pengguna baru
export default function RegistrasiPage() {
  // Inisialisasi state fullName bertipe string untuk menyimpan nama lengkap pengguna
  const [fullName, setFullName] = useState('');
  // Inisialisasi state nip bertipe string untuk nomor induk pegawai (wajib 8 digit)
  const [nip, setNip] = useState('');
  // Inisialisasi state username bertipe string untuk nama pengguna akun
  const [username, setUsername] = useState('');
  // Inisialisasi state password bertipe string untuk kata sandi utama
  const [password, setPassword] = useState('');
  // Inisialisasi state confirmPassword bertipe string untuk konfirmasi kata sandi
  const [confirmPassword, setConfirmPassword] = useState('');
  // Inisialisasi state showPassword bertipe boolean untuk visibilitas kata sandi utama
  const [showPassword, setShowPassword] = useState(false);
  // Inisialisasi state showConfirm bertipe boolean untuk visibilitas konfirmasi kata sandi
  const [showConfirm, setShowConfirm] = useState(false);
  // Inisialisasi state role bertipe string dengan nilai bawaan 'rs' (Manajemen RS)
  const [role, setRole] = useState('rs');
  // Inisialisasi state agreeTerms bertipe boolean untuk persetujuan syarat dan ketentuan
  const [agreeTerms, setAgreeTerms] = useState(false);
  // Inisialisasi state isLoading bertipe boolean untuk memantau status pengiriman data
  const [isLoading, setIsLoading] = useState(false);
  // Inisialisasi state error bertipe string untuk menampilkan pesan kesalahan validasi
  const [error, setError] = useState('');
  // Inisialisasi state success bertipe boolean untuk menampilkan banner sukses registrasi
  const [success, setSuccess] = useState(false);
  // Inisialisasi fungsi navigate menggunakan hook useNavigate
  const navigate = useNavigate();

  // Menyinkronkan tema portal autentikasi dari kunci tamu terisolasi
  useEffect(() => {
    syncCurrentUserTheme(null, '/registrasi');
  }, []);

  // Evaluasi kondisi boolean pemenuhan syarat kata sandi: panjang minimal 8 karakter
  const hasLength = password.length >= 8;
  // Evaluasi kondisi boolean pemenuhan syarat kata sandi: memiliki digit angka
  const hasNumber = /\d/.test(password);
  // Evaluasi kondisi boolean pemenuhan syarat kata sandi: memiliki karakter simbolik/khusus
  const hasSpecial = /[^A-Za-z0-9]/.test(password);

  // Deklarasi fungsi asinkron handleSubmit untuk memvalidasi formulir dan mengirim data pendaftaran ke server
  const handleSubmit = async (e) => {
    // Mencegah refresh halaman bawaan browser
    e.preventDefault();
    // Mereset pesan galat menjadi string kosong
    setError('');

    // Validasi kelengkapan seluruh kolom formulir
    if (!fullName.trim() || !nip.trim() || !username.trim() || !password || !confirmPassword) {
      setError('Harap lengkapi semua kolom pendaftaran.');
      return;
    }

    // Validasi format NIP agar tepat terdiri atas 8 digit angka numerik
    if (!/^\d{8}$/.test(nip.trim())) {
      setError('NIP harus terdiri dari tepat 8 digit angka.');
      return;
    }

    // Validasi kesesuaian antara kata sandi dan konfirmasi kata sandi
    if (password !== confirmPassword) {
      setError('Konfirmasi kata sandi tidak cocok.');
      return;
    }

    // Validasi panjang karakter kata sandi
    if (password.length < 8) {
      setError('Kata sandi minimal 8 karakter sesuai ketentuan sistem.');
      return;
    }

    // Validasi kehadiran karakter angka pada kata sandi
    if (!/\d/.test(password)) {
      setError('Kata sandi harus mengandung kombinasi angka.');
      return;
    }

    // Validasi kehadiran karakter simbol khusus pada kata sandi
    if (!/[^A-Za-z0-9]/.test(password)) {
      setError('Kata sandi harus mengandung kombinasi karakter khusus.');
      return;
    }

    // Validasi kotak centang persetujuan ketentuan layanan
    if (!agreeTerms) {
      setError('Anda harus menyetujui Ketentuan Layanan dan Kebijakan Privasi.');
      return;
    }

    // Mengaktifkan status pemrosesan loading
    setIsLoading(true);

    try {
      // Mengirimkan permintaan HTTP POST ke endpoint backend /api/auth/register dengan body JSON
      const res = await fetch(`${API_BASE}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: fullName.trim(),
          nip: nip.trim(),
          username: username.trim(),
          password,
          role,
        }),
      });

      // Mengurai data JSON dari respons server
      const data = await res.json();

      // Jika respons HTTP berstatus tidak berhasil (non-2xx)
      if (!res.ok) {
        // Tampilkan pesan galat dari backend
        setError(data.pesan || 'Registrasi gagal. Silakan coba lagi.');
        return;
      }

      // Mengubah status pendaftaran menjadi sukses
      setSuccess(true);
      // Mengarahkan pengguna kembali ke halaman portal login setelah jeda 2000 milidetik (2 detik)
      setTimeout(() => navigate('/'), 2000);
    } catch {
      // Menangkap kegagalan jaringan komunikasi server backend
      setError('Tidak dapat terhubung ke server. Pastikan backend berjalan di port 8081.');
    } finally {
      // Mematikan status loading
      setIsLoading(false);
    }
  };

  // Mengambil konfigurasi label dan styling peran terpilih dari ROLE_CONFIG
  const roleCfg = ROLE_CONFIG[role];

  // Mengembalikan elemen antarmuka JSX formulir registrasi
  return (
    // Wadah layar utama bertema adaptif responsif
    <div className="min-h-screen auth-page-wrapper flex flex-col justify-between transition-colors duration-200 relative overflow-hidden">
      {/* Lapisan kisi arsitektural tipis di latar belakang */}
      <div className="pointer-events-none absolute inset-0 auth-grid-overlay" aria-hidden="true" />

      {/* Pengalih mode gelap/terang khusus halaman tamu */}
      <AuthThemeToggle />

      {/* Area tengah pembungkus kartu registrasi */}
      <div className="relative z-10 flex-1 flex flex-col items-center justify-center px-4 py-10 sm:p-6">
        {/* Komponen identitas visual merek bersama SPCT */}
        <AuthBrand />

        {/* Kontainer kartu pendaftaran pengguna */}
        <main className="w-full max-w-[460px] auth-card border rounded-2xl p-6 sm:p-8 transition-colors duration-200">

          {/* Judul formulir registrasi */}
          <div className="flex flex-col gap-1.5 mb-6">
            <h1 className="text-[22px] font-semibold tracking-tight auth-title">Registrasi Pengguna Baru</h1>
            <p className="text-[13px] auth-subtitle leading-relaxed">
              Daftarkan kredensial operator atau pengawas untuk akses ke sistem terminal parkir terintegrasi.
            </p>
          </div>

          {/* Banner notifikasi kesalahan jika validasi atau koneksi gagal */}
          {error && (
            <div
              role="alert"
              aria-live="polite"
              className="flex items-start gap-2.5 border auth-error-banner rounded-lg px-3.5 py-3 text-[13px] leading-snug mb-5"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={2} aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {/* Formulir pendaftaran akun baru */}
          <form className="flex flex-col gap-4" onSubmit={handleSubmit}>

            {/* Kolom masukan Nama Lengkap */}
            <div className="flex flex-col gap-1.5">
              <label className="text-[13px] font-medium auth-label" htmlFor="fullName">
                Nama Lengkap
              </label>
              <div className="relative group">
                <User
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 group-focus-within:text-emerald-500 transition-colors"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
                <input
                  id="fullName"
                  name="name"
                  type="text"
                  autoComplete="name"
                  placeholder="Contoh: Antonius Pratama…"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  required
                  className="w-full h-11 auth-input border text-sm pl-10 pr-3.5 rounded-lg transition-colors"
                />
              </div>
            </div>

            {/* Kolom masukan NIP (Wajib 8 Digit Angka) */}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-[13px] font-medium auth-label" htmlFor="nip">
                  Nomor Induk Pegawai (NIP)
                </label>
                <span className="font-mono text-[11px] auth-subtitle">8 digit angka</span>
              </div>
              <div className="relative group">
                <IdCard
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 group-focus-within:text-emerald-500 transition-colors"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
                <input
                  id="nip"
                  name="nip"
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  spellCheck={false}
                  maxLength={8}
                  placeholder="Contoh: 10000001…"
                  value={nip}
                  onChange={(e) => setNip(e.target.value.replace(/\D/g, '').slice(0, 8))}
                  required
                  className="w-full h-11 auth-input border font-mono text-sm pl-10 pr-3.5 rounded-lg transition-colors"
                />
              </div>
            </div>

            {/* Kolom pemilihan Hak Akses (Role Selector) */}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-[13px] font-medium auth-label" htmlFor="roleSelector">
                  Hak Akses
                </label>
                <span className={`text-[11px] font-mono px-2 py-0.5 rounded-md border font-medium ${roleCfg.className}`}>
                  {roleCfg.label}
                </span>
              </div>
              <div className="relative group">
                <ShieldCheck
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 group-focus-within:text-emerald-500 transition-colors"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
                <select
                  id="roleSelector"
                  name="role"
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                  className="w-full h-11 appearance-none auth-input border text-sm pl-10 pr-10 rounded-lg cursor-pointer transition-colors"
                >
                  <option value="rs">Manajemen RS (Monitoring &amp; Audit)</option>
                  <option value="field">Petugas Lapangan (Operasional Barrier)</option>
                </select>
                <ChevronDown
                  className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
              </div>
            </div>

            {/* Kolom masukan Nama Pengguna (Username) */}
            <div className="flex flex-col gap-1.5">
              <label className="text-[13px] font-medium auth-label" htmlFor="username">
                Username
              </label>
              <div className="relative group">
                <AtSign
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
                  placeholder="Contoh: petugas01…"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  required
                  className="w-full h-11 auth-input border text-sm pl-10 pr-3.5 rounded-lg transition-colors"
                />
              </div>
            </div>

            {/* Grid kolom masukan kata sandi dan konfirmasi */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Kolom Kata Sandi */}
              <div className="flex flex-col gap-1.5">
                <label className="text-[13px] font-medium auth-label" htmlFor="password">
                  Kata Sandi
                </label>
                <div className="relative group">
                  <Lock
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 group-focus-within:text-emerald-500 transition-colors"
                    strokeWidth={1.8}
                    aria-hidden="true"
                  />
                  <input
                    id="password"
                    name="new-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    placeholder="Minimal 8 karakter…"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    className="w-full h-11 auth-input border text-sm pl-9 pr-9 rounded-lg transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                    className="auth-icon-btn absolute right-1.5 top-1/2 -translate-y-1/2 w-7 h-7 rounded-md flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 cursor-pointer"
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" strokeWidth={1.8} aria-hidden="true" />
                    ) : (
                      <Eye className="w-4 h-4" strokeWidth={1.8} aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              {/* Kolom Konfirmasi Kata Sandi */}
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-1">
                  <label className="text-[13px] font-medium auth-label" htmlFor="confirmPassword">
                    Konfirmasi
                  </label>
                  {/* Indikator kecocokan kata sandi */}
                  {confirmPassword && (
                    <span className={`font-mono text-[11px] ${password === confirmPassword ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {password === confirmPassword ? 'Cocok' : 'Belum cocok'}
                    </span>
                  )}
                </div>
                <div className="relative group">
                  <Lock
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 group-focus-within:text-emerald-500 transition-colors"
                    strokeWidth={1.8}
                    aria-hidden="true"
                  />
                  <input
                    id="confirmPassword"
                    name="confirm-password"
                    type={showConfirm ? 'text' : 'password'}
                    autoComplete="new-password"
                    placeholder="Ulangi sandi…"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    required
                    className="w-full h-11 auth-input border text-sm pl-9 pr-9 rounded-lg transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirm(!showConfirm)}
                    aria-label={showConfirm ? 'Sembunyikan konfirmasi kata sandi' : 'Tampilkan konfirmasi kata sandi'}
                    className="auth-icon-btn absolute right-1.5 top-1/2 -translate-y-1/2 w-7 h-7 rounded-md flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 cursor-pointer"
                  >
                    {showConfirm ? (
                      <EyeOff className="w-4 h-4" strokeWidth={1.8} aria-hidden="true" />
                    ) : (
                      <Eye className="w-4 h-4" strokeWidth={1.8} aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>
            </div>

            {/* Kotak daftar indikator ketentuan keamanan kata sandi */}
            <div className="p-3 rounded-lg border auth-subcard flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-mono uppercase tracking-wider auth-subtitle font-medium">
                  Ketentuan Kata Sandi
                </span>
                {/* Lencana terverifikasi jika semua kriteria sandi terpenuhi */}
                {hasLength && hasNumber && hasSpecial && (
                  <span className="text-[11px] font-mono text-emerald-400 auth-verified-badge inline-flex items-center gap-1 bg-emerald-500/10 border border-emerald-500/25 px-2 py-0.5 rounded-full">
                    <CheckCircle2 className="w-3 h-3" strokeWidth={2} aria-hidden="true" />
                    Terverifikasi
                  </span>
                )}
              </div>
              {/* Tiga kriteria syarat kata sandi */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 text-[11px] font-mono">
                <span className={`inline-flex items-center gap-1.5 transition-colors ${hasLength ? 'text-emerald-400' : 'auth-subtitle'}`}>
                  {hasLength ? (
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
                  ) : (
                    <Circle className="w-3.5 h-3.5 shrink-0 opacity-60" strokeWidth={1.8} aria-hidden="true" />
                  )}
                  Min. 8 karakter
                </span>
                <span className={`inline-flex items-center gap-1.5 transition-colors ${hasNumber ? 'text-emerald-400' : 'auth-subtitle'}`}>
                  {hasNumber ? (
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
                  ) : (
                    <Circle className="w-3.5 h-3.5 shrink-0 opacity-60" strokeWidth={1.8} aria-hidden="true" />
                  )}
                  Kombinasi angka
                </span>
                <span className={`inline-flex items-center gap-1.5 transition-colors ${hasSpecial ? 'text-emerald-400' : 'auth-subtitle'}`}>
                  {hasSpecial ? (
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
                  ) : (
                    <Circle className="w-3.5 h-3.5 shrink-0 opacity-60" strokeWidth={1.8} aria-hidden="true" />
                  )}
                  Karakter khusus
                </span>
              </div>
            </div>

            {/* Kotak centang persetujuan ketentuan layanan dan kebijakan privasi */}
            <label htmlFor="agreeTerms" className="flex items-start gap-2.5 cursor-pointer mt-0.5 select-none">
              <input
                id="agreeTerms"
                type="checkbox"
                checked={agreeTerms}
                onChange={(e) => setAgreeTerms(e.target.checked)}
                required
                className="mt-0.5 w-4 h-4 rounded cursor-pointer accent-emerald-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60"
              />
              <span className="text-xs auth-subtitle leading-snug transition-colors">
                Saya menyetujui <a href="#terms" onClick={(e) => e.preventDefault()} className="auth-link hover:underline font-medium">Ketentuan Layanan</a> dan <a href="#privacy" onClick={(e) => e.preventDefault()} className="auth-link hover:underline font-medium">Kebijakan Privasi</a> SPCT.
              </span>
            </label>

            {/* Kotak notifikasi sukses registrasi */}
            {success && (
              <div
                role="status"
                aria-live="polite"
                className="rounded-lg border auth-success-banner p-3 flex items-center gap-2.5 text-[13px]"
              >
                <CheckCircle2 className="w-4 h-4 shrink-0" strokeWidth={2} aria-hidden="true" />
                <span>Registrasi berhasil diajukan. Mengalihkan ke portal login…</span>
              </div>
            )}

            {/* Tombol aksi submit pendaftaran akun */}
            <button
              type="submit"
              disabled={isLoading || success}
              className="spct-btn-primary w-full mt-1 h-11 px-4 rounded-lg font-semibold text-sm flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#10161e] cursor-pointer"
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" strokeWidth={2} aria-hidden="true" />
                  <span>Mendaftarkan akun…</span>
                </>
              ) : (
                <>
                  <span>Daftar Akun</span>
                  <ArrowRight className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
                </>
              )}
            </button>
          </form>

          {/* Tautan kembali ke halaman login */}
          <div className="flex items-center justify-between pt-4 mt-5 border-t auth-card-header text-[13px]">
            <span className="auth-subtitle">Sudah memiliki akun aktif?</span>
            <button
              type="button"
              onClick={() => navigate('/')}
              className="auth-link font-medium inline-flex items-center gap-1 rounded px-1 -mr-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 cursor-pointer"
            >
              <LogIn className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
              <span>Masuk di sini</span>
            </button>
          </div>
        </main>
      </div>
      {/* Catatan kaki bersama halaman autentikasi */}
      <AuthFooter />
    </div>
  );
}
