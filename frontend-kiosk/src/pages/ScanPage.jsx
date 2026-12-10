// Import hook useNavigate dari react-router-dom untuk navigasi antar halaman
import { useNavigate } from 'react-router-dom';
// Import hook useCallback, useEffect, useRef, dan useState dari react untuk mengelola state, polling IoT, dan status ALPR
import { useCallback, useEffect, useRef, useState } from 'react';
// Import komponen JenisKendaraanToggle dari folder components untuk tombol pengubah tipe kendaraan
import JenisKendaraanToggle from '../components/JenisKendaraanToggle';
// Import komponen AlprLiveFeed untuk menampilkan siaran langsung kamera dari alpr_microservice.py
import AlprLiveFeed from '../components/AlprLiveFeed';
// Import komponen IotModeBanner untuk menampilkan indikator mode FULL_APP vs IOT_DIORAMA dan status koneksi MQTT
import IotModeBanner from '../components/IotModeBanner';
// Import logo resmi Smart Parking
import logoSmartParking from '../assets/Logo.png';
// Import ikon vektor SVG modern standar Figma
import {
  AlertTriangleIcon,
  BanIcon,
  BikeIcon,
  CameraScanIcon,
  CarIcon,
  LoaderIcon,
  NetworkIcon,
  PlateBadgeIcon,
  RefreshIcon,
  ShuffleIcon,
  SwapIcon,
  VideoIcon,
  XIcon,
} from '../components/KioskIcons';

// Deklarasi fungsi komponen publik ScanPage untuk antarmuka pemindaian gerbang masuk
export default function ScanPage({ jenis = 'MOBIL' }) {
  // Inisialisasi fungsi navigate menggunakan hook useNavigate
  const navigate = useNavigate();
  // Evaluasi kondisi boolean apakah jenis kendaraan yang dipilih adalah motor
  const isMotor = jenis === 'MOTOR';
  // Penentuan label kamera siaran langsung berdasarkan tipe gerbang masuk
  const labelKamera = isMotor ? 'GATE_IN_02' : 'GATE_IN_01';

  // Inisialisasi state isScanning bertipe boolean untuk status proses pemindaian aktif
  const [isScanning, setIsScanning] = useState(false);
  // Inisialisasi state errorMsg bertipe string atau null untuk menyimpan pesan galat
  const [errorMsg, setErrorMsg] = useState(null);
  // Inisialisasi state teks status saat pemindaian berlangsung
  const [scanStatusText, setScanStatusText] = useState('MEMINDAI...');

  // State mode pemindaian: 'ALPR' (Kamera Laptop On-Demand) atau 'VIRTUAL' (Simulasi Plat Acak)
  const [scanMode, setScanMode] = useState(() => localStorage.getItem('spct_scan_mode') || 'ALPR');
  // State alamat URL Edge ALPR microservice laptop (default dari localStorage atau kosong untuk memakai konfigurasi backend)
  const [laptopUrl, setLaptopUrl] = useState(() => localStorage.getItem('spct_laptop_url') || '');
  // State untuk menampilkan modal konfigurasi IP laptop
  const [showConfigModal, setShowConfigModal] = useState(false);

  // State status integrasi diorama IoT (mode FULL_APP / IOT_DIORAMA, status MQTT, dan status penuh per kategori)
  const [iotStatus, setIotStatus] = useState({
    mode: 'FULL_APP',
    mqttConnected: false,
    fullMobil: false,
    fullMotor: false,
  });
  // Referensi ID event tombol masuk fisik terakhir yang sudah diproses agar tidak memicu navigasi ulang
  const lastHandledEventIdRef = useRef(null);
  // Referensi penanda bahwa baseline eventId awal saat halaman dibuka telah dicatat
  const hasInitializedEntryRef = useRef(false);
  // Referensi penanda bahwa state isScanning saat ini dipicu oleh tombol fisik ESP32
  const iotScanningRef = useRef(false);

  // Callback memoize untuk menerima pembaruan status mode IoT dari komponen IotModeBanner
  const handleIotStatusChange = useCallback((statusObj) => {
    setIotStatus(statusObj);
  }, []);

  // Mengevaluasi apakah sistem saat ini berjalan dalam mode perangkat fisik Diorama IoT
  const isIotDiorama = iotStatus.mode === 'IOT_DIORAMA';
  // Mengevaluasi apakah slot fisik diorama untuk kategori kendaraan aktif sudah penuh (0/2 tersedia)
  const isDioramaFull = isIotDiorama && (isMotor ? iotStatus.fullMotor : iotStatus.fullMobil);

  // Hook useEffect untuk melakukan polling event tombol masuk fisik (GET /api/iot/last-entry) tiap 500 ms saat mode IOT_DIORAMA
  useEffect(() => {
    // Jika bukan mode IOT_DIORAMA, bersihkan baseline referensi dan hentikan polling
    if (!isIotDiorama) {
      hasInitializedEntryRef.current = false;
      lastHandledEventIdRef.current = null;
      if (iotScanningRef.current) {
        iotScanningRef.current = false;
        setIsScanning(false);
      }
      return;
    }

    // Penanda siklus hidup efek agar tidak memperbarui state setelah unmount
    let isMounted = true;
    // Reset baseline setiap kali kategori gerbang (MOBIL/MOTOR) berganti agar event lama tidak terpicu ulang
    hasInitializedEntryRef.current = false;
    lastHandledEventIdRef.current = null;

    // Deklarasi fungsi asinkron pollLastEntry untuk membaca event masuk terbaru dari tombol fisik ESP32
    const pollLastEntry = async () => {
      try {
        // Mengirimkan permintaan HTTP GET tanpa cache ke endpoint event masuk diorama backend
        const res = await fetch('/api/iot/last-entry', { cache: 'no-store' });
        // Abaikan bila endpoint gagal atau komponen sudah dilepas
        if (!res.ok || !isMounted) return;
        // Mengurai payload JSON event masuk terakhir
        const entry = await res.json();
        // Membaca nilai eventId dari respons backend
        const currentEventId = entry?.eventId ?? null;

        // Pada eksekusi polling pertama saat halaman dibuka, simpan eventId awal sebagai baseline tanpa navigasi
        if (!hasInitializedEntryRef.current) {
          hasInitializedEntryRef.current = true;
          lastHandledEventIdRef.current = currentEventId;
          return;
        }

        // Abaikan apabila belum ada event baru atau eventId sudah pernah ditangani
        if (!currentEventId || currentEventId === lastHandledEventIdRef.current) {
          return;
        }

        // Menentukan kategori kendaraan dari event (berdasarkan jenisKendaraan atau indeks gate 1=MOBIL, 2=MOTOR)
        const eventJenis = entry.jenisKendaraan
          ? String(entry.jenisKendaraan).toUpperCase()
          : (entry.gate === 2 ? 'MOTOR' : (entry.gate === 1 ? 'MOBIL' : ''));

        // Abaikan event apabila bukan ditujukan untuk jenis gerbang Kiosk yang sedang dibuka
        if (eventJenis && eventJenis !== jenis.toUpperCase()) {
          return;
        }

        // Simpan eventId baru sebagai telah diproses agar tidak memicu reaksi berulang
        lastHandledEventIdRef.current = currentEventId;

        // Jika tombol fisik baru saja ditekan (status SCANNING), langsung bekukan frame kamera & tampilkan status memindai
        if (entry.status === 'SCANNING') {
          iotScanningRef.current = true;
          setErrorMsg(null);
          setScanStatusText('MEMINDAI KAMERA...');
          setIsScanning(true);
          return;
        }

        // Jika status alokasi tombol fisik SUKSES, arahkan otomatis ke halaman alokasi slot rute A*
        if (entry.status === 'SUKSES' && entry.slotDialokasikan) {
          iotScanningRef.current = false;
          setErrorMsg(null);
          navigate('/allocating', {
            state: {
              platNomor: entry.platNomor || 'DIORAMA',
              jenisKendaraan: jenis,
              slotDialokasikan: entry.slotDialokasikan,
              lantaiSlot: entry.lantaiSlot || null,
              gate: entry.gate || (isMotor ? 2 : 1),
              slotData: {
                idSlotDialokasikan: entry.slotDialokasikan,
                urutan: Array.isArray(entry.jalurRuteGraf) ? entry.jalurRuteGraf : [],
              },
              fromIotButton: true,
            },
          });
          return;
        }

        // Jika status adalah penolakan (BASEMENT_PENUH, KENDARAAN_SUDAH_DI_DALAM, TIMEOUT, atau error lainnya)
        if (entry.status && entry.status !== 'SUKSES') {
          // Lepaskan freeze kamera agar kembali live dan tampilkan pesan penolakan dari backend
          iotScanningRef.current = false;
          setIsScanning(false);
          setErrorMsg(
            entry.pesan ||
              (entry.status === 'BASEMENT_PENUH'
                ? `PARKIR PENUH (0/2 SLOT TERSEDIA) — Seluruh slot fisik ${isMotor ? 'Motor' : 'Mobil'} sedang terisi.`
                : `Akses gerbang masuk fisik ditolak (${entry.status}).`)
          );
        }
      } catch {
        // Abaikan kegagalan sementara saat polling background agar tidak mengganggu antarmuka
      }
    };

    // Panggil inisialisasi baseline segera saat mode IOT_DIORAMA aktif
    pollLastEntry();
    // Jadwalkan polling cepat setiap 500 ms agar klik tombol fisik langsung memicu freeze kamera secara instan
    const intervalId = setInterval(pollLastEntry, 500);

    // Membersihkan interval dan menandai unmount saat halaman ditutup atau dependensi berubah
    return () => {
      isMounted = false;
      clearInterval(intervalId);
    };
  }, [isIotDiorama, jenis, isMotor, navigate]);

  // Referensi status koneksi alpr_microservice.py
  const alprStatusRef = useRef({ checked: false, online: false, cameraOpen: false });
  const handleAlprStatusChange = useCallback((st) => {
    alprStatusRef.current = st;
  }, []);

  // Inisialisasi state customPlate bertipe string dengan nilai acak awal berformat plat nomor Indonesia
  const [customPlate, setCustomPlate] = useState(() => `B ${Math.floor(1000 + Math.random() * 9000)} SPCT`);

  // Deklarasi fungsi generateNewPlate untuk menghasilkan nomor plat simulasi baru secara acak
  const generateNewPlate = () => {
    const newPlate = `B ${Math.floor(1000 + Math.random() * 9000)} SPCT`;
    setCustomPlate(newPlate);
    return newPlate;
  };

  // Fungsi untuk mengganti mode pemindaian dan menyimpannya di localStorage
  const toggleScanMode = (mode) => {
    setScanMode(mode);
    localStorage.setItem('spct_scan_mode', mode);
    setErrorMsg(null);
  };

  // Fungsi untuk menyimpan pengaturan alamat IP laptop
  const simpanPengaturanLaptop = (e) => {
    e.preventDefault();
    let cleanUrl = laptopUrl.trim();
    if (cleanUrl && !cleanUrl.startsWith('http://') && !cleanUrl.startsWith('https://')) {
      cleanUrl = 'http://' + cleanUrl;
    }
    setLaptopUrl(cleanUrl);
    localStorage.setItem('spct_laptop_url', cleanUrl);
    setShowConfigModal(false);
  };

  // Deklarasi fungsi asinkron simulateCarArrival untuk memicu kedatangan kendaraan
  const simulateCarArrival = async () => {
    if (isScanning) return;
    setIsScanning(true);
    setErrorMsg(null);

    // ─────────────────────────────────────────────────────────────────
    // SKENARIO 1: MODE EDGE ALPR MICROSERVICE (YOLOv11s + TrOCR GPU)
    // ─────────────────────────────────────────────────────────────────
    if (scanMode === 'ALPR') {
      if (alprStatusRef.current.checked && !alprStatusRef.current.online) {
        setErrorMsg("alpr_microservice.py belum dibuka atau belum aktif. Silakan jalankan 'jalankan_microservice_alpr.bat' terlebih dahulu.");
        setIsScanning(false);
        return;
      }

      setScanStatusText('MEMINDAI KAMERA...');

      try {
        let normalizedLaptopUrl = (alprStatusRef.current.alprBaseUrl || laptopUrl || '').trim();
        if (normalizedLaptopUrl && !normalizedLaptopUrl.startsWith('http://') && !normalizedLaptopUrl.startsWith('https://')) {
          normalizedLaptopUrl = 'http://' + normalizedLaptopUrl;
        }

        const response = await fetch('/api/gate/trigger-scan', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            gerbang: 'MASUK',
            jenisKendaraan: jenis,
            laptopUrl: normalizedLaptopUrl || undefined
          })
        });

        const resData = await response.json();
        console.log('[ALPR RESPONSE]', resData);

        if (response.ok && resData.status === 'SUKSES' && resData.data) {
          const deteksiData = resData.data;
          navigate('/allocating', {
            state: {
              platNomor: deteksiData.platNomor,
              jenisKendaraan: jenis,
              slotDialokasikan: deteksiData.slotDialokasikan,
              slotData: {
                idSlotDialokasikan: deteksiData.slotDialokasikan,
                urutan: deteksiData.jalurRuteGraf
              }
            }
          });
          return;
        }

        if (resData.status === 'KAMERA_OFFLINE') {
          setErrorMsg(resData.pesan || 'Kamera ANPR gerbang ini sedang NON-AKTIF / OFFLINE di Dashboard. Silakan aktifkan kamera terlebih dahulu.');
          setIsScanning(false);
          return;
        }

        if (resData.status === 'TIMEOUT') {
          setErrorMsg('Waktu pemindaian kamera habis (15 detik). Plat nomor tidak terdeteksi oleh webcam laptop. Silakan coba lagi.');
          setIsScanning(false);
          return;
        }

        if (resData.status === 'MICROSERVICE_UNREACHABLE') {
          setErrorMsg(resData.pesan || "alpr_microservice.py belum terhubung. Pastikan 'jalankan_microservice_alpr.bat' sudah dijalankan.");
          setIsScanning(false);
          return;
        }

        if (resData.status === 'KENDARAAN_SUDAH_DI_DALAM') {
          setErrorMsg(resData.pesan || resData.data?.pesanKeterangan || 'Akses ditolak: Kendaraan dengan plat nomor ini masih berada di dalam basement dan belum keluar/lunas.');
          setIsScanning(false);
          return;
        }

        if (resData.status === 'BASEMENT_PENUH') {
          setErrorMsg(resData.pesan || resData.data?.pesanKeterangan || 'Maaf, seluruh slot parkir sedang penuh.');
          setIsScanning(false);
          return;
        }

        setErrorMsg(resData.pesan || resData.data?.pesanKeterangan || resData.pesanKeterangan || `Gagal memproses kedatangan: ${resData.status}`);
        setIsScanning(false);
      } catch (err) {
        console.error('Gagal terhubung ke server:', err);
        setErrorMsg('Koneksi ke backend Spring Boot gagal. Pastikan server aktif.');
        setIsScanning(false);
      }
      return;
    }

    // ─────────────────────────────────────────────────────────────────
    // SKENARIO 2: MODE SIMULASI VIRTUAL (PLAT ACAK TANPA KAMERA LAPTOP)
    // ─────────────────────────────────────────────────────────────────
    setScanStatusText('MEMINDAI PLAT...');
    const activePlate = customPlate || `B ${Math.floor(1000 + Math.random() * 9000)} SPCT`;

    try {
      const response = await fetch(`/api/gate/masuk?platNomor=${encodeURIComponent(activePlate)}&jenisKendaraan=${jenis}&confidence=1.0`, {
        method: 'POST',
      });

      const data = await response.json().catch(() => null);
      console.log('Response dari Backend:', data);

      if (!response.ok || (data && data.status && data.status !== 'SUKSES')) {
        setErrorMsg(data?.pesanKeterangan || data?.pesan || `Akses ditolak oleh server (HTTP ${response.status}).`);
        setIsScanning(false);
        return;
      }

      navigate('/allocating', {
        state: {
          platNomor: activePlate,
          jenisKendaraan: jenis,
          slotDialokasikan: data.slotDialokasikan,
          slotData: {
            idSlotDialokasikan: data.slotDialokasikan,
            urutan: data.jalurRuteGraf
          }
        }
      });
    } catch (error) {
      console.error('Gagal terhubung ke server:', error);
      setErrorMsg('Koneksi ke Server SPCT Gagal. Pastikan Backend menyala.');
      setIsScanning(false);
    }
  };

  return (
    <div className="min-h-screen w-screen flex flex-col relative overflow-hidden text-slate-100 select-none">
      {/* Cahaya latar ambient halus bertema hijau-biru eco-tech */}
      <div className="pointer-events-none fixed inset-0 z-0">
        <div className="absolute -top-32 left-1/4 w-[480px] h-[480px] rounded-full bg-emerald-500/[0.09] blur-[120px]" />
        <div className="absolute -bottom-32 right-1/4 w-[480px] h-[480px] rounded-full bg-sky-500/[0.09] blur-[120px]" />
      </div>

      {/* Header navigasi arsitektural konsisten dengan tinggi kontrol seragam h-9 rounded-lg */}
      <header className="kiosk-header relative z-20 w-full px-5 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
        {/* Identitas brand & sakelar mode pemindaian */}
        <div className="flex items-center gap-3.5">
          <div className="flex items-center gap-2.5 pr-3.5 border-r border-white/10">
            <img src={logoSmartParking} alt="Smart Parking" className="w-8 h-8 object-contain" />
            <div className="hidden sm:flex flex-col leading-tight">
              <span className="text-sm font-semibold tracking-tight text-white">Smart Parking</span>
              <span className="text-[10px] font-mono font-medium text-emerald-400 tracking-wider uppercase">Gerbang Masuk</span>
            </div>
          </div>

          {/* Toggle Pilihan Mode: Kamera ALPR Laptop vs Simulasi Virtual */}
          <div className="kiosk-pill h-9 inline-flex items-center gap-1 p-1 rounded-lg text-xs">
            <button
              type="button"
              onClick={() => toggleScanMode('ALPR')}
              className={`h-7 px-3 rounded-md inline-flex items-center gap-1.5 transition-colors duration-150 cursor-pointer ${
                scanMode === 'ALPR'
                  ? 'kiosk-seg-entry font-semibold'
                  : 'border border-transparent font-medium text-slate-400 hover:text-slate-100 hover:bg-white/[0.05]'
              }`}
            >
              <VideoIcon className="w-3.5 h-3.5 shrink-0" />
              <span>Kamera ALPR</span>
            </button>
            <button
              type="button"
              onClick={() => toggleScanMode('VIRTUAL')}
              className={`h-7 px-3 rounded-md inline-flex items-center gap-1.5 transition-colors duration-150 cursor-pointer ${
                scanMode === 'VIRTUAL'
                  ? 'kiosk-seg-sky font-semibold'
                  : 'border border-transparent font-medium text-slate-400 hover:text-slate-100 hover:bg-white/[0.05]'
              }`}
            >
              <ShuffleIcon className="w-3.5 h-3.5 shrink-0" />
              <span>Plat Acak</span>
            </button>
          </div>
        </div>

        {/* Kontrol indikator mode IoT, konfigurasi IP, tipe kendaraan, switch gerbang, dan identitas kamera */}
        <div className="flex items-center gap-2 flex-wrap">
          {/* Lencana indikator mode FULL_APP vs IOT_DIORAMA dan status koneksi broker MQTT */}
          <IotModeBanner jenis={jenis} onStatusChange={handleIotStatusChange} />

          {scanMode === 'ALPR' && (
            <button
              type="button"
              onClick={() => setShowConfigModal(true)}
              className="kiosk-btn-secondary h-9 px-3 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              title="Atur Alamat IP Laptop"
            >
              <NetworkIcon className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <span className="font-mono text-[11px]">{laptopUrl ? laptopUrl.replace(/https?:\/\//, '') : 'IP: Default'}</span>
            </button>
          )}

          <JenisKendaraanToggle jenis={jenis} onChange={(j) => navigate(j === 'MOTOR' ? '/motor' : '/')} />

          <button
            type="button"
            onClick={() => navigate(isMotor ? '/exit/motor' : '/exit')}
            className="kiosk-btn-secondary h-9 px-3 rounded-lg inline-flex items-center gap-1.5 cursor-pointer text-xs font-medium"
          >
            <SwapIcon className="w-3.5 h-3.5 text-rose-400 shrink-0" />
            <span>Switch to Exit</span>
          </button>

          <div className="kiosk-pill h-9 inline-flex items-center gap-2 text-slate-200 px-3 rounded-lg text-xs font-mono font-semibold">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
            <VideoIcon className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>{labelKamera}</span>
          </div>
        </div>
      </header>

      {/* Konten utama kartu terminal kiosk */}
      <main className="flex-1 flex flex-col items-center justify-center gap-4 px-5 sm:px-6 py-6 relative z-10 overflow-y-auto">
        {/* Banner peringatan kapasitas penuh khusus saat mode IOT_DIORAMA dan slot fisik kategori aktif terisi 2/2 */}
        {isDioramaFull && (
          <div className="w-full max-w-[540px] rounded-xl bg-rose-500/[0.12] border border-rose-500/40 px-4 py-3 flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-rose-500/15 border border-rose-500/35 flex items-center justify-center shrink-0">
              <BanIcon className="w-4 h-4 text-rose-400" />
            </div>
            <div className="flex flex-col text-left leading-snug">
              <span className="text-xs font-semibold tracking-wider uppercase text-rose-200">
                PARKIR PENUH (0/2 SLOT TERSEDIA)
              </span>
              <span className="text-xs text-rose-200/80">
                Seluruh slot fisik {isMotor ? 'Motor' : 'Mobil'} pada diorama telah terisi. Mohon tunggu kendaraan keluar.
              </span>
            </div>
          </div>
        )}

        <div className="kiosk-surface relative w-full max-w-[540px] rounded-2xl p-6 sm:p-7 flex flex-col items-center overflow-hidden">
          <div className="absolute top-0 inset-x-10 h-px bg-gradient-to-r from-transparent via-emerald-500/50 to-transparent" />

          {/* Label konteks gerbang & kendaraan */}
          <div className="inline-flex items-center gap-1.5 h-7 px-3 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 text-[11px] font-mono font-semibold tracking-wider uppercase mb-5">
            {isMotor ? <BikeIcon className="w-3.5 h-3.5" /> : <CarIcon className="w-3.5 h-3.5" />}
            <span>Gerbang Masuk · {isMotor ? 'Motor' : 'Mobil'}</span>
          </div>

          {/* Bingkai visual bidikan kamera pemindai (scanner viewport) */}
          <div className={`relative w-full aspect-[16/9] rounded-xl bg-[#0b1016] border border-white/[0.08] mb-6 flex items-center justify-center overflow-hidden ${
            scanMode === 'ALPR' ? '' : 'kiosk-scan-grid'
          }`}>
            {scanMode === 'ALPR' ? (
              <AlprLiveFeed
                laptopUrl={laptopUrl}
                isMotor={isMotor}
                accent="emerald"
                frozen={isScanning}
                onStatusChange={handleAlprStatusChange}
              />
            ) : (
              <>
                {isScanning && (
                  <div className="absolute left-4 right-4 h-[2px] bg-gradient-to-r from-transparent via-emerald-400 to-transparent animate-scan-sweep z-20" />
                )}

                <div className="relative z-10 flex flex-col items-center gap-2 px-5 text-center">
                  <div className={`w-14 h-14 rounded-xl flex items-center justify-center border transition-colors duration-200 ${
                    isScanning
                      ? 'bg-emerald-500/15 border-emerald-500/45 text-emerald-300'
                      : 'bg-white/[0.03] border-white/[0.09] text-emerald-400/85'
                  }`}>
                    {isMotor ? <BikeIcon className="w-7 h-7" /> : <CarIcon className="w-7 h-7" />}
                  </div>
                  <span className="text-xs font-medium text-slate-300 mt-1">
                    {isScanning ? 'Memproses alokasi slot parkir...' : 'Mode simulasi plat nomor acak siap digunakan'}
                  </span>
                </div>
              </>
            )}
          </div>

          {/* Bagian teks instruksi, error, simulasi plat, dan tombol aksi */}
          <div className="text-center flex flex-col gap-4 w-full">
            <div>
              <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-white">
                {isScanning ? scanStatusText : (isDioramaFull ? 'PARKIR PENUH' : 'SILAKAN MAJU')}
              </h1>
              <p className="text-[13px] text-slate-400 mt-1">
                {isScanning
                  ? 'Mohon tunggu, sistem sedang memverifikasi kendaraan Anda'
                  : isDioramaFull
                    ? `Kapasitas diorama ${isMotor ? 'Motor' : 'Mobil'} penuh (0/2 slot tersedia)`
                    : isIotDiorama
                      ? 'Tekan Push Button fisik pada Diorama ESP32 atau tekan tombol pemindaian di bawah'
                      : 'Posisikan kendaraan di depan kamera lalu tekan tombol pemindaian'}
              </p>
            </div>

            {/* Tampilan pesan galat */}
            {errorMsg && (
              <div className="text-rose-200 bg-rose-500/[0.09] p-3.5 rounded-xl border border-rose-500/30 text-xs flex flex-col items-center gap-2.5 text-center">
                <div className="flex items-start gap-2">
                  <AlertTriangleIcon className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  <span className="font-medium leading-relaxed">{errorMsg}</span>
                </div>
                {scanMode === 'ALPR' && (
                  <button
                    type="button"
                    onClick={() => toggleScanMode('VIRTUAL')}
                    className="h-7 px-3 rounded-lg text-[11px] font-semibold bg-rose-500/15 hover:bg-rose-500/25 text-rose-200 border border-rose-500/35 transition-colors cursor-pointer"
                  >
                    Gunakan Mode Plat Acak (Offline)
                  </button>
                )}
              </div>
            )}

            {/* Kartu lencana plat nomor simulasi (hanya tampil jika mode VIRTUAL) */}
            {scanMode === 'VIRTUAL' && (
              <div className="flex items-center justify-between bg-[#0b1016] border border-white/[0.08] rounded-xl px-4 py-2.5">
                <div className="flex items-center gap-2.5">
                  <PlateBadgeIcon className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span className="text-xs font-medium text-slate-400">Plat Simulasi:</span>
                  <span className="font-mono font-semibold text-white text-sm tracking-wider bg-white/[0.05] px-2.5 py-0.5 rounded-md border border-white/[0.09]">
                    {customPlate}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={generateNewPlate}
                  className="kiosk-btn-secondary h-8 px-3 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  title="Acak Plat Lain"
                >
                  <RefreshIcon className="w-3.5 h-3.5 text-sky-400" />
                  <span>Acak</span>
                </button>
              </div>
            )}

            {/* Tombol pemicu pemindaian kendaraan */}
            <button
              type="button"
              onClick={simulateCarArrival}
              disabled={isScanning}
              className="kiosk-btn-entry h-11 px-5 rounded-xl w-full flex items-center justify-center gap-2 cursor-pointer disabled:opacity-65 disabled:cursor-wait"
            >
              {isScanning ? (
                <LoaderIcon className="w-4 h-4 animate-spin" />
              ) : (
                <CameraScanIcon className="w-4 h-4" />
              )}
              <span className="font-semibold text-sm tracking-wide">
                {isScanning
                  ? 'Memindai Plat Kendaraan...'
                  : (scanMode === 'ALPR'
                      ? (isMotor ? 'Scan Plat Motor Masuk (Kamera)' : 'Scan Plat Mobil Masuk (Kamera)')
                      : (isMotor ? 'Simulasi Motor Masuk (Acak)' : 'Simulasi Mobil Masuk (Acak)'))}
              </span>
            </button>
          </div>
        </div>
      </main>

      {/* Modal Pengaturan Alamat IP Edge ALPR Laptop */}
      {showConfigModal && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="kiosk-surface rounded-2xl p-6 w-full max-w-md text-slate-100">
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-white/[0.08]">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-sky-500/12 border border-sky-500/25 flex items-center justify-center">
                  <NetworkIcon className="w-4 h-4 text-sky-400" />
                </div>
                <h3 className="font-semibold text-base">Konfigurasi Kamera Laptop</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowConfigModal(false)}
                aria-label="Tutup modal"
                className="w-8 h-8 rounded-lg hover:bg-white/[0.08] flex items-center justify-center text-slate-400 hover:text-white transition-colors cursor-pointer"
              >
                <XIcon className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-400 mb-4 leading-relaxed">
              Jika kamera dijalankan di laptop lain dalam satu Wi-Fi, masukkan alamat IP laptop tersebut (port 5001). Contoh:{' '}
              <code className="text-sky-300 font-mono bg-white/[0.06] px-1.5 py-0.5 rounded">http://192.168.1.15:5001</code>.
            </p>

            <form onSubmit={simpanPengaturanLaptop} className="flex flex-col gap-4">
              <div>
                <label className="text-xs font-medium text-slate-300 block mb-1.5">URL Edge ALPR Laptop</label>
                <input
                  type="text"
                  placeholder="http://127.0.0.1:5001 (Kosongkan untuk default)"
                  value={laptopUrl}
                  onChange={(e) => setLaptopUrl(e.target.value)}
                  className="w-full h-10 bg-[#0b1016] border border-white/[0.11] rounded-lg px-3.5 text-sm font-mono text-sky-300 focus:outline-none focus:border-emerald-500/70 focus:ring-2 focus:ring-emerald-500/15 transition-colors"
                />
              </div>

              <div className="flex justify-end gap-2 mt-1">
                <button
                  type="button"
                  onClick={() => setShowConfigModal(false)}
                  className="kiosk-btn-secondary h-9 px-4 rounded-lg text-xs font-medium cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="kiosk-btn-entry h-9 px-4 rounded-lg text-xs font-semibold cursor-pointer"
                >
                  Simpan Pengaturan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
