// Import hook useLocation dan useNavigate dari react-router-dom untuk membaca parameter dan navigasi
import { useLocation, useNavigate } from 'react-router-dom';
// Import hook useEffect dari React untuk mengatur timer otomatis kembali ke standby
import { useEffect } from 'react';
// Import logo resmi Smart Parking
import logoSmartParking from '../assets/Logo.png';

// Deklarasi fungsi komponen publik ExitFailedPage untuk menampilkan antarmuka notifikasi pembayaran gagal
export default function ExitFailedPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const data = location.state?.data || {};
  const jalurKembali = location.state?.jenisKendaraan === 'MOTOR' ? '/exit/motor' : '/exit';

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

  useEffect(() => {
    const timer = setTimeout(() => {
      navigate(jalurKembali);
    }, 15000);

    return () => clearTimeout(timer);
  }, [navigate, jalurKembali]);

  return (
    <div className="min-h-screen w-screen overflow-hidden flex flex-col items-center justify-center relative text-slate-100 select-none px-6 py-8">
      {/* Cahaya latar ambient rose-merah halus */}
      <div className="pointer-events-none fixed inset-0 z-0">
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[560px] h-[560px] rounded-full bg-rose-500/15 blur-[130px]" />
      </div>

      {/* Kartu peringatan saldo kurang modern */}
      <main className="kiosk-surface relative z-10 w-full max-w-lg rounded-3xl p-8 flex flex-col items-center text-center overflow-hidden">
        <div className="absolute top-0 inset-x-12 h-[2px] bg-gradient-to-r from-transparent via-rose-400/80 to-transparent" />

        {/* Identitas brand & lencana peringatan */}
        <div className="flex items-center gap-2.5 mb-6">
          <img src={logoSmartParking} alt="Smart Parking" className="w-7 h-7 object-contain" />
          <span className="px-3 py-1 rounded-full bg-rose-500/15 border border-rose-400/30 text-rose-300 text-[11px] font-semibold tracking-widest uppercase">
            Pembayaran Tertunda
          </span>
        </div>

        {/* Ikon peringatan */}
        <div className="w-20 h-20 rounded-full bg-rose-500/15 border border-rose-400/40 shadow-[0_0_40px_rgba(244,63,94,0.28)] flex items-center justify-center mb-4">
          <span className="material-symbols-outlined text-[46px] text-rose-400">account_balance_wallet</span>
        </div>

        <h1 className="text-4xl font-extrabold tracking-tight text-rose-400">
          SALDO KURANG
        </h1>
        <p className="text-sm text-slate-300 mt-2 mb-6 max-w-sm leading-relaxed">
          Mohon lakukan pengisian saldo e-wallet atau gunakan metode pembayaran lainnya
        </p>

        {/* Rincian plat nomor, total biaya, dan durasi */}
        <div className="w-full bg-slate-950/65 border border-white/10 rounded-2xl p-5 flex flex-col items-center gap-4">
          <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-widest">
            Plat Nomor Terdeteksi
          </span>
          <div className="bg-white/[0.04] border border-rose-400/30 rounded-xl px-8 py-3 w-full">
            <span className="font-mono text-3xl sm:text-4xl font-bold tracking-[0.18em] text-white">
              {data.platNomor || 'AB 1234 CD'}
            </span>
          </div>

          <div className="w-full grid grid-cols-2 gap-3 pt-1">
            <div className="bg-white/[0.03] border border-white/[0.08] rounded-xl py-2.5 px-3 flex flex-col">
              <span className="text-[10px] uppercase tracking-wider text-slate-400">Total Tagihan</span>
              <span className="font-mono text-sm font-bold text-rose-300 mt-0.5">
                Rp {data.totalBiaya !== undefined ? Number(data.totalBiaya).toLocaleString('id-ID') : '-'}
              </span>
            </div>
            <div className="bg-white/[0.03] border border-white/[0.08] rounded-xl py-2.5 px-3 flex flex-col">
              <span className="text-[10px] uppercase tracking-wider text-slate-400">Durasi Parkir</span>
              <span className="font-mono text-sm font-bold text-slate-200 mt-0.5">
                {data.durasiJam !== undefined ? `${data.durasiJam} Jam` : '-'}
              </span>
            </div>
          </div>
        </div>

        {/* Tombol aksi pemulihan transaksi */}
        <div className="flex w-full gap-3 mt-6">
          <button
            type="button"
            onClick={handleCobaLagi}
            className="flex-1 kiosk-pill hover:bg-white/[0.1] text-slate-100 text-xs font-bold py-3.5 px-4 rounded-2xl transition-all flex items-center justify-center gap-2 cursor-pointer uppercase tracking-wider"
          >
            <span className="material-symbols-outlined text-[18px]">refresh</span>
            <span>Coba Lagi</span>
          </button>
          <button
            type="button"
            className="flex-1 kiosk-btn-exit text-xs font-bold py-3.5 px-4 rounded-2xl flex items-center justify-center gap-2 cursor-pointer uppercase tracking-wider"
          >
            <span className="material-symbols-outlined text-[18px]">support_agent</span>
            <span>Panggil Petugas</span>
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
