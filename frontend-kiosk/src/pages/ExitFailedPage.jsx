// Import hook useLocation dan useNavigate dari react-router-dom untuk membaca parameter dan navigasi
import { useLocation, useNavigate } from 'react-router-dom';
// Import hook useEffect dan useState dari React untuk mengatur timer kembali dan status panggilan petugas
import { useEffect, useState } from 'react';
// Import logo resmi Smart Parking
import logoSmartParking from '../assets/Logo.png';
// Import ikon vektor SVG standar Figma
import {
  AlertCircleIcon,
  BellRingIcon,
  HeadsetIcon,
  RefreshIcon,
  WalletIcon,
} from '../components/KioskIcons';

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

  // Kembali ke layar pembayaran /exit/payment atau tampilan pasca-scan agar pengguna tidak perlu memindai plat ulang
  const handleCobaLagi = () => {
    if (location.state?.fromExitPayment) {
      navigate('/exit/payment', {
        replace: true,
        state: {
          session: location.state?.session || null,
          jenisKendaraan: location.state?.jenisKendaraan || 'MOBIL',
          durasiSimulasi: location.state?.durasiSimulasi,
          saldo: location.state?.saldo,
          handledFailEventId: location.state?.handledFailEventId || data?.eventId || null,
        },
      });
      return;
    }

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
      <div className="pointer-events-none fixed inset-0 z-0 bg-[radial-gradient(ellipse_75%_45%_at_50%_-10%,rgba(244,63,94,0.06),transparent_70%)]" />

      {/* Kartu peringatan transaksi gagal akibat saldo tidak mencukupi */}
      <main className="kiosk-surface relative z-10 w-full max-w-lg rounded-2xl p-7 sm:p-8 flex flex-col items-center text-center overflow-hidden">
        {/* Identitas brand & lencana status palang tetap tertutup */}
        <div className="flex items-center gap-2.5 mb-5">
          <img src={logoSmartParking} alt="Smart Parking" className="w-7 h-7 object-contain" />
          <span className="px-3 py-1 rounded-lg bg-rose-500/12 border border-rose-500/30 text-rose-300 text-[11px] font-mono font-semibold tracking-wider uppercase">
            Transaksi Gagal · Palang Tertutup
          </span>
        </div>

        {/* Ikon peringatan kegagalan pembayaran */}
        <div className="w-16 h-16 rounded-2xl bg-rose-500/12 border border-rose-500/30 flex items-center justify-center mb-3.5">
          <AlertCircleIcon className="w-8 h-8 text-rose-400" />
        </div>

        {/* Judul tegas transaksi gagal beserta keterangan saldo tidak mencukupi */}
        <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-rose-400 uppercase">
          TRANSAKSI GAGAL
        </h1>
        <span className="mt-2 inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg bg-rose-500/15 border border-rose-500/35 text-rose-200 text-xs sm:text-sm font-mono font-bold tracking-wider uppercase">
          <WalletIcon className="w-4 h-4 shrink-0" />
          SALDO TIDAK MENCUKUPI
        </span>
        <p className="text-xs sm:text-[13px] text-slate-300 mt-2.5 mb-5 max-w-sm leading-relaxed">
          {data.pesan || 'Saldo tidak mencukupi untuk menyelesaikan pembayaran parkir. Silakan isi ulang saldo atau panggil petugas.'}
        </p>

        {/* Rincian plat nomor, saldo Anda, total biaya, kekurangan saldo, dan durasi */}
        <div className="w-full bg-[#0b1016] border border-white/[0.08] rounded-xl p-4 sm:p-5 flex flex-col items-center gap-3.5">
          <span className="text-[11px] font-mono font-medium text-slate-400 uppercase tracking-widest">
            Plat Nomor Terdeteksi
          </span>
          <div className="bg-white/[0.03] border border-rose-500/30 rounded-lg px-6 py-2.5 w-full">
            <span className="font-mono text-2xl sm:text-3xl font-bold tracking-[0.16em] text-white">
              {data.platNomor || 'AB 1234 CD'}
            </span>
          </div>

          {/* Grid perbandingan nominal saldo, total tagihan, kekurangan saldo, dan durasi parkir */}
          <div className="w-full grid grid-cols-2 gap-2.5 pt-1 tabular-nums">
            <div className="bg-rose-500/[0.08] border border-rose-500/25 rounded-lg py-2.5 px-3 flex flex-col">
              <span className="text-[10px] font-mono uppercase tracking-wider text-rose-200/80">Total Biaya</span>
              <span className="font-mono text-sm font-bold text-rose-300 mt-0.5">
                {totalBiaya !== null ? `Rp ${totalBiaya.toLocaleString('id-ID')}` : '-'}
              </span>
            </div>

            <div className="bg-[#10151c] border border-white/[0.08] rounded-lg py-2.5 px-3 flex flex-col">
              <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400">Saldo Anda</span>
              <span className="font-mono text-sm font-bold text-amber-300 mt-0.5">
                {saldoAnda !== null && Number.isFinite(saldoAnda)
                  ? `Rp ${saldoAnda.toLocaleString('id-ID')}`
                  : '-'}
              </span>
            </div>

            <div className="bg-rose-500/[0.12] border border-rose-500/30 rounded-lg py-2.5 px-3 flex flex-col">
              <span className="text-[10px] font-mono uppercase tracking-wider text-rose-200/90">Kekurangan Saldo</span>
              <span className="font-mono text-sm font-bold text-rose-200 mt-0.5">
                {kekuranganSaldo !== null ? `- Rp ${kekuranganSaldo.toLocaleString('id-ID')}` : '-'}
              </span>
            </div>

            <div className="bg-[#10151c] border border-white/[0.08] rounded-lg py-2.5 px-3 flex flex-col">
              <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400">Durasi Parkir</span>
              <span className="font-mono text-sm font-bold text-slate-200 mt-0.5">
                {data.durasiJam !== undefined ? `${data.durasiJam} Jam` : '-'}
              </span>
            </div>
          </div>
        </div>

        {/* Konfirmasi interaktif apabila pengguna menekan tombol Panggil Petugas */}
        {petugasDipanggil && (
          <div className="w-full mt-3.5 rounded-lg bg-amber-500/12 border border-amber-500/30 px-4 py-2.5 text-xs text-amber-200 flex items-center justify-center gap-2">
            <BellRingIcon className="w-4 h-4 text-amber-300 animate-pulse shrink-0" />
            <span>Permintaan bantuan terkirim. Petugas sedang menuju gerbang keluar.</span>
          </div>
        )}

        {/* Tombol aksi pemulihan transaksi */}
        <div className="flex w-full gap-2.5 mt-5">
          <button
            type="button"
            onClick={handleCobaLagi}
            className="flex-1 kiosk-btn-secondary h-11 px-4 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
          >
            <RefreshIcon className="w-4 h-4" />
            <span>Isi Ulang / Coba Lagi</span>
          </button>
          <button
            type="button"
            onClick={() => setPetugasDipanggil(true)}
            disabled={petugasDipanggil}
            className="flex-1 kiosk-btn-exit h-11 px-4 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-65"
          >
            <HeadsetIcon className="w-4 h-4" />
            <span>{petugasDipanggil ? 'Petugas Dipanggil' : 'Panggil Petugas'}</span>
          </button>
        </div>

        {/* Progres auto-return 15 detik */}
        <div className="w-full mt-4 flex flex-col gap-1.5">
          <div className="w-full h-1 rounded-full bg-white/[0.07] overflow-hidden">
            <div className="h-full rounded-full bg-rose-500 animate-progress-15s" />
          </div>
          <span className="text-[11px] font-mono text-slate-500">Otomatis kembali dalam 15 detik</span>
        </div>
      </main>
    </div>
  );
}
