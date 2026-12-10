// Import hook useNavigate dari react-router-dom untuk navigasi antar halaman
import { useNavigate } from 'react-router-dom';
// Import hook useState dan useEffect dari React untuk mengelola waktu lokal
import { useState, useEffect } from 'react';
// Import ikon vektor SVG modern standar Figma
import { CheckCircleIcon, CloudCheckIcon } from '../components/KioskIcons';

// Deklarasi fungsi komponen publik SuccessPage untuk menampilkan konfirmasi sukses
export default function SuccessPage() {
  const navigate = useNavigate();
  const [time, setTime] = useState('');

  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      setTime(now.toLocaleTimeString('en-US', { hour12: false }));
    };
    updateTime();
    const interval = setInterval(updateTime, 1000);
    return () => clearInterval(interval);
  }, []);

  return (
    <div
      className="min-h-screen w-screen flex flex-col items-center justify-center relative overflow-hidden cursor-pointer text-slate-100 px-6"
      onClick={() => navigate('/failed')}
    >
      <main className="kiosk-surface relative z-10 w-full max-w-lg rounded-2xl p-8 flex flex-col items-center text-center gap-6">
        <div className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-emerald-400" />
          <span className="font-mono text-xs text-slate-400 tracking-widest uppercase">Exit Terminal</span>
        </div>

        <div className="flex flex-col items-center">
          <div className="w-16 h-16 rounded-2xl bg-emerald-500/12 border border-emerald-500/30 flex items-center justify-center mb-4">
            <CheckCircleIcon className="w-8 h-8 text-emerald-400" />
          </div>
          <h1 className="text-4xl font-bold tracking-tight uppercase text-emerald-400">
            LUNAS
          </h1>
          <p className="text-sm font-medium tracking-wider mt-1.5 uppercase text-slate-300">
            Silakan Jalan
          </p>
        </div>

        <div className="w-full space-y-3">
          <div className="bg-[#0b1016] border border-white/[0.08] rounded-xl flex flex-col items-center py-6 px-5">
            <p className="font-mono text-xs text-slate-400 mb-2.5 uppercase tracking-widest">Detected Plate</p>
            <div className="bg-white/[0.03] border border-emerald-500/30 rounded-lg px-8 py-3">
              <span className="font-mono text-3xl font-bold tracking-[0.18em] text-white">AB 1234 CD</span>
            </div>
          </div>
          <div className="bg-[#0b1016] border border-white/[0.08] rounded-xl flex justify-between items-center px-5 py-3.5">
            <span className="font-mono text-xs text-slate-400 uppercase tracking-widest">Time</span>
            <span className="font-mono text-lg font-bold tracking-wider tabular-nums text-white">{time}</span>
          </div>
        </div>

        <div className="flex items-center gap-2 text-slate-400 pt-1">
          <CloudCheckIcon className="w-4 h-4 text-sky-400" />
          <span className="font-mono text-xs tracking-widest">SISTEM ONLINE</span>
        </div>
      </main>
    </div>
  );
}
