// Import hook useNavigate dan useLocation dari react-router-dom untuk navigasi dan membaca state rute
import { useNavigate, useLocation } from 'react-router-dom';
// Import hook useEffect dan useState dari React untuk mengelola siklus hidup komponen dan data slot
import { useEffect, useState } from 'react';
// Import logo resmi Smart Parking
import logoSmartParking from '../assets/Logo.png';
// Import komponen IotModeBanner untuk menampilkan indikator mode IoT dan koneksi MQTT di sudut atas layar
import IotModeBanner from '../components/IotModeBanner';
// Import ikon vektor SVG modern standar Figma
import { AlertCircleIcon, BikeIcon, CarIcon, HandTapIcon, LoaderIcon } from '../components/KioskIcons';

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
      {/* Indikator mode simulasi / Diorama IoT melayang di sudut kanan atas layar alokasi */}
      <div className="fixed top-4 right-5 z-20">
        <IotModeBanner jenis={jenisKendaraan} />
      </div>

      {/* Kartu alokasi slot modern bergaya matte hairline */}
      <main className="kiosk-surface relative z-10 w-full max-w-lg rounded-2xl p-7 sm:p-8 flex flex-col items-center text-center overflow-hidden">
        <div className={`absolute top-0 inset-x-10 h-px bg-gradient-to-r from-transparent ${
          errorMsg ? 'via-rose-500/60' : 'via-emerald-500/50'
        } to-transparent`} />

        {/* Logo & status badge */}
        <div className="flex items-center gap-2.5 mb-6">
          <img src={logoSmartParking} alt="Smart Parking" className="w-7 h-7 object-contain" />
          <span className={`px-3 py-1 rounded-lg text-[11px] font-mono font-semibold tracking-wider uppercase border ${
            errorMsg
              ? 'bg-rose-500/12 border-rose-500/30 text-rose-300'
              : 'bg-emerald-500/12 border-emerald-500/25 text-emerald-300'
          }`}>
            {errorMsg ? 'Alokasi Gagal' : (slot ? 'Slot Parkir Ditemukan' : 'Mencari Slot Terdekat...')}
          </span>
        </div>

        {/* Kode identitas slot parkir utama */}
        {errorMsg ? (
          <div className="py-5 flex flex-col items-center gap-3.5">
            <div className="w-16 h-16 rounded-xl bg-rose-500/12 border border-rose-500/30 flex items-center justify-center">
              <AlertCircleIcon className="w-8 h-8 text-rose-400" />
            </div>
            <h1 className="text-2xl font-semibold tracking-tight text-rose-300">
              {errorMsg}
            </h1>
          </div>
        ) : (
          <div className="flex flex-col items-center my-1">
            <span className="text-[11px] font-mono font-semibold uppercase tracking-[0.22em] text-slate-400 mb-2.5">
              Slot Parkir Anda
            </span>
            <div className="px-9 py-4 rounded-2xl bg-emerald-500/[0.08] border border-emerald-500/30 mb-3">
              <h1 className="font-mono text-6xl sm:text-7xl leading-none font-bold tracking-tight text-emerald-400 tabular-nums">
                {slot ? slot.idSlot.replace(/^M(\d+)/, 'B$1') : '...'}
              </h1>
            </div>
          </div>
        )}

        {/* Lencana penanda khusus apabila alokasi dipicu secara otomatis oleh Push Button fisik Diorama ESP32 */}
        {fromIotButton && !errorMsg && (
          <div className="mb-3 inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg bg-sky-500/12 border border-sky-500/25 text-sky-200 text-[11px] font-medium">
            <HandTapIcon className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <span>
              Dipicu Push Button Fisik Diorama{gate ? ` (Gate ${gate})` : ''} · Palang Terbuka
            </span>
          </div>
        )}

        {/* Lencana plat nomor kendaraan */}
        {slot && !errorMsg && (
          <div className="w-full mt-3 bg-[#0b1016] border border-white/[0.08] rounded-xl px-5 py-3.5 flex items-center justify-between">
            <div className="flex items-center gap-2 text-slate-400 text-xs font-medium uppercase tracking-wider">
              {jenisKendaraan === 'MOTOR' ? (
                <BikeIcon className="w-4 h-4 text-sky-400" />
              ) : (
                <CarIcon className="w-4 h-4 text-sky-400" />
              )}
              <span>Plat Terdeteksi</span>
            </div>
            <span className="font-mono text-base sm:text-lg font-semibold tracking-widest text-white">
              {platNomor}
            </span>
          </div>
        )}

        {/* Indikator progres persiapan peta rute A* */}
        {!errorMsg && (
          <div className="w-full mt-6 flex flex-col gap-2">
            <div className="flex items-center justify-center gap-2 text-slate-400 text-xs font-medium">
              <LoaderIcon className="w-3.5 h-3.5 text-emerald-400 animate-spin" />
              <span>
                {slot
                  ? (fromIotButton
                      ? 'Palang terbuka — menyiapkan denah rute & indikator LED...'
                      : 'Menyiapkan denah rute navigasi menuju slot...')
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
