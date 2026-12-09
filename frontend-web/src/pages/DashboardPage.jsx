// Import hook useState, useEffect, useCallback, dan useRef dari pustaka react untuk penanganan state lokal, referensi mutasi, dan lifecycle
import { useState, useEffect, useCallback, useRef } from 'react';
// Import komponen AppLayout sebagai kerangka tata letak halaman standar SPCT
import AppLayout from '../components/AppLayout';
// Import hook useLanguage dari konteks bahasa untuk internasionalisasi label dan teks
import { useLanguage } from '../context/LanguageContext';
// Import fungsi helper penerjemahan event IoT, log, arah gerbang, jenis kendaraan, dan status slot
import {
  translateLogEventType,
  translateLogDetail,
  translateVehicleType,
  translateGateDirection,
  translateSlotStatus,
} from '../i18n/i18nHelpers';

// Mendefinisikan konstanta alamat dasar server backend Spring Boot (port 8081)
const API_BASE = 'http://localhost:8081';

// Objek pemetaan kelas CSS untuk status masing-masing slot parkir
const SLOT_STYLES = {
  TERISI: 'bg-eco-success/20 border border-eco-success text-eco-success', // Gaya slot parkir terisi kendaraan
  DIPESAN: 'bg-warning-reserved/20 border border-warning-reserved text-warning-reserved', // Gaya slot parkir dalam perjalanan reservasi
  KOSONG: 'border border-outline border-dashed text-outline', // Gaya slot parkir kosong tersedia
  ANOMALI: 'bg-alert-anomaly/20 border-2 border-alert-anomaly text-alert-anomaly pulse-anomaly cursor-pointer hover:bg-alert-anomaly/30 group relative', // Gaya slot anomali peringatan
};

// Kunci penyimpanan sessionStorage peramban untuk mengingat tab jenis dan lantai denah yang dipilih
const KUNCI_STATUS_PETA = 'spct_peta_slot';

// Deklarasi fungsi pembantu bacaStatusPeta untuk membaca preferensi denah dari sessionStorage
function bacaStatusPeta() {
  const bawaan = { jenis: 'MOBIL', lantai: { MOBIL: 1, MOTOR: 1 } };
  try {
    const tersimpan = JSON.parse(sessionStorage.getItem(KUNCI_STATUS_PETA) || 'null');
    if (!tersimpan) return bawaan;
    return {
      jenis: tersimpan.jenis === 'MOTOR' ? 'MOTOR' : 'MOBIL',
      lantai: { ...bawaan.lantai, ...(tersimpan.lantai || {}) },
    };
  } catch {
    return bawaan;
  }
}

// Deklarasi fungsi komponen publik DashboardPage untuk pemantauan operasional lapangan
export default function DashboardPage() {
  // Mengambil fungsi penerjemah t dan kode bahasa aktif lang dari context LanguageContext
  const { t, lang } = useLanguage();
  // Inisialisasi state slots bertipe array kosong untuk menampung seluruh slot parkir
  const [slots, setSlots] = useState([]);
  // Inisialisasi state kameraList bertipe array kosong untuk menampung daftar perangkat kamera ANPR
  const [kameraList, setKameraList] = useState([]);
  // Inisialisasi state sensorList bertipe array kosong untuk menampung daftar sensor ultrasonik
  const [sensorList, setSensorList] = useState([]);
  // Inisialisasi state logs bertipe array kosong untuk menampung catatan log operasional IoT
  const [logs, setLogs] = useState([]);
  // Inisialisasi state isLoading bertipe boolean dengan nilai awal true
  const [isLoading, setIsLoading] = useState(true);

  // Inisialisasi state jenisAktif dengan jenis kendaraan tersimpan ('MOBIL' atau 'MOTOR')
  const [jenisAktif, setJenisAktif] = useState(() => bacaStatusPeta().jenis);
  // Inisialisasi state lantaiPerJenis untuk mengingat lantai aktif per jenis kendaraan
  const [lantaiPerJenis, setLantaiPerJenis] = useState(() => bacaStatusPeta().lantai);
  // Menghitung lantai aktif saat ini
  const lantaiAktif = lantaiPerJenis[jenisAktif] || 1;
  // Fungsi pembaruan lantai untuk jenis kendaraan yang sedang dipilih
  const setLantaiUntukJenis = (lt) => setLantaiPerJenis(prev => ({ ...prev, [jenisAktif]: lt }));

  // Hook useEffect untuk menyimpan preferensi jenis kendaraan dan lantai ke sessionStorage
  useEffect(() => {
    sessionStorage.setItem(KUNCI_STATUS_PETA, JSON.stringify({ jenis: jenisAktif, lantai: lantaiPerJenis }));
  }, [jenisAktif, lantaiPerJenis]);

  // Inisialisasi ref pencatat stempel waktu mutasi terakhir agar hasil polling lama tidak menimpa klik terbaru
  const lastMutationRef = useRef(0);

  // Deklarasi fungsi memoize fetchAll untuk mengambil data slot, kamera, sensor, dan log secara simultan
  const fetchAll = useCallback(async () => {
    const reqStarted = Date.now();
    try {
      // Mengirimkan permintaan HTTP GET paralel ke seluruh endpoint monitoring dan telemetri
      const [slotsRes, kameraRes, sensorRes, logsRes] = await Promise.all([
        fetch(`${API_BASE}/api/monitoring/slots`, { cache: 'no-store' }),
        fetch(`${API_BASE}/api/hardware/kamera`, { cache: 'no-store' }),
        fetch(`${API_BASE}/api/hardware/sensor`, { cache: 'no-store' }),
        fetch(`${API_BASE}/api/monitoring/log-iot`, { cache: 'no-store' }),
      ]);

      // Abaikan snapshot polling yang dimulai sebelum interaksi toggle terakhir selesai agar warna kartu stabil
      if (reqStarted < lastMutationRef.current) return;

      // Memperbarui state slots jika respons berhasil
      if (slotsRes.ok) setSlots(await slotsRes.json());
      // Memperbarui state kameraList jika respons berhasil
      if (kameraRes.ok) setKameraList(await kameraRes.json());
      // Memperbarui state sensorList jika respons berhasil
      if (sensorRes.ok) setSensorList(await sensorRes.json());
      // Memperbarui state logs jika respons berhasil
      if (logsRes.ok) setLogs(await logsRes.json());
    } catch {
      // Menangkap galat jika salah satu endpoint belum siap
    } finally {
      // Mematikan status loading
      setIsLoading(false);
    }
  }, []);

  // Hook useEffect untuk menjalankan polling otomatis setiap 1500 milidetik (1.5 detik)
  useEffect(() => {
    fetchAll();
    const interval = setInterval(fetchAll, 1500);
    return () => clearInterval(interval);
  }, [fetchAll]);

  // Menghitung jumlah total kapasitas slot parkir
  const totalSlot = slots.length || 0;
  // Menghitung jumlah slot dengan status TERISI
  const slotTerisi = slots.filter(s => s.statusSlot === 'TERISI').length;
  // Menghitung jumlah slot dengan status KOSONG
  const slotKosong = slots.filter(s => s.statusSlot === 'KOSONG').length;
  // Menghitung jumlah slot dengan status DIPESAN
  const slotDipesan = slots.filter(s => s.statusSlot === 'DIPESAN').length;
  // Menghitung jumlah kamera dengan status operasional ON
  const kameraOnline = kameraList.filter(k => k.statusKamera?.toUpperCase() === 'ON').length;
  // Menghitung jumlah sensor dengan status operasional ON
  const sensorOnline = sensorList.filter(s => s.statusSensor?.toUpperCase() === 'ON').length;
  // Menghitung jumlah anomali yang berstatus BELUM_DITANGANI
  const logBelumDitangani = logs.filter(l => l.statusResolusi === 'BELUM_DITANGANI').length;

  // Fungsi pembantu untuk mencari status sensor berdasarkan ID slot
  const getSensorStatus = (idSlot) => {
    const sensor = sensorList.find(s => s.slotDipantau?.idSlot === idSlot);
    return sensor ? sensor.statusSensor?.toUpperCase() : null;
  };

  // Fungsi pembantu pengecekan apakah status hardware bernilai 'ON'
  const isOn = (status) => status?.toUpperCase() === 'ON';

  // Fungsi untuk mengubah status operasional kamera ANPR secara interaktif (Simulasi Online / Offline)
  const toggleKameraStatus = async (idKamera, currentStatus) => {
    const statusBaru = isOn(currentStatus) ? 'OFF' : 'ON';
    lastMutationRef.current = Date.now();
    // Pembaruan optimistik di tempat agar warna kartu langsung berubah tanpa menunggu siklus polling berikutnya
    setKameraList(prev => prev.map(k => (k.idKamera === idKamera ? { ...k, statusKamera: statusBaru } : k)));
    try {
      const res = await fetch(`${API_BASE}/api/hardware/kamera/${idKamera}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ statusKamera: statusBaru }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      // Sinkronkan ulang seluruh data panel setelah perubahan tersimpan
      fetchAll();
    } catch (err) {
      console.error('Gagal mengubah status kamera:', err);
      fetchAll();
    }
  };

  // Fungsi untuk mengubah status operasional sensor IoT secara interaktif (Simulasi Online / Offline)
  const toggleSensorStatus = async (idSensor, currentStatus) => {
    const statusBaru = isOn(currentStatus) ? 'OFF' : 'ON';
    lastMutationRef.current = Date.now();
    // Pembaruan optimistik di tempat agar warna kartu langsung beralih hijau <-> merah tanpa menambah/menggeser kartu
    setSensorList(prev => prev.map(s => (s.idSensor === idSensor ? { ...s, statusSensor: statusBaru } : s)));
    try {
      const res = await fetch(`${API_BASE}/api/hardware/sensor/${idSensor}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ statusSensor: statusBaru }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      // Sinkronkan ulang log dan status panel setelah perubahan tersimpan
      fetchAll();
    } catch (err) {
      console.error('Gagal mengubah status sensor:', err);
      fetchAll();
    }
  };

  // Fungsi penentu gaya visual kartu slot parkir berdasarkan status sensor, anomali, dan alokasi
  const getSlotStyle = (slot) => {
    // Jika sensor pemantau slot dalam kondisi OFF, kategorikan sebagai ANOMALI
    if (getSensorStatus(slot.idSlot) === 'OFF') return SLOT_STYLES.ANOMALI;

    // Periksa apakah terdapat log anomali kritis yang belum divalidasi pada slot tersebut
    const hasUnresolvedCriticalLog = logs.some(
      log => log.slotTerkait?.idSlot === slot.idSlot &&
        log.tingkatKeparahan === 'CRITICAL' &&
        log.statusResolusi !== 'SELESAI_DIVALIDASI'
    );
    if (hasUnresolvedCriticalLog) return SLOT_STYLES.ANOMALI;

    // Mengembalikan kelas visual sesuai status slot atau default KOSONG
    return SLOT_STYLES[slot.statusSlot] || SLOT_STYLES.KOSONG;
  };

  // Fungsi pembantu untuk mengambil jenis kendaraan slot
  const getJenisSlot = (slot) => (slot.jenisKendaraan || 'MOBIL').toUpperCase();

  // Membentuk daftar lantai yang tersedia secara dinamis dari data slot
  const daftarLantai = [...new Set(slots.map(s => s.lantai || 1))].sort((a, b) => a - b);
  const lantaiTersedia = daftarLantai.length > 0 ? daftarLantai : [1];
  const lantaiTerpilih = lantaiTersedia.includes(lantaiAktif) ? lantaiAktif : lantaiTersedia[0];

  // Fungsi perhitungan jumlah slot kosong per lantai dan jenis kendaraan
  const hitungKosong = (lantai, jenis) => slots.filter(
    s => (s.lantai || 1) === lantai && getJenisSlot(s) === jenis && s.statusSlot === 'KOSONG'
  ).length;

  // Memfilter dan mengurutkan slot yang terlihat pada lantai dan kategori kendaraan yang aktif
  const visibleSlots = slots
    .filter(s => (s.lantai || 1) === lantaiTerpilih && getJenisSlot(s) === jenisAktif)
    .sort((a, b) => a.idSlot.localeCompare(b.idSlot, undefined, { numeric: true, sensitivity: 'base' }));

  // Mengurutkan daftar kamera ANPR secara deterministik agar posisi kartu tidak berpindah saat diklik
  const sortedKameraList = [...kameraList].sort((a, b) => {
    if (a.posisiGerbang === b.posisiGerbang) {
      return (a.idKamera || '').localeCompare(b.idKamera || '', undefined, { numeric: true, sensitivity: 'base' });
    }
    return a.posisiGerbang === 'MASUK' ? -1 : 1;
  });

  // Mengumpulkan ID slot yang tampak lalu menyaring dan mengurutkan sensor dari B1-01 s.d. B1-16 secara rapi dan konsisten
  const visibleSlotIds = new Set(visibleSlots.map(s => s.idSlot));
  const visibleSensors = sensorList
    .filter(s => visibleSlotIds.has(s.slotDipantau?.idSlot))
    .sort((a, b) =>
      (a.slotDipantau?.idSlot || a.idSensor).localeCompare(
        b.slotDipantau?.idSlot || b.idSensor,
        undefined,
        { numeric: true, sensitivity: 'base' }
      )
    );

  // Definisi tab jenis kendaraan
  const TAB_JENIS = [
    { key: 'MOBIL', label: t('dash.car', 'Mobil'), icon: 'directions_car' },
    { key: 'MOTOR', label: t('dash.motorcycle', 'Motor'), icon: 'two_wheeler' },
  ];

  // Mengembalikan elemen antarmuka JSX dashboard operasional lapangan
  return (
    // Membungkus tampilan dengan kerangka AppLayout dan judul navigasi
    <AppLayout breadcrumb={t('topbar.fieldOps', 'Field Operations')}>
      {/* Definisi styling CSS kustom untuk animasi denyut anomali dan estetika tab */}
      <style>{`
        .pulse-anomaly { animation: pulse-red 2s infinite; }
        @keyframes pulse-red {
          0%   { box-shadow: 0 0 0 0 rgba(255,69,0,0.7); border-color: #FF4500; }
          70%  { box-shadow: 0 0 0 10px rgba(255,69,0,0); border-color: transparent; }
          100% { box-shadow: 0 0 0 0 rgba(255,69,0,0); border-color: #FF4500; }
        }

        .map-shell {
          --card-bg: #121212;
          --panel-bg: #090f13;
          --tab-hover: rgba(255,255,255,0.08);
          --tab-idle: #87929b;
          --tab-active: #dee3e8;
        }
        html.light-theme .map-shell {
          --card-bg: #ffffff;
          --panel-bg: #f8fafc;
          --tab-hover: rgba(15,23,42,0.07);
          --tab-idle: #64748b;
          --tab-active: #0f172a;
        }
        .slot-tabs {
          display: flex;
          align-items: flex-end;
          padding: 0 20px;
          position: relative;
          z-index: 1;
        }
        .slot-panel { position: relative; z-index: 0; }
        .slot-tab {
          position: relative;
          isolation: isolate;
          display: flex;
          align-items: center;
          gap: 8px;
          height: 40px;
          min-width: 168px;
          padding: 0 18px;
          margin-bottom: -1px;
          border: 1px solid transparent;
          border-bottom: 0;
          background: transparent;
          color: var(--tab-idle);
          font-size: 13px;
          cursor: pointer;
          border-radius: 12px 12px 0 0;
          transition: color .2s ease, border-color .2s ease;
        }
        .slot-tab:not(.active)::before {
          content: '';
          position: absolute;
          inset: 6px 2px;
          border-radius: 8px;
          background: transparent;
          transition: background .2s ease;
          z-index: -1;
        }
        .slot-tab:not(.active) { border-color: rgba(100,116,139,0.3); }
        .slot-tab:not(.active):hover { color: var(--tab-active); border-color: rgba(100,116,139,0.55); }
        .slot-tab:not(.active):hover::before { background: var(--tab-hover); }
        .slot-tab-count {
          margin-left: auto;
          font-size: 10px;
          opacity: .75;
        }
        .slot-tab.active {
          background: var(--panel-bg);
          color: var(--tab-active);
          border-color: rgba(100,116,139,0.5);
          border-bottom-color: var(--panel-bg);
          z-index: 2;
        }
        .slot-fade-in { animation: slot-fade .25s ease; }
        @keyframes slot-fade {
          from { opacity: 0; transform: translateY(4px); }
          to   { opacity: 1; transform: translateY(0); }
        }
      `}</style>

      {/* Wadah utama halaman dashboard lapangan */}
      <div className="p-6 flex flex-col gap-5 bg-background min-h-full">

        {/* Baris kartu metrik statistik ringkas */}
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
          {[
            { label: t('dash.totalSlots', 'Total Slot'), val: totalSlot, icon: 'local_parking', color: 'text-system-info' },
            { label: t('dash.occupied', 'Terisi'), val: slotTerisi, icon: 'directions_car', color: 'text-eco-success' },
            { label: t('dash.vacant', 'Kosong'), val: slotKosong, icon: 'check_circle', color: 'text-text-muted' },
            { label: t('dash.cameraOnline', 'Kamera Online'), val: `${kameraOnline}/4`, icon: 'videocam', color: 'text-[#7ad0ff]' },
            { label: t('dash.sensorOnline', 'Sensor Online'), val: `${sensorOnline}/${sensorList.length}`, icon: 'sensors', color: 'text-[#ffd700]' },
            { label: t('dash.activeAlerts', 'Alert Aktif'), val: logBelumDitangani, icon: 'warning', color: 'text-warning-reserved' },
          ].map(s => (
            <div key={s.label} className="dashboard-card bg-bg-primary rounded-xl border border-surface-variant p-4 flex flex-col gap-1">
              <div className="flex items-center gap-2">
                <span className={`material-symbols-outlined text-[18px] ${s.color}`}>{s.icon}</span>
                <span className="text-xs font-mono text-text-muted uppercase tracking-wider">{s.label}</span>
              </div>
              <span className={`text-2xl font-bold ${s.color}`}>{isLoading ? '...' : s.val}</span>
            </div>
          ))}
        </div>

        {/* Pembagian grid tata letak dashboard */}
        <div className="grid grid-cols-12 gap-4">

          {/* Kolom Kiri: Peta Real-Time Slot Parkir dan Status Perangkat Keras */}
          <div className="col-span-12 xl:col-span-8 flex flex-col gap-4">
            <div className="dashboard-card map-shell bg-bg-primary rounded-xl border border-surface-variant p-5 flex flex-col">

              {/* Judul dan legenda status slot */}
              <div className="flex justify-between items-center gap-4 flex-wrap mb-2">
                <h2 className="font-semibold text-xl text-on-surface flex items-center gap-2">
                  <span className="material-symbols-outlined text-primary">map</span>
                  {t('dash.slotMapTitle', 'Peta Slot Parkir — Real-time')}
                </h2>
                {/* Legenda warna status slot */}
                <div className="flex gap-4 text-xs font-mono">
                  <div className="flex items-center gap-1.5"><div className="w-2.5 h-2.5 bg-eco-success rounded-sm"></div>{t('dash.legendOccupied', 'Terisi')}</div>
                  <div className="flex items-center gap-1.5"><div className="w-2.5 h-2.5 bg-warning-reserved rounded-sm"></div>{t('dash.legendReserved', 'Dipesan')}</div>
                  <div className="flex items-center gap-1.5"><div className="w-2.5 h-2.5 border border-dashed border-outline rounded-sm"></div>{t('dash.legendVacant', 'Kosong')}</div>
                  <div className="flex items-center gap-1.5"><div className="w-2.5 h-2.5 bg-alert-anomaly rounded-sm"></div>{t('dash.legendAnomaly', 'Anomali / Periksa')}</div>
                </div>
              </div>

              {/* Baris pemilih kategori kendaraan dan lantai */}
              <div className="flex justify-between items-end">
                {/* Tab jenis kendaraan */}
                <div className="slot-tabs" role="tablist" aria-label={t('dash.car', 'Mobil')}>
                  {TAB_JENIS.map(tabJenis => {
                    const aktif = tabJenis.key === jenisAktif;
                    return (
                      <button
                        key={tabJenis.key}
                        id={`tab-jenis-${tabJenis.key.toLowerCase()}`}
                        type="button"
                        role="tab"
                        aria-selected={aktif}
                        onClick={() => setJenisAktif(tabJenis.key)}
                        className={`slot-tab ${aktif ? 'active' : ''}`}
                      >
                        <span className={`material-symbols-outlined text-[18px] ${aktif ? 'text-primary' : ''}`}>{tabJenis.icon}</span>
                        <span className="font-semibold">{tabJenis.label}</span>
                        <span className="slot-tab-count font-mono">{hitungKosong(lantaiTerpilih, tabJenis.key)} {t('dash.vacantSuffix', 'kosong')}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Panel tombol pemilih lantai */}
                <div id="panel-lantai" className="floor-panel inline-flex items-center gap-1 p-1 pb-[5px] rounded-t-lg border border-b-0 border-surface-variant bg-surface-container-lowest" role="tablist" aria-label={t('dash.floor', 'Lantai')}>
                  <span className="material-symbols-outlined text-[18px] text-text-muted px-1.5">layers</span>
                  {lantaiTersedia.map(lt => {
                    const aktif = lt === lantaiTerpilih;
                    return (
                      <button
                        key={lt}
                        id={`btn-lantai-${lt}`}
                        type="button"
                        role="tab"
                        aria-selected={aktif}
                        onClick={() => setLantaiUntukJenis(lt)}
                        className={`floor-btn px-3 py-1.5 rounded-md text-xs font-semibold font-mono border transition-all duration-200 ${aktif
                          ? 'bg-primary/15 text-primary border-primary/40 shadow-[0_0_10px_rgba(143,214,255,0.15)]'
                          : 'border-transparent text-text-muted hover:text-on-surface hover:bg-surface-variant/40'
                          }`}
                      >
                        {t('dash.floor', 'Lantai')} {lt}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Panel denah kotak slot parkir */}
              <div className="slot-panel bg-surface-container-lowest rounded-lg border border-surface-variant p-4 relative overflow-hidden">
                <div className="absolute inset-0 bg-[linear-gradient(rgba(255,255,255,0.03)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.03)_1px,transparent_1px)] bg-[size:20px_20px] pointer-events-none opacity-30"></div>

                {/* Tampilan kondisi loading atau data denah slot */}
                {isLoading ? (
                  <div className="py-12 text-center text-text-muted font-mono text-xs">
                    <span className="material-symbols-outlined animate-spin text-[32px] mb-2 block">progress_activity</span>
                    {t('dash.loading', 'Memuat data slot dari server...')}
                  </div>
                ) : slots.length === 0 ? (
                  <div className="py-12 text-center text-text-muted font-mono text-xs">
                    {t('dash.noSlots', 'Tidak ada data slot parkir.')}
                  </div>
                ) : visibleSlots.length === 0 ? (
                  <div className="py-12 text-center text-text-muted font-mono text-xs">
                    {t('dash.noVehicleSlot', 'Belum ada slot {jenis} di {lantai}.')
                      .replace('{jenis}', translateVehicleType(jenisAktif, lang).toLowerCase())
                      .replace('{lantai}', `${t('dash.floor', 'Lantai')} ${lantaiTerpilih}`)}
                  </div>
                ) : (
                  <div className="relative z-10 flex flex-col gap-4" key={`${lantaiTerpilih}-${jenisAktif}`}>
                    <div className="slot-fade-in">
                      <div className="text-xs font-mono text-outline-variant text-center border-y border-surface-variant py-1 mb-3 uppercase tracking-widest">
                        {t('dash.floor', 'Lantai')} {lantaiTerpilih} — {translateVehicleType(jenisAktif, lang)}
                      </div>
                      {/* Grid representasi kotak slot parkir */}
                      <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${Math.max(1, Math.min(visibleSlots.length, 8))}, minmax(0, 1fr))` }}>
                        {visibleSlots.map(slot => {
                          const styleClass = getSlotStyle(slot);
                          const isAnomali = styleClass === SLOT_STYLES.ANOMALI;
                          const isSensorOff = getSensorStatus(slot.idSlot) === 'OFF';
                          return (
                            <div
                              key={slot.idSlot}
                              title={`${slot.idSlot.replace(/^M(\d+)/, 'B$1')} — ${isSensorOff ? 'SENSOR OFFLINE' : translateSlotStatus(slot.statusSlot, lang)}${slot.kendaraanAktif ? ` | ${slot.kendaraanAktif.platNomor}` : ''}`}
                              className={`group h-10 rounded flex items-center justify-center font-mono text-xs relative ${styleClass}`}
                            >
                              {/* Menampilkan kode slot motor dengan awalan B (misal M1-01 -> B1-01) */}
                              {slot.idSlot.replace(/^M(\d+)/, 'B$1')}
                              {/* Indikator berdenyut jika sensor IoT slot sedang offline */}
                              {isSensorOff && (
                                <span className="absolute -top-1 -right-1 flex h-2.5 w-2.5">
                                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
                                  <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-red-600 border border-black"></span>
                                </span>
                              )}
                              {/* Kotak tooltip detail anomali saat hover */}
                              {isAnomali && (
                                <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 w-52 bg-surface-container-high border border-alert-anomaly p-3 rounded shadow-lg hidden group-hover:block z-50 text-left">
                                  <p className="text-xs text-alert-anomaly font-bold mb-1">
                                    {isSensorOff ? t('dash.sensorOfflineTitle', '⚠️ SENSOR IOT OFFLINE') : t('dash.slotAnomalyTitle', 'ANOMALI SLOT')}
                                  </p>
                                  <p className="text-xs text-on-surface-variant font-mono">Slot: {slot.idSlot.replace(/^M(\d+)/, 'B$1')}</p>
                                  {isSensorOff ? (
                                    <p className="text-[11px] text-red-300 mt-1">{t('dash.sensorOfflineDesc', 'Sensor mati. Sistem otomatis melewati slot ini dari alokasi kendaraan.')}</p>
                                  ) : slot.kendaraanAktif ? (
                                    <p className="text-xs text-on-surface-variant font-mono">{t('dash.plateLabel', 'Plat')}: {slot.kendaraanAktif.platNomor}</p>
                                  ) : null}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Bagian status perangkat keras: Kamera ANPR dan Sensor IoT */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">

              {/* Status Kamera ANPR (Dapat diklik untuk simulasi toggle Online/Offline) */}
              <div className="dashboard-card bg-bg-primary rounded-xl border border-surface-variant p-4">
                <div className="flex justify-between items-center flex-wrap gap-2 mb-3 border-b border-surface-variant pb-2">
                  <h3 className="font-semibold text-sm text-on-surface flex items-center gap-2">
                    <span className="material-symbols-outlined text-[#7ad0ff] text-[18px]">videocam</span>
                    {t('dash.anprStatus', 'Status Kamera ANPR')} (4 {t('dash.unitSuffix', 'Unit')})
                  </h3>
                  <span className="inline-flex items-center text-[10px] text-primary font-mono font-semibold uppercase tracking-wide bg-primary/10 border border-primary/30 px-2.5 py-1 rounded-full shrink-0">
                    {t('dash.clickCardSim', 'Klik kartu untuk uji simulasi')}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {sortedKameraList.map(k => {
                    const kOn = isOn(k.statusKamera);
                    return (
                      <button
                        type="button"
                        key={k.idKamera}
                        onClick={() => toggleKameraStatus(k.idKamera, k.statusKamera)}
                        title={lang === 'en' ? `Click to toggle camera ${k.idKamera} status (Current: ${kOn ? 'ONLINE' : 'OFFLINE'})` : `Klik untuk ubah status kamera ${k.idKamera} (Saat ini: ${kOn ? 'ONLINE' : 'OFFLINE'})`}
                        className={`w-full flex items-center justify-between rounded-lg px-3 py-2 border text-xs font-mono transition-colors duration-200 cursor-pointer text-left ${kOn
                          ? 'bg-eco-success/10 border-eco-success/30 hover:border-eco-success/60'
                          : 'bg-red-950/50 border-red-500/80 shadow-[0_0_10px_rgba(239,68,68,0.3)] hover:border-red-400'
                          }`}
                      >
                        <div className="flex items-center gap-1.5">
                          <div className={`w-2 h-2 rounded-full flex-shrink-0 ${kOn ? 'bg-eco-success animate-pulse' : 'bg-red-500 shadow-[0_0_6px_rgba(239,68,68,0.8)]'}`} />
                          <span className={`font-bold ${kOn ? 'text-eco-success' : 'text-red-400'}`}>{k.idKamera}</span>
                        </div>
                        <span className={`min-w-[34px] text-center font-bold text-[10px] px-1.5 py-0.5 rounded border ${kOn
                          ? 'text-eco-success border-eco-success/40 bg-eco-success/10'
                          : 'text-red-300 border-red-500 bg-red-900/60'
                          }`}>
                          {kOn ? 'ON' : 'OFF'}
                        </span>
                      </button>
                    );
                  })}
                  {kameraList.length === 0 && !isLoading && (
                    <p className="col-span-2 text-xs text-text-muted text-center font-mono py-4">{t('dash.loadingCamera', 'Memuat data kamera...')}</p>
                  )}
                </div>
              </div>

              {/* Status Sensor IoT (Grid rapi 8 kolom sejajar, klik langsung mengubah warna hijau <-> merah di kartu yang sama) */}
              <div className="dashboard-card bg-bg-primary rounded-xl border border-surface-variant p-4">
                <div className="flex justify-between items-center flex-wrap gap-2 mb-3 border-b border-surface-variant pb-2">
                  <h3 className="font-semibold text-sm text-on-surface flex items-center gap-2">
                    <span className="material-symbols-outlined text-[#ffd700] text-[18px]">sensors</span>
                    {t('dash.sensorIotStatus', 'Status Sensor IoT')} — {t('dash.floor', 'Lantai')} {lantaiTerpilih} · {jenisAktif === 'MOBIL' ? t('dash.car', 'Mobil') : t('dash.motorcycle', 'Motor')}
                  </h3>
                  <span className="inline-flex items-center text-[10px] text-primary font-mono font-semibold uppercase tracking-wide bg-primary/10 border border-primary/30 px-2.5 py-1 rounded-full shrink-0">
                    {t('dash.clickNodeSim', 'Klik node untuk uji simulasi')}
                  </span>
                </div>
                <div className="grid grid-cols-4 sm:grid-cols-8 gap-2 w-full">
                  {visibleSensors.map(s => {
                    const sOn = isOn(s.statusSensor);
                    // Menghilangkan prefix 'SNS-' dan mengubah kode lantai motor dari M menjadi B (M1-01 -> B1-01, dst.)
                    const labelSensor = s.idSensor.replace('SNS-', '').replace(/^M(\d+)/, 'B$1');
                    return (
                      <button
                        type="button"
                        key={s.idSensor}
                        onClick={() => toggleSensorStatus(s.idSensor, s.statusSensor)}
                        title={lang === 'en' ? `Click to toggle sensor ${labelSensor} status (${sOn ? 'ONLINE' : 'OFFLINE'})` : `Klik untuk ubah status sensor ${labelSensor} (${sOn ? 'ONLINE' : 'OFFLINE'})`}
                        className={`w-full h-9 rounded border font-mono text-xs flex items-center justify-center transition-colors duration-200 cursor-pointer ${sOn
                          ? 'bg-eco-success/10 border-eco-success/35 text-eco-success hover:bg-eco-success/20 hover:border-eco-success/60'
                          : 'bg-red-950/60 border-red-500 text-red-400 shadow-[0_0_8px_rgba(239,68,68,0.35)] hover:bg-red-950/80 hover:border-red-400 font-bold'
                          }`}
                      >
                        {labelSensor}
                      </button>
                    );
                  })}
                  {sensorList.length === 0 && !isLoading && (
                    <p className="col-span-4 sm:col-span-8 text-xs text-text-muted text-center font-mono py-4 w-full">{t('dash.loadingSensor', 'Memuat data sensor...')}</p>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Kolom Kanan: Panel Active Alerts dan Live Gate Monitor */}
          <div className="col-span-12 xl:col-span-4 flex flex-col gap-4">

            {/* Panel Active Alerts */}
            <div className="dashboard-card bg-bg-primary rounded-xl border border-surface-variant p-5 flex flex-col flex-1">
              <div className="flex justify-between items-center mb-4 border-b border-surface-variant pb-3">
                <h2 className="font-semibold text-lg text-on-surface flex items-center gap-2">
                  <span className="material-symbols-outlined text-warning-reserved">warning</span>
                  {t('dash.activeAlertsTitle', 'Active Alerts')}
                </h2>
                <span className="bg-warning-reserved/20 text-warning-reserved border border-warning-reserved/50 px-2 py-0.5 rounded text-xs font-bold">
                  {logBelumDitangani} {t('dash.alertsCount', 'Alerts')}
                </span>
              </div>
              <div className="flex flex-col gap-3 overflow-y-auto pr-1 max-h-72">
                {isLoading ? (
                  <p className="text-xs text-text-muted font-mono text-center py-6">{t('dash.loadingLogs', 'Memuat log...')}</p>
                ) : logs.length === 0 ? (
                  <div className="text-center py-8">
                    <span className="material-symbols-outlined text-[40px] text-eco-success opacity-50 block mb-2">check_circle</span>
                    <p className="text-xs text-text-muted font-mono">{t('dash.noActiveAnomaly', 'Tidak ada anomali aktif.')}</p>
                  </div>
                ) : (
                  logs.slice(0, 10).map(log => {
                    const resolved = log.statusResolusi === 'SELESAI_DIVALIDASI';
                    return (
                      <div
                        key={log.idLog}
                        className={`border-l-4 p-3 rounded shadow-sm transition-colors ${resolved
                          ? 'bg-surface-container border-outline-variant opacity-60'
                          : log.tingkatKeparahan === 'CRITICAL' ? 'bg-surface-container border-alert-anomaly' : 'bg-surface-container border-warning-reserved'
                          }`}
                      >
                        <div className="flex justify-between items-start mb-1">
                          <span className={`font-mono text-sm font-bold ${resolved ? 'text-on-surface-variant line-through' : (log.tingkatKeparahan === 'CRITICAL' ? 'text-alert-anomaly' : 'text-warning-reserved')}`}>
                            {/* Menampilkan kode slot motor berawalan B pada active alerts */}
                            {(log.slotTerkait?.idSlot || '-').replace(/^M(\d+)/, 'B$1')} — {translateLogEventType(log.jenisKejadian, lang)}
                          </span>
                          <span className="text-xs text-on-surface-variant font-mono">
                            {new Date(log.waktuKejadian).toLocaleTimeString('id-ID')}
                          </span>
                        </div>
                        <p className="text-xs text-on-surface">{translateLogDetail(log.catatanDetail, lang)}</p>

                        <div className="flex items-center justify-between mt-2">
                          <span className={`inline-block text-[10px] font-mono px-2 py-0.5 rounded border ${log.tingkatKeparahan === 'CRITICAL' ? 'text-red-400 border-red-700/40' : log.tingkatKeparahan === 'WARNING' ? 'text-[#ffd700] border-yellow-700/40' : 'text-[#5d8099] border-outline-variant'}`}>
                            {log.tingkatKeparahan}
                          </span>
                          {(!resolved && log.tingkatKeparahan !== 'INFO') && (
                            <button
                              onClick={() => window.location.href = '/anomaly-logs'}
                              className="px-3 py-1 bg-primary text-on-primary text-xs font-semibold rounded hover:bg-primary/90 transition-colors"
                            >
                              {t('dash.handleAnomaly', 'Tangani')}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Panel Mini Live Gate Monitor */}
            <div className="dashboard-card bg-bg-primary rounded-xl border border-surface-variant p-5 flex flex-col">
              <h2 className="font-semibold text-lg text-on-surface flex items-center gap-2 mb-3">
                <span className="material-symbols-outlined text-primary">videocam</span>
                {t('dash.liveGateMonitor', 'Live Gate Monitor')}
              </h2>
              <div className="grid grid-cols-2 gap-3">
                {sortedKameraList.length > 0 ? sortedKameraList.map(cam => {
                  const camOn = isOn(cam.statusKamera);
                  return (
                    <div key={cam.idKamera} className={`relative bg-surface-container-lowest rounded overflow-hidden border aspect-video flex flex-col group transition-all duration-500 ${camOn ? 'border-surface-variant' : 'border-red-700/50 shadow-[0_0_12px_rgba(239,68,68,0.2)]'
                      }`}>
                      <div className="absolute inset-0 bg-gradient-to-br from-[#1a2830] via-[#0e1418] to-[#1a1f24] flex items-center justify-center">
                        {!camOn
                          ? <span className="material-symbols-outlined text-[40px] text-red-800 opacity-50">videocam_off</span>
                          : <span className="material-symbols-outlined text-[40px] text-surface-variant opacity-30 group-hover:opacity-50 transition-opacity">local_parking</span>
                        }
                      </div>
                      {!camOn && (
                        <div className="absolute inset-0 bg-red-950/20 pointer-events-none z-0" />
                      )}
                      {/* HUD Atas Kamera Mini */}
                      <div className="absolute top-2 left-2 flex items-center gap-1.5 z-10">
                        <div className={`w-1.5 h-1.5 rounded-full ${camOn ? 'bg-eco-success animate-pulse' : 'bg-red-500 animate-pulse'}`}></div>
                        <span className={`font-mono text-[9px] bg-black/60 px-1.5 py-0.5 rounded backdrop-blur-sm border ${camOn ? 'text-white border-outline-variant/30' : 'text-red-300 border-red-700/40'
                          }`}>
                          {cam.idKamera}
                        </span>
                      </div>
                      {/* HUD Bawah Kamera Mini */}
                      <div className={`absolute bottom-0 left-0 right-0 backdrop-blur-md p-2 border-t flex justify-between items-center z-10 ${camOn ? 'bg-black/80 border-primary/30' : 'bg-red-950/80 border-red-700/50'
                        }`}>
                        <div className="font-mono">
                          <span className={`text-[9px] block leading-none mb-0.5 uppercase ${camOn ? 'text-outline' : 'text-red-400'}`}>
                            {translateGateDirection(cam.posisiGerbang, lang)} — {translateVehicleType(cam.tipeKendaraan, lang)}
                          </span>
                        </div>
                        <span className={`text-[9px] font-bold border px-1.5 py-0.5 rounded leading-none ${camOn
                          ? 'text-eco-success border-eco-success bg-eco-success/10'
                          : 'text-red-300 border-red-600/60 bg-red-900/40'
                          }`}>
                          {camOn ? 'ON' : 'OFF'}
                        </span>
                      </div>
                    </div>
                  );
                }) : (
                  (lang === 'en'
                    ? ['Entry-Car', 'Entry-Motorcycle', 'Exit-Car', 'Exit-Motorcycle']
                    : ['Entry-Mobil', 'Entry-Motor', 'Exit-Mobil', 'Exit-Motor']
                  ).map(name => (
                    <div key={name} className="relative bg-surface-container-lowest rounded overflow-hidden border border-surface-variant aspect-video flex items-center justify-center">
                      <span className="text-[9px] font-mono text-text-muted">{name}</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </AppLayout>
  );
}
