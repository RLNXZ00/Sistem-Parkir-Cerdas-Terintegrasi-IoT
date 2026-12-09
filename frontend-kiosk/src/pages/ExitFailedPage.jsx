// Import hook useLocation dan useNavigate dari react-router-dom untuk membaca parameter dan navigasi
import { useLocation, useNavigate } from 'react-router-dom';
// Import hook useEffect dan useState dari React untuk mengatur timer kembali dan status panggilan petugas
import { useEffect, useState } from 'react';
// Import logo resmi Smart Parking
import logoSmartParking from '../assets/Logo.png';

// Deklarasi fungsi komponen publik ExitFailedPage untuk menampilkan layar transaksi keluar gagal akibat saldo tidak mencukupi
export default function ExitFailedPage() {
  // Mengakses state rute berisi payload respons backend, saldo e-wallet, durasi, dan plat terdeteksi
  const location = useLocation();
  // Inisialisasi fungsi navigasi rute react-router-dom
  const navigate = useNavigate();
  // Mengambil payload hasil transaksi gagal dari backend atau objek kosong sebagai fallback
  const data = location.state?.data || {};
  // Menentukan rute kembali sesuai kategori gerbang keluar (MOBIL atau MOTOR)
  const jalurKembali = location.state?.jenisKendaraan === 'MOTOR' ? '/exit/motor' : '/exit';
  // State penanda apakah pengguna telah menekan tombol Panggil Petugas untuk bantuan gerbang
  const [petugasDipanggil, setPetugasDipanggil] = useState(false);

  // Mengekstrak total tagihan resmi dari backend secara aman
  const totalBiaya = data.totalBiaya !== undefined
    ? Number(data.totalBiaya)
    : (data.nominalTagihan !== undefined ? Number(data.nominalTagihan) : null);
  // Mengekstrak nominal saldo e-wallet yang digunakan pengguna saat transaksi gagal
  const saldoAnda = location.state?.saldo !== undefined ? Number(location.state.saldo) : null;
  // Menghitung selisih kekurangan saldo apabila kedua angka saldo dan total tagihan tersedia
  const kekuranganSaldo =
    totalBiaya !== null && saldoAnda !== null && Number.isFinite(totalBiaya) && Number.isFinite(saldoAnda)
      ? Math.max(0, totalBiaya - saldoAnda)
      : null;

  // Kembali ke tampilan pasca-scan (Simulasi Exit) agar pengguna tidak perlu memindai plat ulang
  const handleCobaLagi = () => {
    const retryPlate =
      location.state?.detectedPlate ||
      (data?.platNomor ? { platNomor: data.platNomor, idSlot: data.idSlotDibebaskan || null } : null);

    navigate(jalurKembali, {
      state: retryPlate
        ? {
            retryDetectedPlate: retryPlate,
            retrySaldo: location.state?.saldo,
            retryDurasi: location.state?.durasiSimulasi,
          }
        : undefined,
    });
  };

  // Timer otomatis kembali ke layar gerbang keluar setelah 15 detik
  useEffect(() => {
    const timer = setTimeout(() => {
      navigate(jalurKembali);
    }, 15000);

    return () => clearTimeout(timer);
  }, [navigate, jalurKembali]);

  return (
    <div className="min-h-screen w-screen overflow-y-auto flex flex-col items-center justify-center relative text-slate-100 select-none px-6 py-6">
      {/* Cahaya latar ambient rose-merah halus */}
      <div className="pointer-events-none fixed inset-0 z-0">
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[560px] h-[560px] rounded-full bg-rose-500/15 blur-[130px]" />
      </div>

      {/* Kartu peringatan transaksi gagal akibat saldo tidak mencukupi */}
      <main className="kiosk-surface relative z-10 w-full max-w-lg rounded-3xl p-7 sm:p-8 flex flex-col items-center text-center overflow-hidden">
        {/* Garis aksen bercahaya merah di sisi atas kartu */}
        <div className="absolute top-0 inset-x-12 h-[2px] bg-gradient-to-r from-transparent via-rose-400/80 to-transparent" />

        {/* Identitas brand & lencana status palang tetap tertutup */}
        <div className="flex items-center gap-2.5 mb-5">
          <img src={logoSmartParking} alt="Smart Parking" className="w-7 h-7 object-contain" />
          <span className="px-3 py-1 rounded-full bg-rose-500/15 border border-rose-400/35 text-rose-200 text-[11px] font-semibold tracking-widest uppercase">
            Transaksi Gagal • Palang Tertutup
          </span>
        </div>

        {/* Ikon peringatan kegagalan pembayaran */}
        <div className="w-18 h-18 p-4 rounded-full bg-rose-500/15 border border-rose-400/45 shadow-[0_0_40px_rgba(244,63,94,0.3)] flex items-center justify-center mb-3.5">
          <span className="material-symbols-outlined text-[42px] text-rose-400">cancel</span>
        </div>

        {/* Judul tegas transaksi gagal & subjudul saldo kurang */}
        <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-rose-400">
          TRANSAKSI GAGAL
        </h1>
        <span className="mt-1.5 inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-rose-500/20 border border-rose-400/40 text-rose-200 text-xs font-bold tracking-wider uppercase">
          <span className="material-symbols-outlined text-[15px]">account_balance_wallet</span>
          SALDO TIDAK MENCUKUPI
        </span>
        <p className="text-xs sm:text-sm text-slate-300 mt-2.5 mb-5 max-w-sm leading-relaxed">
          {data.pesan || 'Saldo e-wallet Anda lebih kecil daripada total biaya parkir. Mohon isi ulang saldo atau gunakan metode pembayaran lainnya.'}
        </p>

        {/* Rincian plat nomor, saldo Anda, total biaya, kekurangan saldo, dan durasi */}
        <div className="w-full bg-slate-950/65 border border-white/10 rounded-2xl p-5 flex flex-col items-center gap-3.5">
          <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-widest">
            Plat Nomor Terdeteksi
          </span>
          <div className="bg-white/[0.04] border border-rose-400/35 rounded-xl px-8 py-2.5 w-full">
            <span className="font-mono text-2xl sm:text-3xl font-bold tracking-[0.18em] text-white">
              {data.platNomor || 'AB 1234 CD'}
            </span>
          </div>

          {/* Grid perbandingan nominal saldo, total tagihan, kekurangan saldo, dan durasi parkir */}
          <div className="w-full grid grid-cols-2 gap-2.5 pt-1">
            {/* Kotak total biaya parkir */}
            <div className="bg-rose-500/10 border border-rose-400/30 rounded-xl py-2.5 px-3 flex flex-col">
              <span className="text-[10px] uppercase tracking-wider text-rose-200/80">Total Biaya</span>
              <span className="font-mono text-sm font-extrabold text-rose-300 mt-0.5">
                {totalBiaya !== null ? `Rp ${totalBiaya.toLocaleString('id-ID')}` : '-'}
              </span>
            </div>

            {/* Kotak saldo e-wallet yang digunakan */}
            <div className="bg-white/[0.03] border border-white/[0.08] rounded-xl py-2.5 px-3 flex flex-col">
              <span className="text-[10px] uppercase tracking-wider text-slate-400">Saldo Anda</span>
              <span className="font-mono text-sm font-bold text-amber-300 mt-0.5">
                {saldoAnda !== null && Number.isFinite(saldoAnda)
                  ? `Rp ${saldoAnda.toLocaleString('id-ID')}`
                  : '-'}
              </span>
            </div>

            {/* Kotak selisih kekurangan saldo */}
            <div className="bg-rose-500/15 border border-rose-400/40 rounded-xl py-2.5 px-3 flex flex-col">
              <span className="text-[10px] uppercase tracking-wider text-rose-200/90">Kekurangan Saldo</span>
              <span className="font-mono text-sm font-extrabold text-rose-200 mt-0.5">
                {kekuranganSaldo !== null ? `- Rp ${kekuranganSaldo.toLocaleString('id-ID')}` : '-'}
              </span>
            </div>

            {/* Kotak durasi parkir */}
            <div className="bg-white/[0.03] border border-white/[0.08] rounded-xl py-2.5 px-3 flex flex-col">
              <span className="text-[10px] uppercase tracking-wider text-slate-400">Durasi Parkir</span>
              <span className="font-mono text-sm font-bold text-slate-200 mt-0.5">
                {data.durasiJam !== undefined ? `${data.durasiJam} Jam` : '-'}
              </span>
            </div>
          </div>
        </div>

        {/* Konfirmasi interaktif apabila pengguna menekan tombol Panggil Petugas */}
        {petugasDipanggil && (
          <div className="w-full mt-3.5 rounded-xl bg-amber-500/15 border border-amber-400/40 px-4 py-2.5 text-xs text-amber-200 flex items-center justify-center gap-2">
            <span className="material-symbols-outlined text-[16px] text-amber-300 animate-pulse">notifications_active</span>
            <span>Notifikasi bantuan telah dikirim — petugas segera menuju gerbang keluar.</span>
          </div>
        )}

        {/* Tombol aksi pemulihan transaksi */}
        <div className="flex w-full gap-3 mt-5">
          <button
            type="button"
            onClick={handleCobaLagi}
            className="flex-1 kiosk-pill hover:bg-white/[0.1] text-slate-100 text-xs font-bold py-3.5 px-4 rounded-2xl transition-all flex items-center justify-center gap-2 cursor-pointer uppercase tracking-wider"
          >
            <span className="material-symbols-outlined text-[18px]">refresh</span>
            <span>Isi Ulang / Coba Lagi</span>
          </button>
          <button
            type="button"
            onClick={() => setPetugasDipanggil(true)}
            disabled={petugasDipanggil}
            className="flex-1 kiosk-btn-exit text-xs font-bold py-3.5 px-4 rounded-2xl flex items-center justify-center gap-2 cursor-pointer uppercase tracking-wider disabled:opacity-70"
          >
            <span className="material-symbols-outlined text-[18px]">support_agent</span>
            <span>{petugasDipanggil ? 'Petugas Dipanggil' : 'Panggil Petugas'}</span>
          </button>
        </div>

        {/* Progres auto-return 15 detik */}
        <div className="w-full mt-4 flex flex-col gap-1.5">
          <div className="w-full h-1 rounded-full bg-white/[0.07] overflow-hidden">
            <div className="h-full rounded-full bg-rose-500 animate-progress-15s" />
          </div>
          <span className="text-[11px] text-slate-500">Otomatis kembali dalam 15 detik</span>
        </div>
      </main>
    </div>
  );
}
