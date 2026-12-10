// Import hook useNavigate dari react-router-dom untuk navigasi kembali
import { useNavigate } from 'react-router-dom';
// Import ikon vektor SVG modern standar Figma
import { AlertCircleIcon, CloudCheckIcon, HeadsetIcon, RefreshIcon } from '../components/KioskIcons';

// Deklarasi fungsi komponen publik FailedPage untuk menampilkan notifikasi kegagalan transaksi
export default function FailedPage() {
  const navigate = useNavigate();

  return (
    <div className="min-h-screen w-screen overflow-hidden flex flex-col items-center justify-center relative text-slate-100 px-6">
      <main className="kiosk-surface relative z-10 w-full max-w-lg rounded-2xl p-8 flex flex-col items-center text-center gap-6">
        <div className="w-16 h-16 rounded-2xl bg-rose-500/12 border border-rose-500/30 flex items-center justify-center">
          <AlertCircleIcon className="w-8 h-8 text-rose-400" />
        </div>

        <div className="flex flex-col gap-2">
          <h1 className="text-3xl font-bold text-rose-400 uppercase tracking-tight">
            SALDO KURANG
          </h1>
          <p className="text-sm text-slate-300 max-w-sm mx-auto leading-relaxed">
            Mohon lakukan pengisian saldo atau gunakan kartu lain
          </p>
        </div>

        <div className="bg-[#0b1016] border border-white/[0.08] rounded-xl p-5 w-full flex flex-col items-center gap-4">
          <span className="text-slate-400 text-xs uppercase tracking-wider font-mono">Detected License Plate</span>

          <div className="rounded-lg px-6 flex items-center justify-center w-full bg-white/[0.03] border border-rose-500/30 py-3">
            <span className="font-mono text-3xl font-bold tracking-[0.18em] text-white">
              AB 1234 CD
            </span>
          </div>

          <div className="flex w-full gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => navigate('/')}
              className="flex-1 kiosk-btn-secondary h-11 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
            >
              <RefreshIcon className="w-4 h-4" />
              <span>Retry Card</span>
            </button>
            <button
              type="button"
              className="flex-1 kiosk-btn-exit h-11 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
            >
              <HeadsetIcon className="w-4 h-4" />
              <span>Call Assistance</span>
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2 text-slate-400">
          <CloudCheckIcon className="w-4 h-4 text-sky-400" />
          <span className="font-mono text-xs tracking-widest">SISTEM ONLINE</span>
        </div>
      </main>
    </div>
  );
}
