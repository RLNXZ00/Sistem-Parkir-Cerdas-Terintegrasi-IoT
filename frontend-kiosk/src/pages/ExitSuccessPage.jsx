// Import hook useLocation dan useNavigate dari react-router-dom untuk membaca parameter dan navigasi
import { useLocation, useNavigate } from 'react-router-dom';
// Import hook useEffect dan useState dari React untuk mengelola state waktu dan timer
import { useEffect, useState } from 'react';
// Import logo resmi Smart Parking
import logoSmartParking from '../assets/Logo.png';

// Deklarasi fungsi komponen publik ExitSuccessPage untuk menampilkan konfirmasi sukses pembayaran keluar
export default function ExitSuccessPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const data = location.state?.data || {};
  const jalurKembali = location.state?.jenisKendaraan === 'MOTOR' ? '/exit/motor' : '/exit';

  const [currentTime, setCurrentTime] = useState(() =>
    new Date().toLocaleTimeString('id-ID', { hour12: false })
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      navigate(jalurKembali);
    }, 10000);

    const interval = setInterval(() => {
      const now = new Date();
      setCurrentTime(now.toLocaleTimeString('id-ID', { hour12: false }));
    }, 1000);

    return () => {
      clearTimeout(timer);
      clearInterval(interval);
    };
  }, [navigate, jalurKembali]);

  return (
    <div className="min-h-screen w-screen flex flex-col items-center justify-center relative overflow-hidden text-slate-100 select-none px-6 py-8">
      {/* Cahaya latar ambient hijau emerald */}
      <div className="pointer-events-none fixed inset-0 z-0">
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[560px] h-[560px] rounded-full bg-emerald-500/15 blur-[130px]" />
      </div>

      {/* Kartu konfirmasi pembayaran lunas modern */}
      <main className="kiosk-surface relative z-10 w-full max-w-lg rounded-3xl p-8 flex flex-col items-center text-center overflow-hidden">
        <div className="absolute top-0 inset-x-12 h-[2px] bg-gradient-to-r from-transparent via-emerald-400/80 to-transparent" />

        {/* Identitas brand & status gerbang */}
        <div className="flex items-center gap-2.5 mb-6">
          <img src={logoSmartParking} alt="Smart Parking" className="w-7 h-7 object-contain" />
          <span className="px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 text-[11px] font-semibold tracking-widest uppercase">
            Gerbang Keluar • Terbuka
          </span>
        </div>

        {/* Ikon sukses & judul status */}
        <div className="w-20 h-20 rounded-full bg-emerald-500/15 border border-emerald-400/40 shadow-[0_0_40px_rgba(16,185,129,0.3)] flex items-center justify-center mb-4">
          <span className="material-symbols-outlined text-[46px] text-emerald-400">check_circle</span>
        </div>

        <h1 className="text-5xl font-extrabold tracking-tight text-emerald-400">
          LUNAS
        </h1>
        <p className="text-base font-medium text-slate-300 mt-1.5 mb-6">
          Terima kasih — silakan lanjutkan perjalanan Anda
        </p>

        {/* Rincian plat nomor & biaya */}
        <div className="w-full flex flex-col gap-3">
          <div className="bg-slate-950/65 border border-white/10 rounded-2xl p-5 flex flex-col items-center">
            <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-widest mb-2.5">
              Plat Nomor Terdeteksi
            </span>
            <div className="bg-white/[0.04] border border-emerald-400/35 rounded-xl px-8 py-3 w-full">
              <span className="font-mono text-3xl sm:text-4xl font-bold text-white tracking-[0.18em]">
                {data.platNomor || 'AB 1234 CD'}
              </span>
            </div>

            {data.totalBiaya !== undefined && (
              <div className="mt-3.5 inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 text-xs font-semibold">
                <span className="material-symbols-outlined text-[16px]">payments</span>
                <span className="font-mono">
                  {data.totalBiaya === 0
                    ? 'Bebas Biaya (Grace Period ≤ 10 Menit)'
                    : `Total Biaya: Rp ${Number(data.totalBiaya).toLocaleString('id-ID')}`}
                </span>
              </div>
            )}
          </div>

          {/* Waktu transaksi */}
          <div className="bg-slate-950/65 border border-white/10 rounded-2xl px-5 py-3.5 flex justify-between items-center">
            <span className="text-xs font-medium text-slate-400 uppercase tracking-wider flex items-center gap-2">
              <span className="material-symbols-outlined text-[16px] text-sky-400">schedule</span>
              Waktu Keluar
            </span>
            <span className="font-mono text-lg font-bold text-white tabular-nums tracking-wider">
              {currentTime}
            </span>
          </div>
        </div>

        {/* Tombol kembali & progres auto-return */}
        <button
          type="button"
          onClick={() => navigate(jalurKembali)}
          className="kiosk-btn-entry mt-6 px-6 py-3.5 rounded-2xl w-full flex items-center justify-center gap-2 text-sm font-bold cursor-pointer"
        >
          <span className="material-symbols-outlined text-[18px]">arrow_back</span>
          <span>Kembali ke Layar Gerbang</span>
        </button>

        <div className="w-full mt-4 flex flex-col gap-1.5">
          <div className="w-full h-1 rounded-full bg-white/[0.07] overflow-hidden">
            <div className="h-full rounded-full bg-emerald-500 animate-progress-10s" />
          </div>
          <span className="text-[11px] text-slate-500">Otomatis kembali dalam 10 detik</span>
        </div>
      </main>
    </div>
  );
}
