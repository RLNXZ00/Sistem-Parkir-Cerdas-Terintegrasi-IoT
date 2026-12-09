// Import hook useNavigate dan useLocation dari react-router-dom untuk navigasi dan membaca state rute
import { useNavigate, useLocation } from 'react-router-dom';
// Import hook useEffect dan useState dari React untuk mengelola siklus hidup komponen dan data slot
import { useEffect, useState } from 'react';
// Import logo resmi Smart Parking
import logoSmartParking from '../assets/Logo.png';
// Import komponen IotModeBanner untuk menampilkan indikator mode IoT dan koneksi MQTT di sudut atas layar
import IotModeBanner from '../components/IotModeBanner';

// Deklarasi fungsi komponen publik AllocatingSlotPage untuk menampilkan animasi alokasi slot rute A*
export default function AllocatingSlotPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [slot, setSlot] = useState(null);
  const [errorMsg, setErrorMsg] = useState(null);

  // Membaca parameter state hasil deteksi plat, slot alokasi, jenis kendaraan, dan penanda pemicu tombol fisik IoT
  const {
    platNomor = 'D 1234 SPCT',
    slotDialokasikan = null,
    error = null,
    jenisKendaraan = 'MOBIL',
    fromIotButton = false,
    gate = null,
  } = location.state || {};
  // Menentukan rute kembali ke gerbang masuk yang sesuai kategori kendaraan
  const jalurKembali = jenisKendaraan === 'MOTOR' ? '/motor' : '/';

  useEffect(() => {
    let isMounted = true;

    if (error) {
      setErrorMsg(error);
      const errTimer = setTimeout(() => {
        if (isMounted) navigate(jalurKembali);
      }, 3000);
      return () => {
        clearTimeout(errTimer);
        isMounted = false;
      };
    }

    if (slotDialokasikan) {
      setSlot({ idSlot: slotDialokasikan });

      const timer = setTimeout(() => {
        if (isMounted) {
          navigate('/navigation', { state: location.state });
        }
      }, 3000);

      return () => {
        clearTimeout(timer);
        isMounted = false;
      };
    } else {
      navigate(jalurKembali);
    }

    return () => { isMounted = false; };
  }, [navigate, slotDialokasikan, error, location.state, jalurKembali]);

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col items-center justify-center relative text-slate-100 select-none px-6">
      {/* Cahaya latar ambient emerald & sky */}
      <div className="pointer-events-none fixed inset-0 z-0">
        <div className={`absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[560px] h-[560px] rounded-full blur-[130px] ${
          errorMsg ? 'bg-rose-500/15' : 'bg-emerald-500/15'
        }`} />
      </div>

      {/* Indikator mode simulasi / Diorama IoT melayang di sudut kanan atas layar alokasi */}
      <div className="fixed top-4 right-5 z-20">
        <IotModeBanner jenis={jenisKendaraan} />
      </div>

      {/* Kartu alokasi slot modern */}
      <main className="kiosk-surface relative z-10 w-full max-w-xl rounded-3xl p-10 flex flex-col items-center text-center overflow-hidden">
        <div className={`absolute top-0 inset-x-12 h-[2px] bg-gradient-to-r from-transparent ${
          errorMsg ? 'via-rose-400/75' : 'via-emerald-400/75'
        } to-transparent`} />

        {/* Logo & status badge */}
        <div className="flex items-center gap-2.5 mb-6">
          <img src={logoSmartParking} alt="Smart Parking" className="w-7 h-7 object-contain" />
          <span className={`px-3.5 py-1 rounded-full text-[11px] font-semibold tracking-widest uppercase border ${
            errorMsg
              ? 'bg-rose-500/15 border-rose-400/30 text-rose-300'
              : 'bg-emerald-500/15 border-emerald-400/30 text-emerald-300'
          }`}>
            {errorMsg ? 'Alokasi Gagal' : (slot ? 'Slot Parkir Ditemukan' : 'Mencari Slot Terdekat...')}
          </span>
        </div>

        {/* Kode identitas slot parkir utama */}
        {errorMsg ? (
          <div className="py-6 flex flex-col items-center gap-4">
            <div className="w-20 h-20 rounded-2xl bg-rose-500/15 border border-rose-400/35 flex items-center justify-center">
              <span className="material-symbols-outlined text-[48px] text-rose-400">error</span>
            </div>
            <h1 className="text-3xl font-extrabold tracking-tight text-rose-300">
              {errorMsg}
            </h1>
          </div>
        ) : (
          <div className="flex flex-col items-center my-2">
            <span className="text-xs font-semibold uppercase tracking-[0.25em] text-slate-400 mb-2">
              Slot Parkir Anda
            </span>
            <div className="relative px-10 py-5 rounded-3xl bg-emerald-500/[0.08] border border-emerald-400/30 shadow-[0_0_50px_rgba(16,185,129,0.2)] mb-4">
              <h1 className="font-mono text-7xl sm:text-8xl leading-none font-extrabold tracking-tight text-emerald-400">
                {slot ? slot.idSlot.replace(/^M(\d+)/, 'B$1') : '...'}
              </h1>
            </div>
          </div>
        )}

        {/* Lencana penanda khusus apabila alokasi dipicu secara otomatis oleh Push Button fisik Diorama ESP32 */}
        {fromIotButton && !errorMsg && (
          <div className="mb-4 inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-sky-500/15 border border-sky-400/35 text-sky-200 text-[11px] font-semibold tracking-wide">
            {/* Ikon mikrokontroler / pemicu tombol fisik */}
            <span className="material-symbols-outlined text-[15px] text-sky-300">touch_app</span>
            {/* Informasi gerbang fisik dan status palang servo terbuka */}
            <span>
              Dipicu Push Button Fisik Diorama{gate ? ` (Gate ${gate})` : ''} • Palang Servo Terbuka
            </span>
          </div>
        )}

        {/* Lencana plat nomor kendaraan */}
        {slot && !errorMsg && (
          <div className="w-full mt-4 bg-slate-950/65 border border-white/10 rounded-2xl px-6 py-4 flex items-center justify-between">
            <div className="flex items-center gap-2.5 text-slate-400 text-xs font-medium uppercase tracking-wider">
              <span className="material-symbols-outlined text-[18px] text-sky-400">
                {jenisKendaraan === 'MOTOR' ? 'two_wheeler' : 'directions_car'}
              </span>
              <span>Plat Terdeteksi</span>
            </div>
            <span className="font-mono text-lg font-bold tracking-widest text-white">
              {platNomor}
            </span>
          </div>
        )}

        {/* Indikator progres persiapan peta rute A* */}
        {!errorMsg && (
          <div className="w-full mt-7 flex flex-col gap-2.5">
            <div className="flex items-center justify-center gap-2 text-slate-400 text-xs font-medium">
              <span className="material-symbols-outlined text-[16px] text-emerald-400 animate-spin" style={{ fontVariationSettings: "'FILL' 0" }}>
                progress_activity
              </span>
              <span>
                {slot
                  ? (fromIotButton
                      ? 'Palang servo terbuka — menyiapkan peta rute A* & lampu LED Kuning...'
                      : 'Menyiapkan peta rute A* menuju slot...')
                  : 'Sinkronisasi basis data...'}
              </span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-white/[0.07] overflow-hidden">
              <div className="h-full rounded-full bg-emerald-500 animate-progress-3s" />
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
