// Import hook useState, useEffect, useCallback, dan useRef dari pustaka react untuk penanganan state lokal, referensi mutasi, dan lifecycle
import { useState, useEffect, useCallback, useRef } from 'react';
// Import pustaka qrcode untuk menghasilkan QR Code pairing kamera browser HP secara instan
import QRCode from 'qrcode';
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

// Mendefinisikan alamat dasar backend Spring Boot (otomatis pakai proxy Vite '/api' saat berjalan di HTTPS/LAN agar bebas mixed-content)
const API_BASE =
  typeof window !== 'undefined' && window.location.protocol === 'https:'
    ? ''
    : 'http://localhost:8081';
const SLOT_CAM_API = API_BASE;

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
  // Inisialisasi state selectedSlotId untuk menyimpan ID slot yang diklik agar pop-up kamera pemantau terbuka
  const [selectedSlotId, setSelectedSlotId] = useState(null);
  // Inisialisasi state status koneksi siaran langsung kamera Edge ALPR untuk Monitor Gerbang Langsung & modal slot
  const [slotCamAlprStatus, setSlotCamAlprStatus] = useState({ online: false, streamUrl: null, state: 'OFFLINE', activeCameraId: null });
  // Inisialisasi state penanda galat stream MJPEG dan versi cache-buster untuk muat ulang feed kamera
  const [slotCamStreamError, setSlotCamStreamError] = useState(false);
  const [slotCamStreamVersion, setSlotCamStreamVersion] = useState(1);
  // State galat stream & versi khusus panel Live Gate Monitor di kolom kanan dashboard
  const [gateStreamErrors, setGateStreamErrors] = useState({});
  const [gateStreamVersion, setGateStreamVersion] = useState(1);
  const prevDashboardAlprOnlineRef = useRef(false);
  const gateFeedMode = (typeof window !== 'undefined' && localStorage.getItem('spct_gate_feed_mode')) || 'ACTIVE';
  // Inisialisasi state mode webcam perangkat lokal beserta pesan galat apabila izin kamera ditolak
  const [useLocalWebcam, setUseLocalWebcam] = useState(false);
  const [webcamError, setWebcamError] = useState('');
  // State kamera HP (Opsi 2: langsung dari browser HP via relay Spring Boot + DB bersama)
  const [phoneCamStatus, setPhoneCamStatus] = useState({ online: false, lanIp: '', lanIps: [] });
  const [phoneCamStreamError, setPhoneCamStreamError] = useState(false);
  const [showPhoneConnectBox, setShowPhoneConnectBox] = useState(false);
  const [phoneQrDataUrl, setPhoneQrDataUrl] = useState('');
  const [copiedPhoneUrl, setCopiedPhoneUrl] = useState(false);
  const [activePhoneSlots, setActivePhoneSlots] = useState([]);
  const [customPhoneHost, setCustomPhoneHost] = useState(() => localStorage.getItem('spct_phone_cam_host') || '');
  const prevPhoneOnlineRef = useRef(false);
  // Inisialisasi state jam waktu nyata untuk tampilan HUD CCTV di dalam pop-up kamera pemantau
  const [camClock, setCamClock] = useState(() => new Date().toLocaleTimeString('id-ID'));
  // Referensi elemen video dan objek MediaStream webcam agar kamera perangkat otomatis dimatikan saat pop-up ditutup
  const webcamVideoRef = useRef(null);
  const webcamStreamRef = useRef(null);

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
      // Cek daftar slot yang sedang terhubung dengan kamera HP aktif (opsional, non-blocking)
      try {
        const activePhoneRes = await fetch(`${SLOT_CAM_API}/api/slot-camera/active`, { cache: 'no-store' });
        if (activePhoneRes.ok) {
          const activeData = await activePhoneRes.json();
          if (Array.isArray(activeData.activeSlots)) {
            setActivePhoneSlots(activeData.activeSlots);
          }
        }
      } catch {
        // Abaikan jika backend belum di-restart dengan endpoint slot-camera
      }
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

  // Fungsi pembantu untuk menghentikan seluruh track webcam lokal secara bersih
  const stopLocalWebcam = useCallback(() => {
    if (webcamStreamRef.current) {
      webcamStreamRef.current.getTracks().forEach(track => track.stop());
      webcamStreamRef.current = null;
    }
    if (webcamVideoRef.current) {
      webcamVideoRef.current.srcObject = null;
    }
    setUseLocalWebcam(false);
  }, []);

  // Fungsi untuk membuka pop-up kamera pemantau untuk slot parkir tertentu
  const openSlotCameraModal = (idSlot) => {
    setWebcamError('');
    setSlotCamStreamError(false);
    setPhoneCamStreamError(false);
    setShowPhoneConnectBox(false);
    setCopiedPhoneUrl(false);
    prevPhoneOnlineRef.current = false;
    setSlotCamStreamVersion(v => v + 1);
    setSelectedSlotId(idSlot);
  };

  // Fungsi untuk menutup pop-up kamera pemantau sekaligus mematikan webcam lokal bila aktif
  const closeSlotCameraModal = useCallback(() => {
    stopLocalWebcam();
    setWebcamError('');
    setShowPhoneConnectBox(false);
    setSelectedSlotId(null);
  }, [stopLocalWebcam]);

  // Fungsi untuk mengaktifkan atau mematikan kamera webcam perangkat di dalam pop-up pemantau slot
  const toggleLocalWebcam = async () => {
    if (useLocalWebcam) {
      stopLocalWebcam();
      setWebcamError('');
      return;
    }
    setWebcamError('');
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setWebcamError(lang === 'en' ? 'Camera API is not supported by this browser.' : 'Peramban ini tidak mendukung akses kamera webcam.');
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
      webcamStreamRef.current = stream;
      setUseLocalWebcam(true);
    } catch {
      setWebcamError(lang === 'en' ? 'Unable to access webcam. Check camera permission.' : 'Gagal mengakses webcam. Pastikan izin kamera diaktifkan dan tidak dipakai aplikasi lain.');
    }
  };

  // Menyambungkan objek MediaStream ke elemen <video> setelah state useLocalWebcam aktif
  useEffect(() => {
    if (useLocalWebcam && webcamVideoRef.current && webcamStreamRef.current) {
      webcamVideoRef.current.srcObject = webcamStreamRef.current;
    }
  }, [useLocalWebcam, selectedSlotId]);

  // Mematikan webcam otomatis jika komponen DashboardPage di-unmount
  useEffect(() => {
    return () => {
      if (webcamStreamRef.current) {
        webcamStreamRef.current.getTracks().forEach(track => track.stop());
      }
    };
  }, []);

  // Polling kontinu status layanan live stream kamera Edge ALPR agar panel Monitor Gerbang Langsung & modal slot selalu live
  useEffect(() => {
    const fetchAlprCameraStatus = async () => {
      try {
        const savedLaptopUrl = localStorage.getItem('spct_laptop_url') || '';
        const query = savedLaptopUrl.trim() ? `?laptopUrl=${encodeURIComponent(savedLaptopUrl.trim())}` : '';
        const res = await fetch(`${API_BASE}/api/gate/alpr-status${query}`, { cache: 'no-store' });
        if (res.ok) {
          const data = await res.json();
          const nowOnline = Boolean(data.online);
          if (nowOnline && !prevDashboardAlprOnlineRef.current) {
            setGateStreamErrors({});
            setSlotCamStreamError(false);
            setGateStreamVersion(v => v + 1);
            setSlotCamStreamVersion(v => v + 1);
          }
          prevDashboardAlprOnlineRef.current = nowOnline;
          setSlotCamAlprStatus(data);
        }
      } catch {
        prevDashboardAlprOnlineRef.current = false;
        setSlotCamAlprStatus({ online: false, streamUrl: null, state: 'OFFLINE', activeCameraId: null });
      }
    };

    fetchAlprCameraStatus();
    const alprTimer = setInterval(fetchAlprCameraStatus, 3000);
    return () => clearInterval(alprTimer);
  }, []);

  // Polling status kamera HP dan memperbarui jam HUD setiap detik selama pop-up slot terbuka
  useEffect(() => {
    if (!selectedSlotId) return;

    const fetchPhoneCameraStatus = async () => {
      try {
        const res = await fetch(`${SLOT_CAM_API}/api/slot-camera/${encodeURIComponent(selectedSlotId)}/status`, { cache: 'no-store' });
        if (res.ok) {
          const data = await res.json();
          const nowOnline = Boolean(data.online);
          if (nowOnline && !prevPhoneOnlineRef.current) {
            setPhoneCamStreamError(false);
            setSlotCamStreamVersion(v => v + 1);
            setShowPhoneConnectBox(false);
          }
          prevPhoneOnlineRef.current = nowOnline;
          setPhoneCamStatus({
            online: nowOnline,
            lanIp: data.lanIp || '',
            lanIps: Array.isArray(data.lanIps) ? data.lanIps : (data.lanIp ? [data.lanIp] : []),
          });
        }
      } catch {
        prevPhoneOnlineRef.current = false;
        setPhoneCamStatus(prev => ({ ...prev, online: false }));
      }
    };

    fetchPhoneCameraStatus();
    const phoneTimer = setInterval(fetchPhoneCameraStatus, 2000);
    const clockTimer = setInterval(() => setCamClock(new Date().toLocaleTimeString('id-ID')), 1000);
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') closeSlotCameraModal();
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      clearInterval(phoneTimer);
      clearInterval(clockTimer);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [selectedSlotId, closeSlotCameraModal]);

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

  // Mengambil objek slot dan sensor terkini untuk slot yang sedang dipantau pada pop-up kamera
  const selectedSlot = selectedSlotId ? slots.find(s => s.idSlot === selectedSlotId) || null : null;
  const selectedSlotSensor = selectedSlot
    ? sensorList.find(s => s.slotDipantau?.idSlot === selectedSlot.idSlot) || null
    : null;
  const selectedSlotDisplayCode = selectedSlot ? selectedSlot.idSlot.replace(/^M(\d+)/, 'B$1') : '';
  const isSelectedSlotSensorOff = selectedSlot ? getSensorStatus(selectedSlot.idSlot) === 'OFF' : false;
  const isSelectedPhoneCamLive = Boolean(selectedSlot && !useLocalWebcam && phoneCamStatus.online && !phoneCamStreamError);
  const selectedPhoneFeedUrl = isSelectedPhoneCamLive
    ? `${SLOT_CAM_API}/api/slot-camera/${encodeURIComponent(selectedSlot.idSlot)}/stream?v=${slotCamStreamVersion}`
    : null;
  const isSelectedAlprLive = Boolean(selectedSlot && !useLocalWebcam && !isSelectedPhoneCamLive && slotCamAlprStatus?.online && slotCamAlprStatus?.streamUrl && !slotCamStreamError);
  const selectedAlprFeedUrl = isSelectedAlprLive
    ? `${slotCamAlprStatus.streamUrl}?cam=${encodeURIComponent(`CCTV-${selectedSlotDisplayCode}`)}&v=${slotCamStreamVersion}`
    : null;

  // URL HTTPS untuk dibuka di browser HP (otomatis memakai IP Wi-Fi LAN laptop dari backend, bisa disesuaikan bila ada >1 adapter)
  const detectedHost = phoneCamStatus.lanIp && phoneCamStatus.lanIp !== '127.0.0.1'
    ? phoneCamStatus.lanIp
    : (typeof window !== 'undefined' ? window.location.hostname : 'localhost');
  const phoneConnectHost = customPhoneHost.trim() || detectedHost;
  const phoneConnectPort = typeof window !== 'undefined' && window.location.port ? `:${window.location.port}` : ':5173';
  const phoneConnectUrl = selectedSlot
    ? `https://${phoneConnectHost}${phoneConnectPort}/cam-hp?slot=${encodeURIComponent(selectedSlot.idSlot)}`
    : '';

  // Membuat gambar QR Code setiap kali panel Hubungkan Kamera HP dibuka
  useEffect(() => {
    if (!showPhoneConnectBox || !phoneConnectUrl) return;
    let cancelled = false;
    QRCode.toDataURL(phoneConnectUrl, { width: 168, margin: 1 })
      .then((url) => {
        if (!cancelled) setPhoneQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setPhoneQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [showPhoneConnectBox, phoneConnectUrl]);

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
        @keyframes cctv-scan {
          0%   { transform: translateY(-100%); }
          100% { transform: translateY(600%); }
        }
        .cctv-scan-line { animation: cctv-scan 3.2s linear infinite; }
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
                            <button
                              type="button"
                              key={slot.idSlot}
                              onClick={() => openSlotCameraModal(slot.idSlot)}
                              title={`${slot.idSlot.replace(/^M(\d+)/, 'B$1')} — ${isSensorOff ? 'SENSOR OFFLINE' : translateSlotStatus(slot.statusSlot, lang)}${slot.kendaraanAktif ? ` | ${slot.kendaraanAktif.platNomor}` : ''} (${lang === 'en' ? 'Click to open monitoring camera' : 'Klik untuk buka kamera pemantau'})`}
                              className={`group h-10 rounded flex items-center justify-center font-mono text-xs relative cursor-pointer transition-all duration-150 hover:scale-[1.04] hover:ring-2 hover:ring-primary/50 focus:outline-none focus:ring-2 focus:ring-primary ${styleClass}`}
                            >
                              {/* Menampilkan kode slot motor dengan awalan B (misal M1-01 -> B1-01) */}
                              {slot.idSlot.replace(/^M(\d+)/, 'B$1')}
                              {/* Indikator kamera HP aktif bila slot ini sedang dipantau langsung lewat HP */}
                              {!isSensorOff && activePhoneSlots.includes(slot.idSlot.toUpperCase()) && (
                                <span
                                  title={lang === 'en' ? 'Phone camera live' : 'Kamera HP aktif'}
                                  className="absolute -top-1 -right-1 flex h-2.5 w-2.5"
                                >
                                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                                  <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500 border border-black"></span>
                                </span>
                              )}
                              {/* Indikator berdenyut jika sensor IoT slot sedang offline */}
                              {isSensorOff && (
                                <span className="absolute -top-1 -right-1 flex h-2.5 w-2.5">
                                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
                                  <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-red-600 border border-black"></span>
                                </span>
                              )}
                              {/* Kotak tooltip detail anomali saat hover */}
                              {isAnomali && (
                                <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 w-52 bg-surface-container-high border border-alert-anomaly p-3 rounded shadow-lg hidden group-hover:block z-50 text-left pointer-events-none">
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
                            </button>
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

          {/* Kolom Kanan: Panel Live Gate Monitor */}
          <div className="col-span-12 xl:col-span-4 flex flex-col gap-4">

            {/* Panel Mini Live Gate Monitor */}
            <div className="dashboard-card bg-bg-primary rounded-xl border border-surface-variant p-5 flex flex-col flex-1">
              <h2 className="font-semibold text-lg text-on-surface flex items-center gap-2 mb-3">
                <span className="material-symbols-outlined text-primary">videocam</span>
                {t('dash.liveGateMonitor', 'Live Gate Monitor')}
              </h2>
              <div className="grid grid-cols-2 gap-3 flex-1">
                {sortedKameraList.length > 0 ? sortedKameraList.map(cam => {
                  const camOn = isOn(cam.statusKamera);
                  const activeCamId = slotCamAlprStatus?.activeCameraId || 'PG-IN-MOB';
                  const isLiveHere = camOn
                    && Boolean(slotCamAlprStatus?.online)
                    && Boolean(slotCamAlprStatus?.streamUrl)
                    && !gateStreamErrors[cam.idKamera]
                    && (gateFeedMode === 'ALL' || cam.idKamera === activeCamId);
                  const liveSrc = isLiveHere
                    ? `${slotCamAlprStatus.streamUrl}?cam=${encodeURIComponent(cam.idKamera)}&v=${gateStreamVersion}`
                    : null;
                  return (
                    <div key={cam.idKamera} className={`relative bg-surface-container-lowest rounded-lg overflow-hidden border min-h-[120px] h-full flex flex-col group transition-all duration-500 ${camOn ? (isLiveHere ? 'border-eco-success/60' : 'border-surface-variant') : 'border-red-700/50 shadow-[0_0_12px_rgba(239,68,68,0.2)]'
                      }`}>
                      {isLiveHere ? (
                        <img
                          src={liveSrc}
                          alt={cam.idKamera}
                          onError={() => setGateStreamErrors(prev => ({ ...prev, [cam.idKamera]: true }))}
                          className="absolute inset-0 w-full h-full object-cover bg-black"
                        />
                      ) : (
                        <div className="absolute inset-0 bg-gradient-to-br from-[#1a2830] via-[#0e1418] to-[#1a1f24] flex items-center justify-center">
                          {!camOn
                            ? <span className="material-symbols-outlined text-[40px] text-red-800 opacity-50">videocam_off</span>
                            : <span className="material-symbols-outlined text-[40px] text-surface-variant opacity-30 group-hover:opacity-50 transition-opacity">local_parking</span>
                          }
                        </div>
                      )}
                      {!camOn && (
                        <div className="absolute inset-0 bg-red-950/20 pointer-events-none z-0" />
                      )}
                      {/* HUD Atas Kamera Mini */}
                      <div className="absolute top-2 left-2 right-2 flex items-center justify-between gap-1.5 z-10">
                        <div className="flex items-center gap-1.5">
                          <div className={`w-1.5 h-1.5 rounded-full ${camOn ? 'bg-eco-success animate-pulse' : 'bg-red-500 animate-pulse'}`}></div>
                          <span className={`font-mono text-[9px] bg-black/60 px-1.5 py-0.5 rounded backdrop-blur-sm border ${camOn ? 'text-white border-outline-variant/30' : 'text-red-300 border-red-700/40'
                            }`}>
                            {cam.idKamera}
                          </span>
                        </div>
                        {isLiveHere && (
                          <span className="font-mono text-[8px] font-bold px-1.5 py-0.5 rounded bg-red-600/85 text-white border border-red-400/60 flex items-center gap-1">
                            <span className="w-1 h-1 rounded-full bg-white animate-pulse"></span>
                            LIVE
                          </span>
                        )}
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

      {/* Pop-up Modal Kamera Pemantau Slot Parkir (muncul saat salah satu kotak slot pada peta diklik) */}
      {selectedSlot && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
          onClick={closeSlotCameraModal}
        >
          <div
            className="w-full max-w-2xl bg-surface border border-outline-variant/40 rounded-2xl shadow-2xl overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header Pop-up Kamera Pemantau Slot */}
            <div className="px-5 py-4 border-b border-surface-variant flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-[22px]">videocam</span>
                </div>
                <div className="min-w-0">
                  <h3 className="font-bold text-base text-on-surface truncate">
                    {lang === 'en' ? `Monitoring Camera — Slot ${selectedSlotDisplayCode}` : `Kamera Pemantau — Slot ${selectedSlotDisplayCode}`}
                  </h3>
                  <p className="text-xs font-mono text-text-muted truncate">
                    CCTV-{selectedSlotDisplayCode} · {t('dash.floor', 'Lantai')} {selectedSlot.lantai || lantaiTerpilih} · {translateVehicleType(getJenisSlot(selectedSlot), lang)}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <span className={`px-2.5 py-1 rounded-full text-[11px] font-mono font-bold border ${
                  isSelectedSlotSensorOff
                    ? 'bg-red-500/15 text-red-500 border-red-500/40'
                    : selectedSlot.statusSlot === 'TERISI'
                      ? 'bg-eco-success/15 text-eco-success border-eco-success/40'
                      : selectedSlot.statusSlot === 'DIPESAN'
                        ? 'bg-warning-reserved/15 text-amber-500 border-warning-reserved/40'
                        : 'bg-surface-container text-text-muted border-outline-variant'
                }`}>
                  {isSelectedSlotSensorOff ? 'SENSOR OFFLINE' : translateSlotStatus(selectedSlot.statusSlot, lang)}
                </span>
                <button
                  type="button"
                  onClick={closeSlotCameraModal}
                  title={lang === 'en' ? 'Close' : 'Tutup'}
                  className="w-8 h-8 rounded-full flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-variant transition-colors cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[20px]">close</span>
                </button>
              </div>
            </div>

            {/* Layar Monitor Kamera Pemantau (16:9) */}
            <div className="p-5 flex flex-col gap-4">
              <div className="relative w-full aspect-video rounded-xl overflow-hidden bg-[#0a1016] border border-outline-variant/40 shadow-inner">
                {/* Sumber 1: Siaran Langsung Kamera Browser HP (Opsi 2 — prioritas utama bila terhubung) */}
                {isSelectedPhoneCamLive ? (
                  <img
                    src={selectedPhoneFeedUrl}
                    alt={`Kamera HP Slot ${selectedSlotDisplayCode}`}
                    onError={() => setPhoneCamStreamError(true)}
                    className="absolute inset-0 w-full h-full object-cover bg-black"
                  />
                ) : useLocalWebcam ? (
                  /* Sumber 2: Kamera Webcam Perangkat (jika diaktifkan petugas) */
                  <video
                    ref={webcamVideoRef}
                    autoPlay
                    playsInline
                    muted
                    className="absolute inset-0 w-full h-full object-cover bg-black"
                  />
                ) : isSelectedAlprLive ? (
                  /* Sumber 3: Siaran Langsung MJPEG dari Layanan Kamera ALPR */
                  <img
                    src={selectedAlprFeedUrl}
                    alt={`CCTV Slot ${selectedSlotDisplayCode}`}
                    onError={() => setSlotCamStreamError(true)}
                    className="absolute inset-0 w-full h-full object-cover bg-black"
                  />
                ) : (
                  /* Sumber 3: Layar Pantau CCTV Simulasi / Siaga dengan Grid & Garis Pemindai */
                  <div className="absolute inset-0 bg-gradient-to-br from-[#0f1c24] via-[#0a1016] to-[#0c1a16] flex flex-col items-center justify-center p-6 text-center">
                    {/* Pola grid halus khas monitor CCTV */}
                    <div className="absolute inset-0 bg-[linear-gradient(rgba(255,255,255,0.03)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.03)_1px,transparent_1px)] bg-[size:24px_24px] pointer-events-none" />
                    {/* Animasi garis pindai horizontal */}
                    {!isSelectedSlotSensorOff && (
                      <div className="absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-transparent via-emerald-400/10 to-transparent cctv-scan-line pointer-events-none" />
                    )}

                    {/* Konten tengah monitor sesuai status slot terkini */}
                    <div className="relative z-10 flex flex-col items-center gap-2">
                      <span className={`material-symbols-outlined text-[54px] ${
                        isSelectedSlotSensorOff
                          ? 'text-red-500/80'
                          : selectedSlot.statusSlot === 'TERISI'
                            ? 'text-emerald-400/90'
                            : selectedSlot.statusSlot === 'DIPESAN'
                              ? 'text-amber-400/90'
                              : 'text-sky-400/60'
                      }`}>
                        {isSelectedSlotSensorOff
                          ? 'videocam_off'
                          : selectedSlot.statusSlot === 'TERISI'
                            ? (getJenisSlot(selectedSlot) === 'MOTOR' ? 'two_wheeler' : 'directions_car')
                            : selectedSlot.statusSlot === 'DIPESAN'
                              ? 'schedule'
                              : 'videocam'}
                      </span>
                      <p className="font-mono text-sm font-bold tracking-wider text-white">
                        {isSelectedSlotSensorOff
                          ? (lang === 'en' ? 'IOT SENSOR SIGNAL LOST' : 'SINYAL SENSOR IOT TERPUTUS')
                          : selectedSlot.statusSlot === 'TERISI'
                            ? (selectedSlot.kendaraanAktif?.platNomor || (lang === 'en' ? 'VEHICLE DETECTED IN SLOT' : 'KENDARAAN TERDETEKSI DI SLOT'))
                            : selectedSlot.statusSlot === 'DIPESAN'
                              ? (lang === 'en' ? 'SLOT RESERVED — AWAITING ARRIVAL' : 'SLOT DIPESAN — MENUNGGU KENDARAAN')
                              : (lang === 'en' ? 'SLOT VACANT — AREA MONITORED' : 'SLOT KOSONG — AREA TERPANTAU')}
                      </p>
                      <p className="font-mono text-[11px] text-slate-400 max-w-md">
                        {lang === 'en'
                          ? 'Click "Connect Phone Camera" below to stream directly from a phone browser, or click "Enable Webcam".'
                          : 'Klik "Hubungkan Kamera HP" di bawah untuk streaming langsung dari browser HP, atau klik "Aktifkan Webcam".'}
                      </p>
                    </div>
                  </div>
                )}

                {/* HUD Atas Monitor CCTV */}
                <div className="absolute top-0 inset-x-0 px-4 py-3 bg-gradient-to-b from-black/80 via-black/40 to-transparent flex items-center justify-between z-10 pointer-events-none">
                  <span className="font-mono text-xs font-semibold text-white/95 drop-shadow">
                    CAM_{selectedSlotDisplayCode}
                  </span>
                  <span className="font-mono text-xs text-white bg-black/55 px-2 py-0.5 rounded border border-white/10">
                    {camClock}
                  </span>
                </div>
              </div>

              {/* Panel QR Code & Tautan untuk Menghubungkan Kamera Browser HP (Opsi 2) */}
              {showPhoneConnectBox && (
                <div className="rounded-xl bg-surface-container border border-emerald-500/35 p-4 flex flex-col sm:flex-row items-center gap-4">
                  {phoneQrDataUrl && (
                    <div className="p-2 bg-white rounded-xl shrink-0 shadow">
                      <img src={phoneQrDataUrl} alt="QR Kamera HP" className="w-32 h-32 block" />
                    </div>
                  )}
                  <div className="flex-1 min-w-0 flex flex-col gap-2 text-left">
                    <div className="flex items-center gap-2">
                      <span className="material-symbols-outlined text-emerald-500 text-[18px]">smartphone</span>
                      <span className="font-bold text-xs text-on-surface">
                        {lang === 'en' ? `Connect Phone Browser — Slot ${selectedSlotDisplayCode}` : `Hubungkan Browser HP — Slot ${selectedSlotDisplayCode}`}
                      </span>
                    </div>
                    <p className="text-[11px] text-text-muted leading-relaxed">
                      {lang === 'en'
                        ? 'Scan this QR code (or open the HTTPS link below) on your phone browser on the same Wi-Fi. All teammates on the shared database will see this live feed.'
                        : 'Scan QR Code ini (atau buka tautan HTTPS di bawah) lewat browser HP di Wi-Fi yang sama. Semua laptop tim di database bersama otomatis dapat melihat rekaman live ini.'}
                    </p>
                    {/* Pilih/ubah IP Wi-Fi laptop jika terdeteksi lebih dari 1 adapter jaringan */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] font-mono text-text-muted uppercase">IP Host:</span>
                      <input
                        type="text"
                        value={customPhoneHost}
                        onChange={(e) => {
                          setCustomPhoneHost(e.target.value);
                          localStorage.setItem('spct_phone_cam_host', e.target.value);
                        }}
                        placeholder={detectedHost}
                        className="w-36 text-[11px] font-mono bg-bg-primary text-on-surface px-2 py-1 rounded border border-outline-variant/50 focus:outline-none focus:border-emerald-500"
                      />
                      {phoneCamStatus.lanIps.length > 1 && phoneCamStatus.lanIps.map((ip) => (
                        <button
                          key={ip}
                          type="button"
                          onClick={() => {
                            const val = ip === detectedHost ? '' : ip;
                            setCustomPhoneHost(val);
                            localStorage.setItem('spct_phone_cam_host', val);
                          }}
                          className={`px-2 py-0.5 rounded text-[10px] font-mono border cursor-pointer transition-colors ${
                            phoneConnectHost === ip
                              ? 'bg-emerald-500/20 text-emerald-500 border-emerald-500/50 font-bold'
                              : 'bg-bg-primary text-text-muted border-outline-variant/40 hover:text-on-surface'
                          }`}
                        >
                          {ip}
                        </button>
                      ))}
                    </div>
                    <div className="flex items-center gap-2">
                      <code className="flex-1 text-[11px] font-mono bg-bg-primary text-emerald-500 px-2.5 py-1.5 rounded-lg border border-outline-variant/40 truncate">
                        {phoneConnectUrl}
                      </code>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(phoneConnectUrl);
                          setCopiedPhoneUrl(true);
                          setTimeout(() => setCopiedPhoneUrl(false), 2000);
                        }}
                        className="px-3 py-1.5 rounded-lg text-[11px] font-mono font-semibold bg-emerald-600 hover:bg-emerald-700 text-white shrink-0 cursor-pointer"
                      >
                        {copiedPhoneUrl ? (lang === 'en' ? 'Copied' : 'Tersalin') : (lang === 'en' ? 'Copy' : 'Salin')}
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Pesan galat apabila webcam lokal gagal diakses */}
              {webcamError && (
                <div className="px-3.5 py-2 rounded-lg bg-red-500/10 border border-red-500/30 text-red-500 text-xs font-mono flex items-center gap-2">
                  <span className="material-symbols-outlined text-[16px]">error</span>
                  <span>{webcamError}</span>
                </div>
              )}

              {/* Ringkasan Telemetri Slot Terpilih */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs font-mono">
                <div className="rounded-xl bg-surface-container p-3 border border-outline-variant/30">
                  <span className="block text-[10px] text-text-muted uppercase mb-1">{lang === 'en' ? 'Slot Code' : 'Kode Slot'}</span>
                  <span className="font-bold text-on-surface text-sm">{selectedSlotDisplayCode}</span>
                </div>
                <div className="rounded-xl bg-surface-container p-3 border border-outline-variant/30">
                  <span className="block text-[10px] text-text-muted uppercase mb-1">{lang === 'en' ? 'Vehicle Plate' : 'Plat Nomor'}</span>
                  <span className="font-bold text-primary text-sm truncate block">{selectedSlot.kendaraanAktif?.platNomor || '-'}</span>
                </div>
                <div className="rounded-xl bg-surface-container p-3 border border-outline-variant/30">
                  <span className="block text-[10px] text-text-muted uppercase mb-1">{lang === 'en' ? 'IoT Sensor' : 'Sensor IoT'}</span>
                  <span className={`font-bold text-sm ${isSelectedSlotSensorOff ? 'text-red-500' : 'text-eco-success'}`}>
                    {selectedSlotSensor ? (isSelectedSlotSensorOff ? 'OFFLINE' : 'ONLINE') : 'N/A'}
                  </span>
                </div>
                <div className="rounded-xl bg-surface-container p-3 border border-outline-variant/30">
                  <span className="block text-[10px] text-text-muted uppercase mb-1">{lang === 'en' ? 'Zone' : 'Zona'}</span>
                  <span className="font-bold text-on-surface text-sm">
                    {t('dash.floor', 'Lt.')} {selectedSlot.lantai || lantaiTerpilih} · {translateVehicleType(getJenisSlot(selectedSlot), lang)}
                  </span>
                </div>
              </div>
            </div>

            {/* Footer Aksi Pop-up Kamera Pemantau */}
            <div className="px-5 py-3.5 border-t border-surface-variant bg-surface-container/40 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => setShowPhoneConnectBox(v => !v)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-mono font-semibold transition-colors cursor-pointer border ${
                    isSelectedPhoneCamLive
                      ? 'bg-emerald-500/15 text-emerald-500 border-emerald-500/40 hover:bg-emerald-500/25'
                      : showPhoneConnectBox
                        ? 'bg-emerald-700 text-white border-emerald-700'
                        : 'bg-emerald-600 text-white border-emerald-600 hover:bg-emerald-700'
                  }`}
                >
                  <span className="material-symbols-outlined text-[16px]">smartphone</span>
                  {isSelectedPhoneCamLive
                    ? (lang === 'en' ? 'Phone Live (QR)' : 'Kamera HP Aktif (QR)')
                    : (lang === 'en' ? 'Connect Phone Camera' : 'Hubungkan Kamera HP')}
                </button>
                <button
                  type="button"
                  onClick={toggleLocalWebcam}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-mono font-semibold transition-colors cursor-pointer border ${
                    useLocalWebcam
                      ? 'bg-red-500/15 text-red-500 border-red-500/40 hover:bg-red-500/25'
                      : 'bg-surface-container text-on-surface border-outline-variant/50 hover:bg-surface-variant'
                  }`}
                >
                  <span className="material-symbols-outlined text-[16px]">{useLocalWebcam ? 'videocam_off' : 'videocam'}</span>
                  {useLocalWebcam
                    ? (lang === 'en' ? 'Stop Webcam' : 'Matikan Webcam')
                    : (lang === 'en' ? 'Webcam' : 'Webcam')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSlotCamStreamError(false);
                    setPhoneCamStreamError(false);
                    setSlotCamStreamVersion(v => v + 1);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-mono font-semibold bg-surface-container text-on-surface border border-outline-variant/50 hover:bg-surface-variant transition-colors cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[16px]">refresh</span>
                  {lang === 'en' ? 'Reload' : 'Muat Ulang'}
                </button>
              </div>
              <button
                type="button"
                onClick={closeSlotCameraModal}
                className="px-4 py-2 rounded-lg text-xs font-mono font-semibold bg-surface-container-high text-on-surface hover:bg-surface-variant transition-colors cursor-pointer"
              >
                {lang === 'en' ? 'Close' : 'Tutup'}
              </button>
            </div>
          </div>
        </div>
      )}
    </AppLayout>
  );
}
