// Import hook React useEffect, useLayoutEffect, useRef, dan useState untuk manipulasi DOM dan state
import { useEffect, useLayoutEffect, useRef, useState } from 'react';

// Konstanta kunci sessionStorage untuk menyimpan koordinat posisi panel yang dapat digeser
const KUNCI_POSISI = 'spct_kiosk_panel_exit_pos';
// Konstanta lebar default panel simulasi sebesar 296 pixel
const LEBAR_PANEL = 296;

// Fungsi helper batasi untuk menjaga posisi panel tetap berada di dalam batas viewport peramban
const batasi = (pos, panel) => {
  const lebar = panel?.offsetWidth || LEBAR_PANEL;
  const tinggi = panel?.offsetHeight || 236;
  return {
    x: Math.min(Math.max(12, pos.x), Math.max(12, window.innerWidth - lebar - 12)),
    y: Math.min(Math.max(84, pos.y), Math.max(84, window.innerHeight - tinggi - 12)),
  };
};

// Deklarasi fungsi komponen publik PanelSimulasiExit untuk mengatur parameter simulasi saldo dan durasi
export default function PanelSimulasiExit({ saldo, setSaldo, durasi, setDurasi }) {
  const panelRef = useRef(null);
  const dragRef = useRef(null);
  const [pos, setPos] = useState(null);
  const [sedangGeser, setSedangGeser] = useState(false);

  // Hitung posisi awal panel: ambil dari sessionStorage jika ada, atau tempatkan di sisi kiri agar tidak menutupi kartu utama
  useLayoutEffect(() => {
    let awal = null;
    try {
      awal = JSON.parse(sessionStorage.getItem(KUNCI_POSISI) || 'null');
    } catch {
      awal = null;
    }
    if (!awal || typeof awal.x !== 'number' || typeof awal.y !== 'number') {
      const el = panelRef.current;
      awal = {
        x: 28,
        y: Math.max(96, (window.innerHeight - (el?.offsetHeight || 236)) / 2),
      };
    }
    setPos(batasi(awal, panelRef.current));
  }, []);

  // Sesuaikan posisi panel saat jendela di-resize agar tetap berada di dalam layar
  useEffect(() => {
    const onResize = () => setPos((prev) => (prev ? batasi(prev, panelRef.current) : prev));
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Handler drag header panel
  const mulaiGeser = (e) => {
    if (!pos) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { dx: e.clientX - pos.x, dy: e.clientY - pos.y };
    setSedangGeser(true);
  };

  const geser = (e) => {
    if (!dragRef.current) return;
    setPos(batasi({ x: e.clientX - dragRef.current.dx, y: e.clientY - dragRef.current.dy }, panelRef.current));
  };

  const selesaiGeser = (e) => {
    if (!dragRef.current) return;
    dragRef.current = null;
    setSedangGeser(false);
    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    setPos((prev) => {
      if (prev) sessionStorage.setItem(KUNCI_POSISI, JSON.stringify(prev));
      return prev;
    });
  };

  return (
    <div
      id="panel-simulasi-exit"
      ref={panelRef}
      style={{
        position: 'fixed',
        left: pos ? pos.x : 0,
        top: pos ? pos.y : 0,
        width: LEBAR_PANEL,
        visibility: pos ? 'visible' : 'hidden',
      }}
      className={`kiosk-surface p-4 rounded-2xl z-30 transition-shadow duration-200 ${
        sedangGeser
          ? 'ring-1 ring-rose-400/60 shadow-[0_20px_50px_rgba(244,63,94,0.22)]'
          : ''
      }`}
    >
      {/* Header panel sebagai pegangan drag */}
      <div
        onPointerDown={mulaiGeser}
        onPointerMove={geser}
        onPointerUp={selesaiGeser}
        onPointerCancel={selesaiGeser}
        style={{ touchAction: 'none' }}
        className={`flex items-center gap-2 mb-3.5 pb-2.5 border-b border-white/[0.08] select-none ${
          sedangGeser ? 'cursor-grabbing' : 'cursor-grab'
        }`}
        title="Tarik untuk memindahkan panel"
      >
        <div className="w-7 h-7 rounded-lg bg-rose-500/15 border border-rose-400/30 flex items-center justify-center">
          <span className="material-symbols-outlined text-rose-300 text-[16px]">tune</span>
        </div>
        <div className="flex flex-col">
          <span className="text-[11px] font-semibold text-slate-100 tracking-wider uppercase leading-tight">
            Simulasi Exit
          </span>
          <span className="text-[10px] text-slate-400 leading-tight">Saldo & Durasi Parkir</span>
        </div>
        <span className="material-symbols-outlined text-slate-500 text-[18px] ml-auto">drag_indicator</span>
      </div>

      {/* Input simulasi saldo e-wallet */}
      <div className="mb-3.5">
        <label className="text-[11px] font-medium text-slate-300 block mb-1.5">
          Saldo E-Wallet (Rp)
        </label>
        <div className="relative flex items-center">
          <span className="absolute left-3 text-xs font-mono font-semibold text-slate-400">Rp</span>
          <input
            type="number"
            value={saldo}
            onChange={(e) => setSaldo(e.target.value)}
            className="bg-slate-950/75 text-white pl-9 pr-3 py-2 rounded-xl border border-white/10 w-full text-sm font-mono tabular-nums focus:outline-none focus:border-rose-400/70 focus:ring-2 focus:ring-rose-500/20 transition-all"
            placeholder="50000"
          />
        </div>
      </div>

      {/* Dropdown simulasi durasi parkir */}
      <div>
        <label className="text-[11px] font-medium text-slate-300 block mb-1.5">
          Simulasi Durasi Parkir
        </label>
        <select
          value={durasi}
          onChange={(e) => setDurasi(Number(e.target.value))}
          className="bg-slate-950/75 text-slate-100 px-3 py-2 rounded-xl border border-white/10 w-full text-xs font-medium focus:outline-none focus:border-rose-400/70 focus:ring-2 focus:ring-rose-500/20 transition-all cursor-pointer"
        >
          <option value="0" className="bg-slate-900">Real-time (Waktu Sebenarnya)</option>
          <option value="5" className="bg-slate-900">5 Menit (Grace Period / Gratis Rp 0)</option>
          <option value="60" className="bg-slate-900">1 Jam (Tarif Flat Rp 5.000)</option>
          <option value="300" className="bg-slate-900">5 Jam (Tarif Flat Rp 5.000)</option>
          <option value="600" className="bg-slate-900">10 Jam (Tarif Rp 9.000)</option>
          <option value="800" className="bg-slate-900">14 Jam (Rawat Inap / Rp 10.000)</option>
        </select>
      </div>
    </div>
  );
}
