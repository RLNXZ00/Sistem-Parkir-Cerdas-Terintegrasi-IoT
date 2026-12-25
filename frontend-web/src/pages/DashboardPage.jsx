// =================================================================================================
// [MODUL ANTARMUKA: DASHBOARD PETUGAS LAPANGAN] — Rute: /dashboard
// Catatan Pengubahan Teks UI:
//   Sebagian besar tulisan tampilan pada halaman ini mengambil teks dari `src/i18n/translations.js`
//   dengan awalan kunci `'dash.*'`. Ubah teks utama di `translations.js` agar bahasa ID & EN ikut berubah.
// =================================================================================================
// Import hook useState, useEffect, useCallback, dan useRef dari pustaka react untuk penanganan state lokal, referensi mutasi, dan lifecycle
import { useState, useEffect, useCallback, useRef } from 'react';
// Import hook useNavigate dari react-router-dom untuk mengalihkan petugas langsung ke halaman Log Anomali
import { useNavigate } from 'react-router-dom';
// Import pustaka qrcode untuk menghasilkan QR Code pairing kamera browser HP secara instan
import QRCode from 'qrcode';
// Import ikon SVG standar modern (Lucide / Figma standard) agar konsisten tanpa ikon generik
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Bike,
  CarFront,
  Cctv,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  History,
  Info,
  Layers,
  Loader2,
  LogIn,
  LogOut,
  Map as MapIcon,
  ParkingSquare,
  Radio,
  RefreshCw,
  Smartphone,
  Video,
  VideoOff,
  X,
} from 'lucide-react';
// Import komponen AppLayout sebagai kerangka tata letak halaman standar SPCT
import AppLayout from '../components/AppLayout';
// Import komponen denah parkir 2D arsitektural presisi tinggi
import ParkingFloorPlan from '../components/ParkingFloorPlan';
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
  // Inisialisasi fungsi navigasi rute untuk tombol Tangani anomali menuju Log Anomali
  const navigate = useNavigate();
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
  // Inisialisasi state showSensorHistoryModal dan tab penyaring Masuk/Keluar untuk pop-up Riwayat Aktivitas Sensor IoT
  const [showSensorHistoryModal, setShowSensorHistoryModal] = useState(false);
  const [sensorHistoryFilter, setSensorHistoryFilter] = useState('ALL');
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
        setWebcamError(lang === 'en' ? 'This browser does not support webcam access.' : 'Browser ini tidak mendukung akses webcam.');
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
      webcamStreamRef.current = stream;
      setUseLocalWebcam(true);
    } catch {
      setWebcamError(lang === 'en' ? 'Could not open webcam. Check camera permissions and close other apps using it.' : 'Gagal membuka webcam. Pastikan izin kamera aktif dan tidak sedang dipakai aplikasi lain.');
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
  // Menyaring log aktivitas sensor parkir normal (INFO non-anomali: masuk dan keluar) untuk ditampilkan di modal Riwayat Sensor
  const sensorActivityLogs = logs.filter(
    l =>
      l.tingkatKeparahan === 'INFO' &&
      l.jenisKejadian !== 'ANOMALI_PENYEROBOTAN_SLOT' &&
      l.jenisKejadian !== 'SENSOR_OFFLINE_TIMEOUT' &&
      l.jenisKejadian !== 'KENDARAAN_BEDA_DIMENSI'
  );
  // Menghitung jumlah catatan kendaraan masuk dan keluar untuk lencana filter pada modal Riwayat Sensor
  const sensorEntryCount = sensorActivityLogs.filter(l => l.jenisKejadian === 'SENSOR_MENDETEKSI_MOBIL_MASUK').length;
  const sensorExitCount = sensorActivityLogs.filter(l => l.jenisKejadian === 'SENSOR_MENDETEKSI_MOBIL_KELUAR').length;
  // Memfilter daftar riwayat aktivitas sensor sesuai tab aktif ('ALL', 'MASUK', atau 'KELUAR')
  const filteredSensorActivityLogs = sensorActivityLogs.filter(l => {
    if (sensorHistoryFilter === 'MASUK') return l.jenisKejadian === 'SENSOR_MENDETEKSI_MOBIL_MASUK';
    if (sensorHistoryFilter === 'KELUAR') return l.jenisKejadian === 'SENSOR_MENDETEKSI_MOBIL_KELUAR';
    return true;
  });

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
  // Mengecek apakah slot yang sedang dibuka di pop-up memiliki anomali kritis aktif atau sensor offline
  const selectedSlotActiveAnomalies = selectedSlot
    ? logs.filter(
        (log) =>
          log.slotTerkait?.idSlot === selectedSlot.idSlot &&
          log.tingkatKeparahan === 'CRITICAL' &&
          log.statusResolusi !== 'SELESAI_DIVALIDASI'
      )
    : [];
  const isSelectedSlotAnomaly = Boolean(
    selectedSlot && (isSelectedSlotSensorOff || selectedSlotActiveAnomalies.length > 0)
  );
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

  // Memperkaya data slot terlihat dengan flag sensor offline & anomali aktif untuk komponen ParkingFloorPlan
  const decoratedVisibleSlots = visibleSlots.map((slot) => {
    const styleClass = getSlotStyle(slot);
    return {
      ...slot,
      _isSensorOff: getSensorStatus(slot.idSlot) === 'OFF',
      _isAnomali: styleClass === SLOT_STYLES.ANOMALI,
    };
  });

  // Definisi tab jenis kendaraan
  const TAB_JENIS = [
    { key: 'MOBIL', label: t('dash.car', 'Mobil'), Icon: CarFront },
    { key: 'MOTOR', label: t('dash.motorcycle', 'Motor'), Icon: Bike },
  ];

  // Mengembalikan elemen antarmuka JSX dashboard operasional lapangan
  return (
    // Membungkus tampilan dengan kerangka AppLayout dan judul navigasi
    <AppLayout breadcrumb={t('topbar.fieldOps', 'Field Operations')}>
      {/* Definisi styling CSS kustom untuk animasi denyut anomali dan estetika tab */}
      <style>{`
        .pulse-anomaly { animation: pulse-red 2s infinite; }
        @keyframes pulse-red {
          0%   { box-shadow: 0 0 0 0 rgba(239,68,68,0.55); border-color: #ef4444; }
          70%  { box-shadow: 0 0 0 8px rgba(239,68,68,0); border-color: transparent; }
          100% { box-shadow: 0 0 0 0 rgba(239,68,68,0); border-color: #ef4444; }
        }

        .map-shell {
          --card-bg: #0f141a;
          --panel-bg: #0c1016;
          --tab-hover: rgba(255,255,255,0.06);
          --tab-idle: #8b98a8;
          --tab-active: #e6edf3;
        }
        html.light-theme .map-shell {
          --card-bg: #ffffff;
          --panel-bg: #e9eef5;
          --tab-hover: rgba(15,23,42,0.06);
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

        {/* =====================================================================
            [DASHBOARD PETUGAS] BAGIAN 1: HEADER JUDUL HALAMAN
            ===================================================================== */}
        {/* Header Halaman Standar Dashboard Petugas */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-outline-variant/50">
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold text-on-surface tracking-tight leading-tight">
              {t('dash.pageTitle', 'Live Dashboard Operasional')}
            </h1>
            <p className="text-[13px] text-on-surface-variant mt-1">
              {t('dash.pageSubtitle', 'Pantau slot parkir, kamera gerbang ANPR, dan sensor ultrasonik secara langsung.')}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <span className="inline-flex items-center gap-2 h-8 px-3 rounded-lg bg-surface-container border border-outline-variant/50 font-mono text-xs text-on-surface-variant tabular-nums">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
              <span>{lang === 'en' ? 'Live Sync · 1.5s' : 'Sinkron Langsung · 1.5 dtk'}</span>
            </span>
          </div>
        </div>

        {/* =====================================================================
            [DASHBOARD PETUGAS] BAGIAN 2: BARIS 6 KARTU KPI RINGKAS (SLOT, KAMERA, SENSOR, ALERT)
            ===================================================================== */}
        {/* Baris kartu metrik statistik ringkas bernuansa kalem dan natural untuk pemantauan basement */}
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3.5">
          {[
            {
              label: t('dash.totalSlots', 'Total Slot'),
              val: totalSlot,
              Icon: ParkingSquare,
              iconBg: 'bg-sky-500/10 text-sky-500 border-sky-500/20',
              valColor: 'text-on-surface',
              dot: 'bg-sky-500',
            },
            {
              label: t('dash.occupied', 'Terisi'),
              val: slotTerisi,
              Icon: CarFront,
              iconBg: 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20',
              valColor: 'text-emerald-500',
              dot: 'bg-emerald-500',
            },
            {
              label: t('dash.vacant', 'Kosong'),
              val: slotKosong,
              Icon: CheckCircle2,
              iconBg: 'bg-slate-500/10 spct-tone-muted border-slate-500/20',
              valColor: 'text-on-surface',
              dot: 'bg-slate-400',
            },
            {
              label: t('dash.cameraOnline', 'Kamera Online'),
              val: `${kameraOnline}/4`,
              Icon: Cctv,
              iconBg: 'bg-teal-500/10 text-teal-500 border-teal-500/20',
              valColor: 'text-on-surface',
              dot: 'bg-teal-500',
            },
            {
              label: t('dash.sensorOnline', 'Sensor Online'),
              val: `${sensorOnline}/${sensorList.length}`,
              Icon: Radio,
              iconBg: 'bg-amber-500/10 text-amber-500 border-amber-500/20',
              valColor: 'text-on-surface',
              dot: 'bg-amber-500',
            },
            {
              label: t('dash.activeAlerts', 'Alert Aktif'),
              val: logBelumDitangani,
              Icon: AlertTriangle,
              iconBg: logBelumDitangani > 0
                ? 'bg-rose-500/12 text-rose-500 border-rose-500/25'
                : 'bg-slate-500/10 spct-tone-muted border-slate-500/20',
              valColor: logBelumDitangani > 0 ? 'text-rose-500' : 'text-on-surface',
              dot: logBelumDitangani > 0 ? 'bg-rose-500' : 'bg-slate-400',
            },
          ].map(({ label, val, Icon, iconBg, valColor, dot }) => (
            <div
              key={label}
              className="dashboard-card rounded-xl border p-4 flex flex-col justify-between gap-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-text-muted truncate">{label}</span>
                <span className={`w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 ${iconBg}`}>
                  <Icon className="w-3.5 h-3.5" strokeWidth={1.85} aria-hidden="true" />
                </span>
              </div>
              <div className="flex items-baseline gap-2">
                <span className={`w-1.5 h-1.5 rounded-full shrink-0 self-center ${dot}`} aria-hidden="true" />
                <span className={`text-2xl font-semibold tracking-tight font-mono tabular-nums ${valColor}`}>
                  {isLoading ? '…' : val}
                </span>
              </div>
            </div>
          ))}
        </div>

        {/* Pembagian grid tata letak dashboard */}
        <div className="grid grid-cols-12 gap-4">

          {/* ===================================================================
              [DASHBOARD PETUGAS] BAGIAN 3: PETA REAL-TIME SLOT PARKIR (KOLOM KIRI)
              =================================================================== */}
          {/* Kolom Kiri: Peta Real-Time Slot Parkir dan Status Perangkat Keras */}
          <div className="col-span-12 xl:col-span-8 flex flex-col gap-4">
            <div className="dashboard-card map-shell bg-bg-primary rounded-xl border border-surface-variant p-5 flex flex-col">

              {/* Judul dan legenda status slot */}
              <div className="flex justify-between items-center gap-4 flex-wrap mb-3">
                <h2 className="font-semibold text-lg text-on-surface flex items-center gap-2">
                  <MapIcon className="w-[18px] h-[18px] text-emerald-500" strokeWidth={1.9} aria-hidden="true" />
                  {t('dash.slotMapTitle', 'Peta Slot Parkir')}
                </h2>
                {/* Legenda warna status slot memakai tipografi sans-serif bersih */}
                <div className="flex flex-wrap gap-3.5 text-xs font-medium text-on-surface-variant">
                  <div className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 bg-emerald-500 rounded-sm" aria-hidden="true" />{t('dash.legendOccupied', 'Terisi')}</div>
                  <div className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 bg-amber-400 rounded-sm" aria-hidden="true" />{t('dash.legendReserved', 'Dipesan')}</div>
                  <div className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 border border-dashed border-outline rounded-sm" aria-hidden="true" />{t('dash.legendVacant', 'Kosong')}</div>
                  <div className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 bg-rose-500 rounded-sm" aria-hidden="true" />{t('dash.legendAnomaly', 'Anomali / Periksa')}</div>
                </div>
              </div>

              {/* Baris pemilih kategori kendaraan dan lantai bergaya segmented control modern */}
              <div className="flex justify-between items-center flex-wrap gap-2.5 mb-3">
                {/* Segmented Tab jenis kendaraan */}
                <div
                  className="inline-flex items-center gap-1 p-1 rounded-lg border border-surface-variant bg-surface-container-lowest"
                  role="tablist"
                  aria-label={t('dash.car', 'Mobil')}
                >
                  {TAB_JENIS.map(tabJenis => {
                    const aktif = tabJenis.key === jenisAktif;
                    const TabIcon = tabJenis.Icon;
                    return (
                      <button
                        key={tabJenis.key}
                        id={`tab-jenis-${tabJenis.key.toLowerCase()}`}
                        type="button"
                        role="tab"
                        aria-selected={aktif}
                        onClick={() => setJenisAktif(tabJenis.key)}
                        className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-md text-xs font-medium transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 ${
                          aktif
                            ? 'spct-seg-active border font-semibold'
                            : 'border border-transparent text-text-muted hover:text-on-surface hover:bg-surface-variant/40'
                        }`}
                      >
                        <TabIcon className="w-3.5 h-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
                        <span>{tabJenis.label}</span>
                        <span className="text-[11px] opacity-80 tabular-nums">
                          {hitungKosong(lantaiTerpilih, tabJenis.key)} {t('dash.vacantSuffix', 'kosong')}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Panel tombol pemilih lantai */}
                <div
                  id="panel-lantai"
                  className="inline-flex items-center gap-1 p-1 rounded-lg border border-surface-variant bg-surface-container-lowest"
                  role="tablist"
                  aria-label={t('dash.floor', 'Lantai')}
                >
                  <Layers className="w-3.5 h-3.5 text-text-muted mx-1.5" strokeWidth={1.8} aria-hidden="true" />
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
                        className={`px-3 py-1.5 rounded-md text-xs font-semibold tabular-nums border transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 ${
                          aktif
                            ? 'spct-seg-active'
                            : 'border-transparent text-text-muted hover:text-on-surface hover:bg-surface-variant/40'
                        }`}
                      >
                        {t('dash.floor', 'Lantai')} {lt}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Panel denah 2D arsitektural presisi (referensi SketchUp) */}
              <div className="slot-panel relative">
                {isLoading ? (
                  <div className="py-12 rounded-xl border border-surface-variant bg-surface-container-lowest text-center text-text-muted font-mono text-xs flex flex-col items-center justify-center gap-2">
                    <Loader2 className="w-6 h-6 animate-spin text-emerald-500" strokeWidth={2} aria-hidden="true" />
                    <span>{t('dash.loading', 'Memuat data slot dari server...')}</span>
                  </div>
                ) : slots.length === 0 ? (
                  <div className="py-12 rounded-xl border border-surface-variant bg-surface-container-lowest text-center text-text-muted font-mono text-xs">
                    {t('dash.noSlots', 'Tidak ada data slot parkir.')}
                  </div>
                ) : visibleSlots.length === 0 ? (
                  <div className="py-12 rounded-xl border border-surface-variant bg-surface-container-lowest text-center text-text-muted font-mono text-xs">
                    {t('dash.noVehicleSlot', 'Belum ada slot {jenis} di {lantai}.')
                      .replace('{jenis}', translateVehicleType(jenisAktif, lang).toLowerCase())
                      .replace('{lantai}', `${t('dash.floor', 'Lantai')} ${lantaiTerpilih}`)}
                  </div>
                ) : (
                  <div className="slot-fade-in" key={`${lantaiTerpilih}-${jenisAktif}`}>
                    <ParkingFloorPlan
                      slots={decoratedVisibleSlots}
                      jenisKendaraan={jenisAktif}
                      lantai={lantaiTerpilih}
                      activePhoneSlots={activePhoneSlots}
                      onSlotClick={(slot) => openSlotCameraModal(slot.idSlot)}
                      lang={lang}
                      headerRight={
                        <span className="text-xs text-text-muted">
                          {lang === 'en' ? 'Click any bay to inspect camera' : 'Klik petak slot untuk buka kamera pemantau'}
                        </span>
                      }
                    />
                  </div>
                )}
              </div>
            </div>

            {/* Bagian status perangkat keras: Kamera ANPR dan Sensor IoT */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">

              {/* ===============================================================
                  [DASHBOARD PETUGAS] BAGIAN 4: STATUS KAMERA ANPR (4 UNIT GERBANG)
                  =============================================================== */}
              {/* Status Kamera ANPR (Dapat diklik untuk simulasi toggle Online/Offline) */}
              <div className="dashboard-card rounded-xl border p-4">
                <div className="flex justify-between items-center flex-wrap gap-2 mb-3 border-b border-outline-variant/50 pb-2.5">
                  <h3 className="font-semibold text-sm text-on-surface flex items-center gap-2">
                    <span className="w-7 h-7 rounded-lg bg-teal-500/10 border border-teal-500/20 spct-tone-teal flex items-center justify-center shrink-0">
                      <Cctv className="w-3.5 h-3.5" strokeWidth={1.85} aria-hidden="true" />
                    </span>
                    <span>{t('dash.anprStatus', 'Status Kamera ANPR')} (4 {t('dash.unitSuffix', 'Unit')})</span>
                  </h3>
                  <span className="inline-flex items-center text-[11px] text-text-muted bg-surface-container border border-outline-variant/50 px-2.5 py-0.5 rounded-full shrink-0">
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
                        className={`w-full flex items-center justify-between rounded-lg px-3 py-2 border text-xs font-mono transition-colors duration-150 cursor-pointer text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 ${
                          kOn
                            ? 'spct-node-on bg-emerald-500/[0.07] border-emerald-500/25 hover:bg-emerald-500/[0.12] hover:border-emerald-500/45'
                            : 'spct-node-off bg-rose-500/[0.09] border-rose-500/40 hover:bg-rose-500/[0.14] hover:border-rose-500/60'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className={`w-2 h-2 rounded-full shrink-0 ${kOn ? 'bg-emerald-500' : 'bg-rose-500'}`} aria-hidden="true" />
                          <span className={`font-semibold truncate ${kOn ? 'spct-tone-emerald' : 'spct-tone-rose'}`}>{k.idKamera}</span>
                        </div>
                        <span className={`min-w-[34px] text-center font-semibold text-[10px] px-1.5 py-0.5 rounded border ${
                          kOn
                            ? 'spct-tone-emerald border-emerald-500/30 bg-emerald-500/10'
                            : 'spct-tone-rose border-rose-500/35 bg-rose-500/15'
                        }`}>
                          {kOn ? 'ON' : 'OFF'}
                        </span>
                      </button>
                    );
                  })}
                  {kameraList.length === 0 && !isLoading && (
                    <p className="col-span-2 text-xs text-text-muted text-center font-mono py-4">{t('dash.loadingCamera', 'Memuat data kamera…')}</p>
                  )}
                </div>
              </div>

              {/* ===============================================================
                  [DASHBOARD PETUGAS] BAGIAN 5: STATUS SENSOR IOT (GRID 16 NODE)
                  =============================================================== */}
              {/* Status Sensor IoT (Grid rapi 8 kolom sejajar, klik langsung mengubah warna hijau <-> merah di kartu yang sama) */}
              <div className="dashboard-card rounded-xl border p-4">
                <div className="flex justify-between items-center flex-wrap gap-2 mb-3 border-b border-outline-variant/50 pb-2.5">
                  <h3 className="font-semibold text-sm text-on-surface flex items-center gap-2">
                    <span className="w-7 h-7 rounded-lg bg-amber-500/10 border border-amber-500/20 spct-tone-amber flex items-center justify-center shrink-0">
                      <Radio className="w-3.5 h-3.5" strokeWidth={1.85} aria-hidden="true" />
                    </span>
                    <span>{t('dash.sensorIotStatus', 'Status Sensor IoT')} · {t('dash.floor', 'Lantai')} {lantaiTerpilih} · {jenisAktif === 'MOBIL' ? t('dash.car', 'Mobil') : t('dash.motorcycle', 'Motor')}</span>
                  </h3>
                  <div className="flex items-center gap-2 flex-wrap shrink-0">
                    <span className="inline-flex items-center text-[11px] text-text-muted bg-surface-container border border-outline-variant/50 px-2.5 py-0.5 rounded-full shrink-0">
                      {t('dash.clickNodeSim', 'Klik node untuk uji simulasi')}
                    </span>
                    {/* Tombol pembuka pop-up Riwayat Aktivitas Sensor IoT normal */}
                    <button
                      type="button"
                      onClick={() => setShowSensorHistoryModal(true)}
                      className="spct-btn-secondary h-7 px-2.5 rounded-lg text-[11px] font-medium inline-flex items-center gap-1.5 cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/60"
                    >
                      <History className="w-3.5 h-3.5 spct-tone-sky" strokeWidth={1.9} aria-hidden="true" />
                      <span>{t('dash.sensorHistoryBtn', 'Riwayat Sensor')}</span>
                      <span className="font-mono text-[10px] tabular-nums opacity-75">({sensorActivityLogs.length})</span>
                    </button>
                  </div>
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
                        className={`w-full h-9 rounded-lg border font-mono text-xs flex items-center justify-center transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 ${
                          sOn
                            ? 'spct-node-on bg-emerald-500/[0.07] border-emerald-500/25 text-emerald-400 hover:bg-emerald-500/[0.12] hover:border-emerald-500/45'
                            : 'spct-node-off bg-rose-500/[0.10] border-rose-500/45 text-rose-400 hover:bg-rose-500/[0.16] hover:border-rose-500/65 font-semibold'
                        }`}
                      >
                        {labelSensor}
                      </button>
                    );
                  })}
                  {sensorList.length === 0 && !isLoading && (
                    <p className="col-span-4 sm:col-span-8 text-xs text-text-muted text-center font-mono py-4 w-full">{t('dash.loadingSensor', 'Memuat data sensor…')}</p>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* ===================================================================
              [DASHBOARD PETUGAS] BAGIAN 6: PANEL LIVE GATE MONITOR (KOLOM KANAN)
              =================================================================== */}
          {/* Kolom Kanan: Panel Live Gate Monitor */}
          <div className="col-span-12 xl:col-span-4 flex flex-col gap-4">

            {/* Panel Mini Live Gate Monitor */}
            <div className="dashboard-card rounded-xl border p-5 flex flex-col flex-1">
              <div className="flex items-center justify-between gap-2 mb-3.5 pb-2.5 border-b border-outline-variant/50">
                <h2 className="font-semibold text-base text-on-surface flex items-center gap-2">
                  <span className="w-7 h-7 rounded-lg bg-emerald-500/10 border border-emerald-500/20 spct-tone-emerald flex items-center justify-center shrink-0">
                    <Video className="w-3.5 h-3.5" strokeWidth={1.85} aria-hidden="true" />
                  </span>
                  <span>{t('dash.liveGateMonitor', 'Live Gate Monitor')}</span>
                </h2>
                <span className="font-mono text-[11px] text-text-muted">4 {t('dash.unitSuffix', 'Unit')}</span>
              </div>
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
                    <div
                      key={cam.idKamera}
                      className={`relative bg-[#0b1016] rounded-xl overflow-hidden border min-h-[124px] h-full flex flex-col group transition-colors duration-200 ${
                        !camOn
                          ? 'border-rose-500/45'
                          : isLiveHere
                            ? 'border-emerald-500/45'
                            : 'border-outline-variant/60'
                      }`}
                    >
                      {isLiveHere ? (
                        <img
                          src={liveSrc}
                          alt={cam.idKamera}
                          onError={() => setGateStreamErrors(prev => ({ ...prev, [cam.idKamera]: true }))}
                          className="absolute inset-0 w-full h-full object-cover bg-black"
                        />
                      ) : (
                        <div className="absolute inset-0 bg-[#0b1016] flex items-center justify-center">
                          {!camOn ? (
                            <VideoOff className="w-8 h-8 text-rose-500/40" strokeWidth={1.6} aria-hidden="true" />
                          ) : (
                            <ParkingSquare className="w-8 h-8 text-slate-600/45 group-hover:text-slate-500/60 transition-colors" strokeWidth={1.5} aria-hidden="true" />
                          )}
                        </div>
                      )}
                      {!camOn && (
                        <div className="absolute inset-0 bg-rose-950/15 pointer-events-none z-0" />
                      )}
                      {/* HUD Atas Kamera Mini */}
                      <div className="absolute top-2 left-2 right-2 flex items-center justify-between gap-1.5 z-10">
                        <div className="flex items-center gap-1.5 bg-black/55 px-2 py-0.5 rounded-md backdrop-blur-sm border border-white/10">
                          <span className={`w-1.5 h-1.5 rounded-full ${camOn ? 'bg-emerald-400' : 'bg-rose-500'}`} aria-hidden="true" />
                          <span className={`font-mono text-[10px] font-medium ${camOn ? 'text-slate-100' : 'text-rose-300'}`}>
                            {cam.idKamera}
                          </span>
                        </div>
                        {isLiveHere && (
                          <span className="font-mono text-[9px] font-semibold px-1.5 py-0.5 rounded-md bg-rose-600/90 text-white border border-rose-400/50 flex items-center gap-1">
                            <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" aria-hidden="true" />
                            LIVE
                          </span>
                        )}
                      </div>
                      {/* HUD Bawah Kamera Mini */}
                      <div className={`absolute bottom-0 left-0 right-0 backdrop-blur-md px-2.5 py-2 border-t flex justify-between items-center gap-2 z-10 ${
                        camOn
                          ? 'bg-[#090d11]/80 border-white/[0.08]'
                          : 'bg-rose-950/75 border-rose-500/30'
                      }`}>
                        <span className={`font-mono text-[9px] truncate uppercase ${camOn ? 'text-slate-400' : 'text-rose-300'}`}>
                          {translateGateDirection(cam.posisiGerbang, lang)} · {translateVehicleType(cam.tipeKendaraan, lang)}
                        </span>
                        <span className={`font-mono text-[9px] font-semibold border px-1.5 py-0.5 rounded leading-none shrink-0 ${
                          camOn
                            ? 'text-emerald-400 border-emerald-500/35 bg-emerald-500/10'
                            : 'text-rose-300 border-rose-500/45 bg-rose-500/15'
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
                    <div key={name} className="relative bg-surface-container-lowest rounded-xl overflow-hidden border border-outline-variant/50 aspect-video flex items-center justify-center">
                      <span className="text-[11px] font-mono text-text-muted">{name}</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* =======================================================================
          [DASHBOARD PETUGAS] BAGIAN 7: MODAL POP-UP KAMERA PEMANTAU SLOT & QR HP
          ======================================================================= */}
      {/* Pop-up Modal Kamera Pemantau Slot Parkir (muncul saat salah satu kotak slot pada peta diklik) */}
      {selectedSlot && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
          onClick={closeSlotCameraModal}
        >
          <div
            className="w-full max-w-2xl bg-surface border border-outline-variant/60 rounded-2xl shadow-2xl overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header Pop-up Kamera Pemantau Slot */}
            <div className="px-5 py-4 border-b border-outline-variant/50 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-500 flex items-center justify-center shrink-0">
                  <Video className="w-5 h-5" strokeWidth={1.85} aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <h3 className="font-semibold text-base text-on-surface truncate">
                    {lang === 'en' ? `Monitoring Camera: Slot ${selectedSlotDisplayCode}` : `Kamera Pemantau: Slot ${selectedSlotDisplayCode}`}
                  </h3>
                  <p className="text-xs font-mono text-text-muted truncate">
                    CCTV-{selectedSlotDisplayCode} · {t('dash.floor', 'Lantai')} {selectedSlot.lantai || lantaiTerpilih} · {translateVehicleType(getJenisSlot(selectedSlot), lang)}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <span className={`px-2.5 py-1 rounded-full text-xs font-medium border ${
                  isSelectedSlotSensorOff || isSelectedSlotAnomaly
                    ? 'bg-rose-500/15 spct-tone-rose border-rose-500/35'
                    : selectedSlot.statusSlot === 'TERISI'
                      ? 'bg-emerald-500/15 spct-tone-emerald border-emerald-500/35'
                      : selectedSlot.statusSlot === 'DIPESAN'
                        ? 'bg-amber-500/15 spct-tone-amber border-amber-500/35'
                        : 'bg-surface-container text-text-muted border-outline-variant'
                }`}>
                  {isSelectedSlotSensorOff
                    ? (lang === 'en' ? 'Sensor Offline' : 'Sensor Offline')
                    : isSelectedSlotAnomaly
                      ? (lang === 'en' ? 'Anomaly' : 'Anomali')
                      : translateSlotStatus(selectedSlot.statusSlot, lang)}
                </span>
                <button
                  type="button"
                  onClick={closeSlotCameraModal}
                  aria-label={lang === 'en' ? 'Close modal' : 'Tutup modal'}
                  title={lang === 'en' ? 'Close' : 'Tutup'}
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-variant transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60"
                >
                  <X className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* Layar Monitor Kamera Pemantau (16:9) */}
            <div className="p-5 flex flex-col gap-4">
              <div className="relative w-full aspect-video rounded-xl overflow-hidden bg-[#0a1016] border border-outline-variant/50">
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
                  /* Sumber 4: Layar Pantau CCTV Simulasi / Siaga */
                  <div className="absolute inset-0 bg-[#0b1016] flex flex-col items-center justify-center p-6 text-center">
                    <div className="absolute inset-0 bg-[linear-gradient(rgba(255,255,255,0.025)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.025)_1px,transparent_1px)] bg-[size:24px_24px] pointer-events-none" />
                    {!isSelectedSlotSensorOff && (
                      <div className="absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-transparent via-emerald-400/10 to-transparent cctv-scan-line pointer-events-none" />
                    )}

                    {/* Konten tengah monitor sesuai status slot terkini */}
                    <div className="relative z-10 flex flex-col items-center gap-2.5">
                      {isSelectedSlotSensorOff ? (
                        <VideoOff className="w-11 h-11 text-rose-500/80" strokeWidth={1.6} aria-hidden="true" />
                      ) : selectedSlot.statusSlot === 'TERISI' ? (
                        getJenisSlot(selectedSlot) === 'MOTOR' ? (
                          <Bike className="w-11 h-11 text-emerald-400/85" strokeWidth={1.6} aria-hidden="true" />
                        ) : (
                          <CarFront className="w-11 h-11 text-emerald-400/85" strokeWidth={1.6} aria-hidden="true" />
                        )
                      ) : selectedSlot.statusSlot === 'DIPESAN' ? (
                        <Clock className="w-11 h-11 text-amber-400/85" strokeWidth={1.6} aria-hidden="true" />
                      ) : (
                        <Cctv className="w-11 h-11 text-sky-400/70" strokeWidth={1.6} aria-hidden="true" />
                      )}
                      <p className="font-mono text-sm font-semibold tracking-wider text-slate-100">
                        {isSelectedSlotSensorOff
                          ? (lang === 'en' ? 'IOT SENSOR SIGNAL LOST' : 'SINYAL SENSOR IOT TERPUTUS')
                          : selectedSlot.statusSlot === 'TERISI'
                            ? (selectedSlot.kendaraanAktif?.platNomor || (lang === 'en' ? 'VEHICLE DETECTED IN SLOT' : 'KENDARAAN TERDETEKSI DI SLOT'))
                            : selectedSlot.statusSlot === 'DIPESAN'
                              ? (lang === 'en' ? 'SLOT RESERVED · AWAITING ARRIVAL' : 'SLOT DIPESAN · MENUNGGU KENDARAAN')
                              : (lang === 'en' ? 'SLOT VACANT · AREA MONITORED' : 'SLOT KOSONG · AREA TERPANTAU')}
                      </p>
                      <p className="text-xs text-slate-400 max-w-md">
                        {lang === 'en'
                          ? 'Use "Connect Phone Camera" below to stream from a phone browser, or turn on your webcam.'
                          : 'Klik "Hubungkan Kamera HP" di bawah untuk streaming dari browser HP, atau klik "Webcam".'}
                      </p>
                    </div>
                  </div>
                )}

                {/* HUD Atas Monitor CCTV */}
                <div className="absolute top-0 inset-x-0 px-4 py-3 bg-gradient-to-b from-black/75 via-black/35 to-transparent flex items-center justify-between z-10 pointer-events-none">
                  <span className="font-mono text-xs font-medium text-white/95">
                    CAM_{selectedSlotDisplayCode}
                  </span>
                  <span className="font-mono text-xs text-white bg-black/55 px-2 py-0.5 rounded border border-white/10">
                    {camClock}
                  </span>
                </div>
              </div>

              {/* Panel QR Code & Tautan untuk Menghubungkan Kamera Browser HP (Opsi 2) */}
              {showPhoneConnectBox && (
                <div className="rounded-xl bg-surface-container border border-emerald-500/30 p-4 flex flex-col sm:flex-row items-center gap-4">
                  {phoneQrDataUrl && (
                    <div className="p-2 bg-white rounded-xl shrink-0 shadow-sm">
                      <img src={phoneQrDataUrl} alt="QR Kamera HP" className="w-32 h-32 block" />
                    </div>
                  )}
                  <div className="flex-1 min-w-0 flex flex-col gap-2 text-left">
                    <div className="flex items-center gap-2">
                      <Smartphone className="w-4 h-4 text-emerald-500 shrink-0" strokeWidth={1.9} aria-hidden="true" />
                      <span className="font-semibold text-xs text-on-surface">
                        {lang === 'en' ? `Connect Phone Browser: Slot ${selectedSlotDisplayCode}` : `Hubungkan Browser HP: Slot ${selectedSlotDisplayCode}`}
                      </span>
                    </div>
                    <p className="text-[11px] text-text-muted leading-relaxed">
                      {lang === 'en'
                        ? 'Scan this QR code or open the HTTPS link on a phone connected to the same Wi-Fi. Everyone sharing this database will see the live feed.'
                        : 'Scan QR ini atau buka tautan HTTPS di bawah lewat browser HP di Wi-Fi yang sama. Semua laptop tim di database bersama bisa langsung melihat siarannya.'}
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
                        className="w-36 text-[11px] font-mono bg-bg-primary text-on-surface px-2.5 py-1 rounded-md border border-outline-variant/60 focus-visible:outline-none focus-visible:border-emerald-500"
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
                              ? 'spct-seg-active font-semibold'
                              : 'bg-bg-primary text-text-muted border-outline-variant/50 hover:text-on-surface'
                          }`}
                        >
                          {ip}
                        </button>
                      ))}
                    </div>
                    <div className="flex items-center gap-2">
                      <code className="flex-1 text-[11px] font-mono bg-bg-primary text-emerald-500 px-2.5 py-1.5 rounded-lg border border-outline-variant/50 truncate">
                        {phoneConnectUrl}
                      </code>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(phoneConnectUrl);
                          setCopiedPhoneUrl(true);
                          setTimeout(() => setCopiedPhoneUrl(false), 2000);
                        }}
                        className="spct-btn-primary h-8 px-3 rounded-lg text-[11px] font-mono font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                      >
                        {copiedPhoneUrl ? (
                          <Check className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
                        )}
                        <span>{copiedPhoneUrl ? (lang === 'en' ? 'Copied' : 'Tersalin') : (lang === 'en' ? 'Copy' : 'Salin')}</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Pesan galat apabila webcam lokal gagal diakses */}
              {webcamError && (
                <div role="alert" className="px-3.5 py-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 spct-tone-rose text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" strokeWidth={2} aria-hidden="true" />
                  <span>{webcamError}</span>
                </div>
              )}

              {/* Peringatan ringkas khusus saat slot sedang mengalami anomali aktif */}
              {isSelectedSlotAnomaly && (
                <div role="alert" className="px-3.5 py-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 spct-tone-rose text-xs flex items-center gap-2.5">
                  <AlertTriangle className="w-4 h-4 shrink-0" strokeWidth={2} aria-hidden="true" />
                  <span className="leading-relaxed">
                    {isSelectedSlotSensorOff
                      ? (lang === 'en'
                          ? `IoT sensor on slot ${selectedSlotDisplayCode} is offline. Click "Handle" to inspect Anomaly Logs.`
                          : `Sensor IoT pada slot ${selectedSlotDisplayCode} sedang offline. Klik "Tangani" untuk menindaklanjuti di Log Anomali.`)
                      : (lang === 'en'
                          ? `Active anomaly detected on slot ${selectedSlotDisplayCode}. Click "Handle" to validate in Anomaly Logs.`
                          : `Anomali aktif terdeteksi pada slot ${selectedSlotDisplayCode}. Klik "Tangani" untuk memvalidasi di Log Anomali.`)}
                  </span>
                </div>
              )}

              {/* Ringkasan Telemetri Slot Terpilih */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs font-mono">
                <div className="rounded-xl bg-surface-container p-3 border border-outline-variant/40">
                  <span className="block text-[10px] text-text-muted uppercase mb-1">{lang === 'en' ? 'Slot Code' : 'Kode Slot'}</span>
                  <span className="font-semibold text-on-surface text-sm">{selectedSlotDisplayCode}</span>
                </div>
                <div className="rounded-xl bg-surface-container p-3 border border-outline-variant/40">
                  <span className="block text-[10px] text-text-muted uppercase mb-1">{lang === 'en' ? 'Vehicle Plate' : 'Plat Nomor'}</span>
                  <span className="font-semibold spct-tone-emerald text-sm truncate block">{selectedSlot.kendaraanAktif?.platNomor || '-'}</span>
                </div>
                <div className="rounded-xl bg-surface-container p-3 border border-outline-variant/40">
                  <span className="block text-[10px] text-text-muted uppercase mb-1">{lang === 'en' ? 'IoT Sensor' : 'Sensor IoT'}</span>
                  <span className={`font-semibold text-sm ${isSelectedSlotSensorOff ? 'spct-tone-rose' : 'spct-tone-emerald'}`}>
                    {selectedSlotSensor ? (isSelectedSlotSensorOff ? 'OFFLINE' : 'ONLINE') : 'N/A'}
                  </span>
                </div>
                <div className="rounded-xl bg-surface-container p-3 border border-outline-variant/40">
                  <span className="block text-[10px] text-text-muted uppercase mb-1">{lang === 'en' ? 'Zone' : 'Zona'}</span>
                  <span className="font-semibold text-on-surface text-sm">
                    {t('dash.floor', 'Lt.')} {selectedSlot.lantai || lantaiTerpilih} · {translateVehicleType(getJenisSlot(selectedSlot), lang)}
                  </span>
                </div>
              </div>
            </div>

            {/* Footer Aksi Pop-up Kamera Pemantau */}
            <div className="px-5 py-3.5 border-t border-outline-variant/50 bg-surface-container/40 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => setShowPhoneConnectBox(v => !v)}
                  className={`inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg text-xs font-medium cursor-pointer ${
                    isSelectedPhoneCamLive
                      ? 'spct-btn-outline-emerald'
                      : 'spct-btn-primary'
                  }`}
                >
                  <Smartphone className="w-3.5 h-3.5" strokeWidth={1.9} aria-hidden="true" />
                  <span>
                    {isSelectedPhoneCamLive
                      ? (lang === 'en' ? 'Phone Live (QR)' : 'Kamera HP Aktif (QR)')
                      : (lang === 'en' ? 'Connect Phone Camera' : 'Hubungkan Kamera HP')}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={toggleLocalWebcam}
                  className={`inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg text-xs font-medium cursor-pointer ${
                    useLocalWebcam
                      ? 'spct-btn-outline-rose'
                      : 'spct-btn-secondary'
                  }`}
                >
                  {useLocalWebcam ? (
                    <VideoOff className="w-3.5 h-3.5" strokeWidth={1.9} aria-hidden="true" />
                  ) : (
                    <Video className="w-3.5 h-3.5" strokeWidth={1.9} aria-hidden="true" />
                  )}
                  <span>
                    {useLocalWebcam
                      ? (lang === 'en' ? 'Stop Webcam' : 'Matikan Webcam')
                      : 'Webcam'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSlotCamStreamError(false);
                    setPhoneCamStreamError(false);
                    setSlotCamStreamVersion(v => v + 1);
                  }}
                  className="spct-btn-secondary inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg text-xs font-medium cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.9} aria-hidden="true" />
                  <span>{lang === 'en' ? 'Reload' : 'Muat Ulang'}</span>
                </button>
              </div>
              <div className="flex items-center gap-2">
                {/* Tombol aksi Tangani khusus muncul saat slot sedang berstatus anomali -> arahkan ke Log Anomali */}
                {isSelectedSlotAnomaly && (
                  <button
                    type="button"
                    onClick={() => {
                      const targetCode = selectedSlotDisplayCode;
                      closeSlotCameraModal();
                      navigate('/anomaly-logs', {
                        state: {
                          filter: 'BELUM_DITANGANI',
                          focusSlot: targetCode,
                        },
                      });
                    }}
                    className="h-9 px-4 rounded-lg bg-rose-700 hover:bg-rose-600 text-white border border-rose-500/40 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <AlertTriangle className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
                    <span>{lang === 'en' ? 'Handle' : 'Tangani'}</span>
                    <ArrowRight className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={closeSlotCameraModal}
                  className="spct-btn-secondary h-9 px-4 rounded-lg text-xs font-medium cursor-pointer"
                >
                  {lang === 'en' ? 'Close' : 'Tutup'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Pop-up Riwayat Aktivitas Sensor IoT Normal (INFO) */}
      {showSensorHistoryModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowSensorHistoryModal(false);
          }}
        >
          <div className="bg-surface w-full max-w-2xl rounded-2xl border border-outline-variant/60 shadow-2xl overflow-hidden flex flex-col max-h-[82vh]">
            {/* Header Modal Riwayat Aktivitas Sensor */}
            <div className="px-5 py-4 border-b border-outline-variant/50 bg-surface-container-low flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-lg bg-sky-500/10 border border-sky-500/25 spct-tone-sky flex items-center justify-center shrink-0">
                  <History className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-base font-semibold text-on-surface truncate">
                    {t('dash.sensorHistoryTitle', 'Riwayat Aktivitas Sensor IoT')}
                  </h3>
                  <p className="text-xs text-on-surface-variant truncate">
                    {t('dash.sensorHistorySubtitle', 'Catatan deteksi kendaraan masuk dan keluar normal dari sensor ultrasonik.')}
                  </p>
                </div>
              </div>
              {/* Tombol tutup modal di pojok kanan atas */}
              <button
                type="button"
                onClick={() => setShowSensorHistoryModal(false)}
                aria-label={lang === 'en' ? 'Close sensor history' : 'Tutup riwayat sensor'}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-variant transition-colors cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
              </button>
            </div>

            {/* Bilah filter tab Semua / Masuk / Keluar pada modal Riwayat Aktivitas Sensor */}
            <div className="px-5 py-3 border-b border-outline-variant/40 bg-surface-container-low/60 flex items-center justify-between gap-2 shrink-0">
              <div className="flex flex-wrap gap-1 bg-surface-container/80 p-1 rounded-lg border border-outline-variant/50">
                {[
                  { id: 'ALL', label: t('dash.sensorHistoryFilterAll', 'Semua'), count: sensorActivityLogs.length },
                  { id: 'MASUK', label: t('dash.sensorHistoryFilterIn', 'Masuk'), count: sensorEntryCount },
                  { id: 'KELUAR', label: t('dash.sensorHistoryFilterOut', 'Keluar'), count: sensorExitCount },
                ].map(tab => (
                  <button
                    type="button"
                    key={tab.id}
                    onClick={() => setSensorHistoryFilter(tab.id)}
                    className={`h-7 px-3 rounded-md text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                      sensorHistoryFilter === tab.id
                        ? 'spct-seg-active border font-semibold'
                        : 'border border-transparent text-text-muted hover:text-on-surface hover:bg-surface-container-high'
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span className="font-mono text-[11px] tabular-nums opacity-75">({tab.count})</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Daftar scrollable log aktivitas sensor parkir normal (masuk & keluar) adaptif mode terang & gelap */}
            <div className="p-5 overflow-y-auto flex-1 flex flex-col gap-2.5 bg-background">
              {filteredSensorActivityLogs.length === 0 ? (
                <div className="py-14 flex flex-col items-center justify-center gap-2.5 text-text-muted">
                  <History className="w-9 h-9 text-sky-500/60" strokeWidth={1.6} aria-hidden="true" />
                  <p className="font-mono text-xs text-center">
                    {sensorHistoryFilter === 'MASUK'
                      ? t('dash.sensorHistoryEmptyIn', 'Belum ada catatan kendaraan masuk pada sensor.')
                      : sensorHistoryFilter === 'KELUAR'
                        ? t('dash.sensorHistoryEmptyOut', 'Belum ada catatan kendaraan keluar pada sensor.')
                        : t('dash.sensorHistoryEmpty', 'Belum ada catatan riwayat aktivitas sensor.')}
                  </p>
                </div>
              ) : (
                filteredSensorActivityLogs.map((log) => {
                  const slotKode = log.slotTerkait?.idSlot ? log.slotTerkait.idSlot.replace(/^M(\d+)/, 'B$1') : '-';
                  const waktuStr = log.waktuKejadian ? new Date(log.waktuKejadian).toLocaleTimeString('id-ID') : '-';
                  const isKeluar = log.jenisKejadian === 'SENSOR_MENDETEKSI_MOBIL_KELUAR';
                  const isMasuk = log.jenisKejadian === 'SENSOR_MENDETEKSI_MOBIL_MASUK';
                  // Menentukan aksen warna kiri, ikon, dan lencana pembeda antara kendaraan MASUK (biru) dan KELUAR (hijau emerald)
                  const leftBorderCls = isKeluar ? 'border-l-emerald-500' : 'border-l-sky-500';
                  const toneCls = isKeluar ? 'spct-tone-emerald' : 'spct-tone-sky';
                  const badgeCls = isKeluar ? 'spct-badge-emerald' : 'spct-badge-cyan';
                  const badgeLabel = isKeluar
                    ? t('dash.sensorHistoryBadgeOut', 'KELUAR')
                    : isMasuk
                      ? t('dash.sensorHistoryBadgeIn', 'MASUK')
                      : 'INFO';
                  const RowIcon = isKeluar ? LogOut : isMasuk ? LogIn : Info;
                  return (
                    <div
                      key={log.idLog}
                      className={`dashboard-card rounded-xl border border-l-[3px] ${leftBorderCls} px-4 py-3.5 flex items-start gap-3 transition-colors`}
                    >
                      <div className="mt-0.5 shrink-0">
                        <RowIcon className={`w-4 h-4 ${toneCls}`} strokeWidth={2} aria-hidden="true" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 mb-1">
                          <span className={`text-[10px] font-mono font-semibold px-2 py-0.5 rounded-md border ${badgeCls}`}>
                            {badgeLabel}
                          </span>
                          <span className="text-on-surface font-semibold font-mono text-xs">SLOT {slotKode}</span>
                          <span className="text-text-muted text-xs">· {translateLogEventType(log.jenisKejadian, lang)}</span>
                        </div>
                        <p className="text-xs sm:text-[13px] text-on-surface leading-relaxed mb-2">
                          {translateLogDetail(log.catatanDetail, lang)}
                        </p>
                        <div className="flex flex-wrap items-center gap-4 text-[11px] font-mono text-text-muted">
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3 h-3" strokeWidth={2} aria-hidden="true" />
                            <span>{waktuStr}</span>
                          </span>
                          <span className={`inline-flex items-center gap-1 font-medium ${toneCls}`}>
                            <Activity className="w-3 h-3" strokeWidth={2} aria-hidden="true" />
                            <span>{t('dash.sensorHistoryNormal', 'Aktivitas Normal')}</span>
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Footer Modal Riwayat Sensor */}
            <div className="px-5 py-3.5 border-t border-outline-variant/50 bg-surface-container-low flex items-center justify-between gap-2 shrink-0">
              <span className="font-mono text-xs text-text-muted tabular-nums">
                {filteredSensorActivityLogs.length} {t('dash.sensorHistoryCount', 'catatan aktivitas normal')}
              </span>
              <button
                type="button"
                onClick={() => setShowSensorHistoryModal(false)}
                className="spct-btn-secondary h-8 px-4 rounded-lg text-xs font-medium cursor-pointer"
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
