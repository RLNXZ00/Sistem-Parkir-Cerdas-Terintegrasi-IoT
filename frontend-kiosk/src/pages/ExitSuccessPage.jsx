// Import hook useLocation dan useNavigate dari react-router-dom untuk membaca parameter dan navigasi
import { useLocation, useNavigate } from 'react-router-dom';
// Import hook useCallback, useEffect, dan useState dari React untuk mengelola state waktu, hitung mundur, dan timer
import { useCallback, useEffect, useState } from 'react';
// Import logo resmi Smart Parking
import logoSmartParking from '../assets/Logo.png';
// Import ikon vektor SVG standar Figma
import { ArrowLeftIcon, BanknoteIcon, CheckCircleIcon, ClockIcon } from '../components/KioskIcons';
// Import utilitas pencatat ID event keluar agar layar gerbang tidak memantul kembali ke halaman sukses
import { markExitEventHandled } from '../utils/exitEventGuard';

// Durasi tunggu otomatis (detik) sebelum layar konfirmasi keluar kembali ke gerbang
const AUTO_RETURN_SECONDS = 10;

// Deklarasi fungsi komponen publik ExitSuccessPage untuk menampilkan konfirmasi sukses pembayaran keluar
export default function ExitSuccessPage() {
  // Membaca parameter state rute yang dikirim dari ExitScanPage atau ExitPaymentPage
  const location = useLocation();
  // Inisialisasi fungsi navigasi rute react-router-dom
  const navigate = useNavigate();
  // Mengekstrak payload hasil transaksi keluar dari state navigasi
  const data = location.state?.data || {};
  // Menentukan rute kembali sesuai kategori gerbang keluar (MOBIL atau MOTOR)
  const jalurKembali = location.state?.jenisKendaraan === 'MOTOR' ? '/exit/motor' : '/exit';
  // Mengekstrak ID event Grace Period maupun sessionId secara primitif agar dependensi efek tetap stabil
  const handledGraceEventId = location.state?.graceEventId || data?.graceEventId || null;
  const handledSessionId = location.state?.sessionId || data?.sessionId || null;

  // State jam digital aktual yang ditampilkan pada kartu waktu keluar
  const [currentTime, setCurrentTime] = useState(() =>
    new Date().toLocaleTimeString('id-ID', { hour12: false })
  );
  // State hitung mundur real-time (10 -> 0 detik) selaras dengan bilah progres bawah
  const [secondsLeft, setSecondsLeft] = useState(AUTO_RETURN_SECONDS);

  // Fungsi callback kembaliKeGerbang untuk memastikan ID event ditandai selesai lalu mengganti rute ke gerbang keluar
  const kembaliKeGerbang = useCallback(() => {
    // Catat seluruh ID sesi/grace ke guard persisten sebelum meninggalkan halaman sukses
    markExitEventHandled(handledGraceEventId, handledSessionId);
    // Navigasi dengan replace: true agar riwayat browser tidak menumpuk layar sukses lama
    navigate(jalurKembali, { replace: true });
  }, [handledGraceEventId, handledSessionId, jalurKembali, navigate]);

  // Hook useEffect untuk menandai event keluar telah tampil serta menjalankan timer auto-return 10 detik
  useEffect(() => {
    // Tandai segera saat halaman sukses terpasang agar reload atau tombol kembali tidak memicu loop ulang
    markExitEventHandled(handledGraceEventId, handledSessionId);

    // Jadwalkan perpindahan otomatis kembali ke layar gerbang keluar tepat setelah 10 detik
    const timer = setTimeout(() => {
      kembaliKeGerbang();
    }, AUTO_RETURN_SECONDS * 1000);

    // Perbarui jam keluar dan sisa detik hitung mundur setiap 1 detik tanpa mereset timer utama
    const interval = setInterval(() => {
      const now = new Date();
      setCurrentTime(now.toLocaleTimeString('id-ID', { hour12: false }));
      setSecondsLeft((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);

    // Bersihkan timer dan interval ketika komponen unmount
    return () => {
      clearTimeout(timer);
      clearInterval(interval);
    };
  }, [handledGraceEventId, handledSessionId, kembaliKeGerbang]);

  return (
    <div className="min-h-screen w-screen flex flex-col items-center justify-center relative overflow-hidden text-slate-100 select-none px-6 py-8">
      {/* Kartu konfirmasi pembayaran lunas modern bergaya matte hairline */}
      <main className="kiosk-surface relative z-10 w-full max-w-lg rounded-2xl p-7 sm:p-8 flex flex-col items-center text-center overflow-hidden">
        {/* Identitas brand & status gerbang tanpa kotak pil mono berlebihan */}
        <div className="flex items-center gap-2.5 mb-5">
          <img src={logoSmartParking} alt="Logo SPCT AIoT" width="28" height="28" className="w-7 h-7 object-contain" />
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
            <span>Gerbang keluar terbuka</span>
          </span>
        </div>

        {/* Ikon sukses & judul status */}
        <div className="w-16 h-16 rounded-2xl bg-emerald-500/12 border border-emerald-500/30 flex items-center justify-center mb-4">
          <CheckCircleIcon className="w-8 h-8 text-emerald-400" />
        </div>

        {/* Judul tegas transaksi berhasil beserta keterangan pembukaan palang */}
        <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-emerald-400 uppercase">
          TRANSAKSI BERHASIL
        </h1>
        <p className="text-sm font-medium text-slate-300 mt-2 mb-6 max-w-sm leading-relaxed">
          {data.totalBiaya === 0
            ? 'Bebas biaya (Grace Period ≤ 10 menit) — Palang gerbang terbuka, terima kasih dan hati-hati di jalan.'
            : 'Pembayaran lunas dan palang gerbang telah terbuka. Terima kasih, hati-hati di jalan.'}
        </p>

        {/* Rincian plat nomor & biaya */}
        <div className="w-full flex flex-col gap-3">
          <div className="bg-[#0b1016] border border-white/[0.08] rounded-xl p-5 flex flex-col items-center">
            <span className="text-xs font-medium text-slate-400 mb-2.5">
              Plat Nomor Terdeteksi
            </span>
            <div className="bg-white/[0.03] border border-emerald-500/30 rounded-lg px-6 py-2.5 w-full">
              <span className="font-mono text-3xl sm:text-4xl font-bold text-white tracking-[0.16em]">
                {data.platNomor || 'AB 1234 CD'}
              </span>
            </div>

            {data.totalBiaya !== undefined && (
              <div className="mt-3.5 inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-emerald-500/12 border border-emerald-500/25 text-emerald-300 text-xs font-semibold">
                <BanknoteIcon className="w-4 h-4 shrink-0" />
                <span className="font-mono tabular-nums">
                  {data.totalBiaya === 0
                    ? 'Bebas Biaya (Grace Period ≤ 10 Menit)'
                    : `Total Biaya: Rp ${Number(data.totalBiaya).toLocaleString('id-ID')}`}
                </span>
              </div>
            )}
          </div>

          {/* Waktu transaksi */}
          <div className="bg-[#0b1016] border border-white/[0.08] rounded-xl px-5 py-3.5 flex justify-between items-center">
            <span className="text-xs font-medium text-slate-400 uppercase tracking-wider flex items-center gap-2">
              <ClockIcon className="w-4 h-4 text-sky-400" />
              Waktu Keluar
            </span>
            <span className="font-mono text-base font-bold text-white tabular-nums tracking-wider">
              {currentTime}
            </span>
          </div>
        </div>

        {/* Tombol kembali & progres auto-return */}
        <button
          type="button"
          onClick={kembaliKeGerbang}
          className="kiosk-btn-entry mt-5 h-11 px-5 rounded-xl w-full flex items-center justify-center gap-2 text-sm font-semibold cursor-pointer"
        >
          <ArrowLeftIcon className="w-4 h-4" />
          <span>Kembali ke Layar Gerbang</span>
        </button>

        <div className="w-full mt-4 flex flex-col gap-1.5">
          <div className="w-full h-1 rounded-full bg-white/[0.07] overflow-hidden">
            <div className="h-full rounded-full bg-emerald-500 animate-progress-10s" />
          </div>
          <span className="text-[11px] font-mono text-slate-400 tabular-nums">
            Otomatis kembali dalam {secondsLeft} detik
          </span>
        </div>
      </main>
    </div>
  );
}
