// Import hook useState dan useEffect dari pustaka react untuk penanganan state dan sinkronisasi tema
import { useState, useEffect } from 'react';
// Import hook useNavigate dari react-router-dom untuk navigasi perpindahan halaman
import { useNavigate } from 'react-router-dom';
// Import ikon Lucide profesional untuk form atur ulang kata sandi
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Circle,
  Eye,
  EyeOff,
  IdCard,
  Loader2,
  Lock,
} from 'lucide-react';
// Import komponen AuthBrand untuk identitas visual logo SPCT
import AuthBrand from '../components/AuthBrand';
// Import komponen AuthFooter untuk catatan kaki antarmuka autentikasi
import AuthFooter from '../components/AuthFooter';
// Import komponen AuthThemeToggle untuk beralih antara mode gelap dan terang di portal tamu
import AuthThemeToggle from '../components/AuthThemeToggle';
// Import utilitas sinkronisasi tema tamu terisolasi
import { syncCurrentUserTheme } from '../utils/userPreferences';

// Deklarasi konstanta alamat dasar backend Spring Boot
const API_BASE =
  typeof window !== 'undefined' && window.location.protocol === 'https:'
    ? ''
    : 'http://localhost:8081';

// Komponen pembantu PillReq untuk menampilkan status pemenuhan syarat kata sandi
function PillReq({ met, children }) {
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] font-mono transition-colors ${met ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-400 auth-verified-badge' : 'auth-subcard auth-subtitle'}`}>
      {met ? (
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
      ) : (
        <Circle className="w-3.5 h-3.5 shrink-0 opacity-60" strokeWidth={1.8} aria-hidden="true" />
      )}
      {children}
    </span>
  );
}

// Deklarasi fungsi komponen publik ResetPasswordPage untuk penataan ulang kata sandi pengguna
export default function ResetPasswordPage() {
  // Inisialisasi state nip bertipe string untuk menampung nomor induk pegawai 8 digit
  const [nip, setNip] = useState('');
  // Inisialisasi state showNew bertipe boolean untuk visibilitas kata sandi baru
  const [showNew, setShowNew] = useState(false);
  // Inisialisasi state showConfirm bertipe boolean untuk visibilitas konfirmasi sandi
  const [showConfirm, setShowConfirm] = useState(false);
  // Inisialisasi state newPassword bertipe string untuk menyimpan kata sandi baru
  const [newPassword, setNewPassword] = useState('');
  // Inisialisasi state confirmPassword bertipe string untuk menyimpan konfirmasi kata sandi baru
  const [confirmPassword, setConfirmPassword] = useState('');
  // Inisialisasi state loading bertipe boolean untuk memantau status pemrosesan permintaan
  const [loading, setLoading] = useState(false);
  // Inisialisasi state error bertipe string untuk menampilkan pesan kegagalan validasi
  const [error, setError] = useState('');
  // Inisialisasi state success bertipe boolean untuk menampilkan banner sukses
  const [success, setSuccess] = useState(false);
  // Inisialisasi fungsi navigate menggunakan hook useNavigate
  const navigate = useNavigate();

  // Menyinkronkan tema portal autentikasi dari kunci tamu terisolasi
  useEffect(() => {
    syncCurrentUserTheme(null, '/reset-password');
  }, []);

  // Evaluasi boolean apakah panjang kata sandi baru minimal 8 karakter
  const hasLength = newPassword.length >= 8;
  // Evaluasi boolean apakah kata sandi baru mengandung kombinasi huruf dan angka
  const hasAlphaNum = /[A-Za-z]/.test(newPassword) && /\d/.test(newPassword);
  // Evaluasi boolean apakah kata sandi baru mengandung karakter simbol atau karakter khusus
  const hasSpecial = /[^A-Za-z0-9]/.test(newPassword);

  // Deklarasi fungsi matchStatus untuk membandingkan kecocokan antara kata sandi dan konfirmasi
  const matchStatus = () => {
    // Jika kolom konfirmasi masih kosong, tidak menampilkan teks tambahan
    if (!confirmPassword) return { text: '', cls: '' };
    // Jika kata sandi cocok, kembalikan indikator hijau
    if (newPassword === confirmPassword) return { text: 'Cocok', cls: 'text-emerald-400' };
    // Jika belum cocok, kembalikan indikator merah mawar
    return { text: 'Belum cocok', cls: 'text-rose-400' };
  };
  // Menyimpan hasil evaluasi status kecocokan sandi
  const match = matchStatus();

  // Deklarasi fungsi asinkron handleSubmit untuk memproses reset kata sandi ke backend
  const handleSubmit = async (e) => {
    // Mencegah reload halaman secara default
    e.preventDefault();
    // Mereset pesan galat menjadi kosong
    setError('');

    // Validasi kehadiran data NIP
    if (!nip.trim()) {
      setError('Nomor Induk Pegawai (NIP) wajib diisi.');
      return;
    }

    // Validasi format NIP agar tepat 8 digit angka numerik
    if (!/^\d{8}$/.test(nip.trim())) {
      setError('NIP harus terdiri dari 8 digit angka.');
      return;
    }

    // Validasi kelengkapan kedua kolom kata sandi
    if (!newPassword || !confirmPassword) {
      setError('Harap lengkapi kata sandi baru dan konfirmasinya.');
      return;
    }

    // Validasi kesesuaian antara kata sandi baru dan konfirmasi
    if (newPassword !== confirmPassword) {
      setError('Konfirmasi kata sandi tidak cocok.');
      return;
    }

    // Validasi kriteria panjang minimal kata sandi
    if (!hasLength) {
      setError('Kata sandi minimal 8 karakter.');
      return;
    }

    // Validasi kehadiran angka dalam kata sandi
    if (!/\d/.test(newPassword)) {
      setError('Kata sandi harus mengandung kombinasi angka.');
      return;
    }

    // Validasi kehadiran karakter khusus dalam kata sandi
    if (!hasSpecial) {
      setError('Kata sandi harus mengandung kombinasi karakter khusus.');
      return;
    }

    // Mengaktifkan status proses pembaruan kata sandi
    setLoading(true);
    try {
      // Mengirimkan permintaan HTTP POST ke endpoint backend /api/auth/reset-password
      const res = await fetch(`${API_BASE}/api/auth/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nip: nip.trim(),
          newPassword,
        }),
      });
      // Mengurai data respons JSON
      const data = await res.json();
      // Jika respons gagal, tampilkan pesan galat dari backend
      if (!res.ok) {
        setError(data.pesan || 'Gagal memperbarui kata sandi.');
        return;
      }
      // Mengubah status menjadi sukses
      setSuccess(true);
      // Mengarahkan kembali ke halaman login setelah 2 detik
      setTimeout(() => navigate('/'), 2000);
    } catch {
      // Menangkap galat koneksi jaringan backend
      setError('Tidak dapat terhubung ke server backend (port 8081).');
    } finally {
      // Mematikan status loading
      setLoading(false);
    }
  };

  // Mengembalikan elemen antarmuka JSX halaman pengaturan ulang kata sandi
  return (
    // Wadah utama layar penuh dengan penataan vertikal adaptif
    <div className="min-h-screen auth-page-wrapper flex flex-col justify-between transition-colors duration-200 relative overflow-hidden">
      {/* Lapisan kisi arsitektural tipis di latar belakang */}
      <div className="pointer-events-none absolute inset-0 auth-grid-overlay" aria-hidden="true" />

      {/* Pengalih mode gelap/terang khusus halaman tamu */}
      <AuthThemeToggle />

      {/* Bagian tengah kartu reset kata sandi */}
      <div className="relative z-10 flex-1 flex flex-col items-center justify-center px-4 py-10 sm:p-6">
        {/* Identitas merek logo SPCT */}
        <AuthBrand />

        {/* Kontainer kartu formulir reset password */}
        <main className="w-full max-w-[420px] auth-card border rounded-2xl p-6 sm:p-8 transition-colors duration-200">

          {/* Judul dan penjelasan instruksi reset kata sandi */}
          <div className="flex flex-col gap-1.5 mb-6">
            <h1 className="text-[22px] font-semibold tracking-tight auth-title">Atur Ulang Kata Sandi</h1>
            <p className="text-[13px] auth-subtitle leading-relaxed">
              Masukkan 8 digit NIP Anda dan buat kata sandi baru untuk mengamankan akun SPCT Anda.
            </p>
          </div>

          {/* Tampilan pesan kesalahan jika validasi gagal */}
          {error && (
            <div
              role="alert"
              aria-live="polite"
              className="mb-5 rounded-lg px-3.5 py-3 flex items-start gap-2.5 border auth-error-banner text-[13px] leading-snug"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={2} aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {/* Formulir masukan NIP dan kata sandi baru */}
          <form className="flex flex-col gap-4" onSubmit={handleSubmit}>

            {/* Kolom masukan NIP 8 digit */}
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
                  required
                  value={nip}
                  onChange={(e) => setNip(e.target.value.replace(/\D/g, '').slice(0, 8))}
                  className="w-full h-11 pl-10 pr-3.5 auth-input border font-mono text-sm rounded-lg transition-colors"
                />
              </div>
            </div>

            {/* Kolom masukan Kata Sandi Baru */}
            <div className="flex flex-col gap-1.5">
              <label className="text-[13px] font-medium auth-label" htmlFor="new-password">
                Kata Sandi Baru
              </label>
              <div className="relative group">
                <Lock
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 group-focus-within:text-emerald-500 transition-colors"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
                <input
                  id="new-password"
                  name="new-password"
                  type={showNew ? 'text' : 'password'}
                  autoComplete="new-password"
                  placeholder="Minimal 8 karakter…"
                  minLength={8}
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full h-11 pl-10 pr-10 auth-input border text-sm rounded-lg transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setShowNew(!showNew)}
                  aria-label={showNew ? 'Sembunyikan kata sandi baru' : 'Tampilkan kata sandi baru'}
                  className="auth-icon-btn absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-md flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 cursor-pointer"
                >
                  {showNew ? (
                    <EyeOff className="w-4 h-4" strokeWidth={1.8} aria-hidden="true" />
                  ) : (
                    <Eye className="w-4 h-4" strokeWidth={1.8} aria-hidden="true" />
                  )}
                </button>
              </div>

              {/* Lencana verifikasi kekuatan kata sandi */}
              <div className="flex flex-wrap gap-2 pt-1">
                <PillReq met={hasLength}>8+ Karakter</PillReq>
                <PillReq met={hasAlphaNum}>Huruf &amp; Angka</PillReq>
                <PillReq met={hasSpecial}>Karakter Spesial</PillReq>
              </div>
            </div>

            {/* Kolom masukan Konfirmasi Kata Sandi */}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-[13px] font-medium auth-label" htmlFor="confirm-password">
                  Konfirmasi Kata Sandi
                </label>
                {match.text && <span className={`font-mono text-[11px] ${match.cls}`}>{match.text}</span>}
              </div>
              <div className="relative group">
                <Lock
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 group-focus-within:text-emerald-500 transition-colors"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
                <input
                  id="confirm-password"
                  name="confirm-password"
                  type={showConfirm ? 'text' : 'password'}
                  autoComplete="new-password"
                  placeholder="Ulangi kata sandi baru…"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full h-11 pl-10 pr-10 auth-input border text-sm rounded-lg transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirm(!showConfirm)}
                  aria-label={showConfirm ? 'Sembunyikan konfirmasi kata sandi' : 'Tampilkan konfirmasi kata sandi'}
                  className="auth-icon-btn absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-md flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 cursor-pointer"
                >
                  {showConfirm ? (
                    <EyeOff className="w-4 h-4" strokeWidth={1.8} aria-hidden="true" />
                  ) : (
                    <Eye className="w-4 h-4" strokeWidth={1.8} aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            {/* Kotak notifikasi sukses pembaruan kata sandi */}
            {success && (
              <div
                role="status"
                aria-live="polite"
                className="rounded-lg p-3 px-3.5 flex items-center gap-2.5 border auth-success-banner text-[13px]"
              >
                <CheckCircle2 className="w-4 h-4 shrink-0" strokeWidth={2} aria-hidden="true" />
                <span>Kata sandi berhasil diperbarui. Mengalihkan ke login…</span>
              </div>
            )}

            {/* Tombol aksi submit dan tombol kembali */}
            <div className="flex flex-col gap-2.5 pt-2">
              <button
                type="submit"
                disabled={loading}
                className="spct-btn-primary w-full h-11 rounded-lg text-sm font-semibold flex items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#10161e] cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {loading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" strokeWidth={2} aria-hidden="true" />
                    <span>Memproses…</span>
                  </>
                ) : (
                  <>
                    <span>Simpan Kata Sandi Baru</span>
                    <ArrowRight className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => navigate('/')}
                className="flex items-center justify-center gap-1.5 auth-link font-medium text-[13px] py-2 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
                <span>Kembali ke Halaman Masuk</span>
              </button>
            </div>
          </form>
        </main>
      </div>
      {/* Catatan kaki autentikasi */}
      <AuthFooter />
    </div>
  );
}
