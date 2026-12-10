// Import hook React useEffect, useLayoutEffect, useRef, dan useState untuk manipulasi DOM dan state
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
// Import ikon vektor SVG standar Figma untuk panel simulasi mengambang
import { AlertTriangleIcon, CheckCircleIcon, GripVerticalIcon, SlidersIcon } from './KioskIcons';

// Konstanta kunci sessionStorage untuk menyimpan koordinat posisi panel yang dapat digeser
const KUNCI_POSISI = 'spct_kiosk_panel_exit_pos';
// Konstanta lebar default panel simulasi sebesar 312 pixel agar preset saldo dan indikator muat rapi
const LEBAR_PANEL = 312;

// Fungsi helper parseSaldoRupiah untuk mengonversi input saldo (misal "5000", "5.000", "5k") menjadi angka rupiah valid non-negatif
function parseSaldoRupiah(nilai) {
  // Jika nilai sudah bertipe angka valid dan tidak negatif, bulatkan ke bawah
  if (typeof nilai === 'number') {
    return Number.isFinite(nilai) && nilai >= 0 ? Math.floor(nilai) : 0;
  }
  // Normalisasi teks input menjadi huruf kecil dan hapus spasi berlebih
  const teks = String(nilai ?? '').trim().toLowerCase();
  // Kembalikan 0 apabila kolom saldo dikosongkan
  if (!teks) return 0;

  // Mendukung format singkat ribuan seperti "5k" atau "5.5k" -> 5000 / 5500
  const cocokSingkat = teks.match(/^(\d+(?:[.,]\d+)?)\s*k$/);
  if (cocokSingkat) {
    const angka = parseFloat(cocokSingkat[1].replace(',', '.'));
    return Number.isFinite(angka) && angka >= 0 ? Math.round(angka * 1000) : 0;
  }

  // Menghapus karakter non-digit (termasuk titik/koma pemisah ribuan khas Indonesia seperti "5.000")
  const hanyaDigit = teks.replace(/[^0-9]/g, '');
  if (!hanyaDigit) return 0;
  const hasil = parseInt(hanyaDigit, 10);
  return Number.isFinite(hasil) && hasil >= 0 ? hasil : 0;
}

// Fungsi helper hitungEstimasiTarif untuk pratinjau estimasi biaya simulasi (selaras dengan TransaksiPembayaranService)
function hitungEstimasiTarif(durasiMenit) {
  // Jika mode durasi 0 (real-time), estimasi dihitung penuh oleh backend saat checkout
  if (!durasiMenit || durasiMenit <= 0) return null;
  // Grace period <= 10 menit bebas biaya (Rp 0)
  if (durasiMenit <= 10) return 0;
  // Menghitung jumlah jam pembulatan ke atas
  const jam = Math.ceil(durasiMenit / 60);
  // Rawat inap (> 12 jam) dikenakan tarif flat maksimal Rp 10.000
  if (jam > 12) return 10000;
  // Parkir normal <= 8 jam dikenakan tarif flat Rp 5.000
  if (jam <= 8) return 5000;
  // Jam ke-9 s.d. ke-12 ditambah Rp 2.000 per jam tambahan
  return 5000 + (jam - 8) * 2000;
}

// Fungsi helper batasi untuk menjaga posisi panel tetap berada di dalam batas viewport peramban
const batasi = (pos, panel) => {
  const lebar = panel?.offsetWidth || LEBAR_PANEL;
  const tinggi = panel?.offsetHeight || 320;
  return {
    x: Math.min(Math.max(12, pos.x), Math.max(12, window.innerWidth - lebar - 12)),
    y: Math.min(Math.max(84, pos.y), Math.max(84, window.innerHeight - tinggi - 12)),
  };
};

// Deklarasi fungsi komponen publik PanelSimulasiExit untuk mengatur parameter simulasi saldo dan durasi
export default function PanelSimulasiExit({ saldo, setSaldo, durasi, setDurasi }) {
  // Referensi elemen DOM panel untuk pengukuran lebar dan tinggi
  const panelRef = useRef(null);
  // Referensi koordinat offset saat pengguna menyeret panel
  const dragRef = useRef(null);
  // State posisi (x, y) mengambang panel di layar
  const [pos, setPos] = useState(null);
  // State status apakah panel sedang digeser
  const [sedangGeser, setSedangGeser] = useState(false);

  // Menghitung nilai numerik saldo yang sedang dimasukkan serta estimasi tarif durasi simulasi
  const saldoNumerik = parseSaldoRupiah(saldo);
  const estimasiTarif = hitungEstimasiTarif(Number(durasi));
  // Evaluasi apakah saldo yang dimasukkan kurang dari estimasi tagihan durasi terpilih
  const isSaldoKurang = estimasiTarif !== null && estimasiTarif > 0 && saldoNumerik < estimasiTarif;
  // Menghitung selisih kekurangan saldo bila tidak mencukupi
  const kekuranganSaldo = isSaldoKurang ? estimasiTarif - saldoNumerik : 0;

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
        y: Math.max(96, (window.innerHeight - (el?.offsetHeight || 320)) / 2),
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

  // Handler mulai menggeser header panel
  const mulaiGeser = (e) => {
    if (!pos) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { dx: e.clientX - pos.x, dy: e.clientY - pos.y };
    setSedangGeser(true);
  };

  // Handler perpindahan kursor saat panel digeser
  const geser = (e) => {
    if (!dragRef.current) return;
    setPos(batasi({ x: e.clientX - dragRef.current.dx, y: e.clientY - dragRef.current.dy }, panelRef.current));
  };

  // Handler akhir geser dan simpan posisi terakhir ke sessionStorage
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

  // Daftar preset nominal saldo cepat untuk memudahkan uji kasus saldo cukup maupun saldo kurang
  const presetSaldo = [2000, 5000, 10000, 50000];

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
      className={`kiosk-surface p-4 rounded-2xl z-30 transition-colors duration-150 ${
        sedangGeser ? 'ring-1 ring-rose-500/50 border-rose-500/40' : ''
      }`}
    >
      {/* Header panel sebagai pegangan drag */}
      <div
        onPointerDown={mulaiGeser}
        onPointerMove={geser}
        onPointerUp={selesaiGeser}
        onPointerCancel={selesaiGeser}
        style={{ touchAction: 'none' }}
        className={`flex items-center gap-2.5 mb-3.5 pb-2.5 border-b border-white/[0.08] select-none ${
          sedangGeser ? 'cursor-grabbing' : 'cursor-grab'
        }`}
        title="Tarik untuk memindahkan panel"
      >
        <div className="w-7 h-7 rounded-lg bg-rose-500/12 border border-rose-500/25 flex items-center justify-center shrink-0">
          <SlidersIcon className="w-3.5 h-3.5 text-rose-400" />
        </div>
        <div className="flex flex-col">
          <span className="text-[11px] font-semibold text-slate-100 tracking-wider uppercase leading-tight">
            Simulasi Exit
          </span>
          <span className="text-[10px] text-slate-400 leading-tight">Saldo & Durasi Parkir</span>
        </div>
        <GripVerticalIcon className="w-4 h-4 text-slate-500 ml-auto shrink-0" />
      </div>

      {/* Input simulasi saldo e-wallet (mendukung angka murni, pemisah titik 5.000, dan singkatan 5k) */}
      <div className="mb-3">
        <div className="flex items-center justify-between mb-1.5">
          <label className="text-[11px] font-medium text-slate-300">
            Saldo E-Wallet (Rp)
          </label>
          <span className="text-[11px] font-mono tabular-nums text-sky-400 font-semibold">
            Rp {saldoNumerik.toLocaleString('id-ID')}
          </span>
        </div>
        <div className="relative flex items-center">
          <span className="absolute left-3 text-xs font-mono font-semibold text-slate-400">Rp</span>
          <input
            type="text"
            inputMode="numeric"
            value={saldo}
            onChange={(e) => setSaldo(e.target.value)}
            className={`bg-[#0b1016] text-white h-9 pl-9 pr-3 rounded-lg border w-full text-sm font-mono tabular-nums focus:outline-none focus:ring-2 transition-colors ${
              isSaldoKurang
                ? 'border-rose-500/60 focus:border-rose-400 focus:ring-rose-500/20'
                : 'border-white/[0.11] focus:border-emerald-500/70 focus:ring-emerald-500/15'
            }`}
            placeholder="5000 atau 5k"
          />
        </div>

        {/* Tombol preset nominal saldo cepat */}
        <div className="grid grid-cols-4 gap-1.5 mt-2">
          {presetSaldo.map((nominal) => (
            <button
              key={nominal}
              type="button"
              onClick={() => setSaldo(String(nominal))}
              className={`h-7 rounded-md text-[11px] font-mono font-semibold border transition-colors cursor-pointer ${
                saldoNumerik === nominal
                  ? 'kiosk-seg-exit'
                  : 'bg-[#161c24] border-white/[0.08] text-slate-300 hover:bg-[#1d2530] hover:text-white'
              }`}
            >
              {nominal / 1000}k
            </button>
          ))}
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
          className="bg-[#0b1016] text-slate-100 h-9 px-3 rounded-lg border border-white/[0.11] w-full text-xs font-medium focus:outline-none focus:border-emerald-500/70 focus:ring-2 focus:ring-emerald-500/15 transition-colors cursor-pointer"
        >
          <option value="0" className="bg-slate-900">Real-time (Waktu Sebenarnya)</option>
          <option value="5" className="bg-slate-900">5 Menit (Grace Period / Gratis Rp 0)</option>
          <option value="60" className="bg-slate-900">1 Jam (Tarif Flat Rp 5.000)</option>
          <option value="300" className="bg-slate-900">5 Jam (Tarif Flat Rp 5.000)</option>
          <option value="600" className="bg-slate-900">10 Jam (Tarif Rp 9.000)</option>
          <option value="800" className="bg-slate-900">14 Jam (Rawat Inap / Rp 10.000)</option>
        </select>
      </div>

      {/* Indikator perbandingan saldo vs estimasi tagihan simulasi secara langsung */}
      {estimasiTarif !== null && (
        <div
          className={`mt-3 rounded-lg px-3 py-2 border text-[11px] flex items-start gap-2 ${
            isSaldoKurang
              ? 'bg-rose-500/[0.1] border-rose-500/35 text-rose-200'
              : 'bg-emerald-500/[0.09] border-emerald-500/30 text-emerald-200'
          }`}
        >
          {isSaldoKurang ? (
            <AlertTriangleIcon className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
          ) : (
            <CheckCircleIcon className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          )}
          <div className="leading-snug">
            {isSaldoKurang ? (
              <>
                <span className="font-bold block text-rose-100">
                  Saldo Kurang (-Rp {kekuranganSaldo.toLocaleString('id-ID')})
                </span>
                <span className="text-[10px] text-rose-200/85">
                  Biaya Rp {estimasiTarif.toLocaleString('id-ID')} • Transaksi akan ditolak.
                </span>
              </>
            ) : (
              <>
                <span className="font-bold block text-emerald-100">
                  {estimasiTarif === 0 ? 'Bebas Biaya (Rp 0)' : 'Saldo Mencukupi'}
                </span>
                <span className="text-[10px] text-emerald-200/85">
                  Estimasi biaya: Rp {estimasiTarif.toLocaleString('id-ID')}
                </span>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
