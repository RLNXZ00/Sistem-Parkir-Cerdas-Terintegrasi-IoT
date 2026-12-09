// Import hook useLocation dan useNavigate dari react-router-dom untuk navigasi antar halaman
import { useLocation, useNavigate } from 'react-router-dom';
// Import hook useCallback, useEffect, useRef, dan useState dari react untuk manajemen state, efek, dan kamera
import { useCallback, useEffect, useRef, useState } from 'react';
// Import komponen JenisKendaraanToggle dari folder components untuk seleksi jenis kendaraan
import JenisKendaraanToggle from '../components/JenisKendaraanToggle';
// Import komponen PanelSimulasiExit untuk mode Antrean FIFO
import PanelSimulasiExit from '../components/PanelSimulasiExit';
// Import komponen AlprLiveFeed untuk menampilkan siaran langsung kamera dari alpr_microservice.py
import AlprLiveFeed from '../components/AlprLiveFeed';
// Import logo resmi Smart Parking
import logoSmartParking from '../assets/Logo.png';

// Deklarasi fungsi komponen publik ExitScanPage untuk memproses pemindaian gerbang keluar
export default function ExitScanPage({ jenis = 'MOBIL' }) {
  const navigate = useNavigate();
  const location = useLocation();
  const isMotor = jenis === 'MOTOR';
  const labelKamera = isMotor ? 'GATE_EXIT_02' : 'GATE_EXIT_01';

  const [isScanning, setIsScanning] = useState(false);
  const [isSubmittingExit, setIsSubmittingExit] = useState(false);
  const [errorMsg, setErrorMsg] = useState(null);
  const [scanStatusText, setScanStatusText] = useState('MEMPROSES...');

  // State hasil plat yang sudah terdeteksi oleh kamera ALPR (pulihkan bila kembali dari tombol Coba Lagi)
  const [detectedPlate, setDetectedPlate] = useState(() => location.state?.retryDetectedPlate || null);

  // State mode pemindaian keluar: 'ALPR' (Kamera) atau 'VIRTUAL' (Antrean FIFO)
  const [scanMode, setScanMode] = useState(() => localStorage.getItem('spct_scan_mode') || 'ALPR');
  const [laptopUrl, setLaptopUrl] = useState(() => localStorage.getItem('spct_laptop_url') || '');
  const [showConfigModal, setShowConfigModal] = useState(false);

  // Referensi status koneksi alpr_microservice.py
  const alprStatusRef = useRef({ checked: false, online: false, cameraOpen: false, alprBaseUrl: '' });
  const handleAlprStatusChange = useCallback((st) => {
    alprStatusRef.current = st;
  }, []);

  // Daftar antrean kendaraan aktif untuk mode VIRTUAL (Antrean FIFO)
  const [antrean, setAntrean] = useState([]);
  const [isLoadingAntrean, setIsLoadingAntrean] = useState(true);

  // Parameter simulasi saldo e-wallet dan durasi parkir
  const [saldo, setSaldo] = useState(() =>
    location.state?.retrySaldo !== undefined ? location.state.retrySaldo : 50000
  );
  const [durasiSimulasi, setDurasiSimulasi] = useState(() => {
    if (location.state?.retryDurasi !== undefined) return Number(location.state.retryDurasi);
    const durasiTersimpan = localStorage.getItem('spct_exit_durasi_simulasi');
    return durasiTersimpan !== null ? Number(durasiTersimpan) : 0;
  });

  // Reset plat terdeteksi hanya saat jenis kendaraan gerbang benar-benar berubah (bukan saat mount dari Coba Lagi)
  const prevJenisRef = useRef(jenis);
  useEffect(() => {
    if (prevJenisRef.current !== jenis) {
      prevJenisRef.current = jenis;
      setDetectedPlate(null);
      setErrorMsg(null);
    }
  }, [jenis]);

  const ubahDurasiSimulasi = (nilaiDurasi) => {
    setDurasiSimulasi(Number(nilaiDurasi));
    localStorage.setItem('spct_exit_durasi_simulasi', String(nilaiDurasi));
  };

  const toggleScanMode = (mode) => {
    setScanMode(mode);
    localStorage.setItem('spct_scan_mode', mode);
    setDetectedPlate(null);
    setErrorMsg(null);
  };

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

  // Memuat data antrean kendaraan keluar secara periodik setiap 2 detik
  useEffect(() => {
    const fetchAntrean = async () => {
      try {
        const res = await fetch(`/api/gate/antrean-keluar?jenisKendaraan=${jenis}`);
        if (res.ok) {
          const data = await res.json();
          setAntrean(data);
        }
      } catch (err) {
        console.error('Gagal memuat antrean kendaraan keluar:', err);
      } finally {
        setIsLoadingAntrean(false);
      }
    };

    fetchAntrean();
    const interval = setInterval(fetchAntrean, 2000);
    return () => clearInterval(interval);
  }, [jenis]);

  const kendaraanTerdepan = antrean.length > 0 ? antrean[0] : null;
  const tombolNonaktif = isScanning || (scanMode === 'VIRTUAL' && !kendaraanTerdepan && antrean.length === 0);

  // Memeriksa apakah plat yang terdeteksi kamera ada di database parkir aktif sebelum membuka Simulasi Exit
  const verifikasiPlatDiDatabase = async (platTerdeteksi) => {
    setScanStatusText('MEMERIKSA DATABASE...');
    const normalisasi = (str) => (str || '').toUpperCase().replace(/\s+/g, '');
    const targetNorm = normalisasi(platTerdeteksi);

    // 1. Prioritas: panggil endpoint khusus GET /api/gate/cek-plat
    try {
      const res = await fetch(
        `/api/gate/cek-plat?platNomor=${encodeURIComponent(platTerdeteksi)}&jenisKendaraan=${encodeURIComponent(jenis)}`,
        { cache: 'no-store' }
      );
      if (res.ok) {
        const data = await res.json();
        return data;
      }
      // Jika endpoint belum tersedia (HTTP 404 sebelum backend di-restart), lanjut ke fallback /api/gate/antrean-keluar
      if (res.status !== 404) {
        return {
          ditemukan: false,
          status: 'ERROR',
          pesan: `Gagal memeriksa database kendaraan (HTTP ${res.status}).`,
        };
      }
    } catch {
      return {
        ditemukan: false,
        status: 'ERROR',
        pesan: 'Koneksi ke Server SPCT Gagal saat memeriksa database kendaraan.',
      };
    }

    // 2. Fallback kompatibel: cocokkan dengan seluruh daftar kendaraan aktif dari GET /api/gate/antrean-keluar
    try {
      const resAll = await fetch('/api/gate/antrean-keluar', { cache: 'no-store' });
      if (!resAll.ok) {
        return {
          ditemukan: false,
          status: 'ERROR',
          pesan: `Gagal memeriksa database kendaraan (HTTP ${resAll.status}).`,
        };
      }
      const semuaAktif = await resAll.json();
      const cocok = Array.isArray(semuaAktif)
        ? semuaAktif.find((item) => normalisasi(item.platNomor) === targetNorm)
        : null;

      if (!cocok) {
        return {
          ditemukan: false,
          status: 'KENDARAAN_TIDAK_DITEMUKAN',
          platNomor: platTerdeteksi,
          pesan: `Kendaraan dengan plat ${platTerdeteksi} tidak ditemukan di database parkir aktif.`,
        };
      }

      if (cocok.jenisKendaraan && cocok.jenisKendaraan.toUpperCase() !== jenis.toUpperCase()) {
        return {
          ditemukan: false,
          status: 'JENIS_KENDARAAN_MISMATCH',
          platNomor: cocok.platNomor,
          pesan: `Ketidaksesuaian gerbang: Kendaraan ${cocok.platNomor} bertipe ${cocok.jenisKendaraan}, bukan gerbang keluar ${jenis}.`,
        };
      }

      return {
        ditemukan: true,
        status: 'DITEMUKAN',
        platNomor: cocok.platNomor,
        idSlot: cocok.idSlot,
      };
    } catch {
      return {
        ditemukan: false,
        status: 'ERROR',
        pesan: 'Koneksi ke Server SPCT Gagal saat memeriksa database kendaraan.',
      };
    }
  };

  // Memproses pembayaran & keluar gerbang setelah plat terdeteksi oleh kamera ALPR dan simulasi diatur
  const prosesKeluarSetelahDeteksi = async () => {
    if (!detectedPlate || isSubmittingExit) return;
    setIsSubmittingExit(true);
    setErrorMsg(null);

    try {
      const response = await fetch('/api/gate/keluar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          platNomor: detectedPlate.platNomor,
          jenisKendaraan: jenis,
          saldoEwallet: Number(saldo),
          durasiMenit: Number(durasiSimulasi)
        })
      });

      const data = await response.json().catch(() => null);
      console.log('[EXIT CHECKOUT RESPONSE]', detectedPlate, data);

      if (response.status === 402 || data?.status === 'SALDO_KURANG') {
        navigate('/exit/failed', {
          state: {
            data,
            jenisKendaraan: jenis,
            detectedPlate,
            saldo,
            durasiSimulasi,
          }
        });
        return;
      }

      if (!response.ok || (data && data.status && data.status !== 'SUKSES')) {
        setErrorMsg(data?.pesan || data?.pesanKeterangan || `Server error: ${response.status}`);
        setIsSubmittingExit(false);
        return;
      }

      navigate('/exit/success', { state: { data, jenisKendaraan: jenis } });
    } catch (err) {
      console.error('Gagal memproses pembayaran keluar:', err);
      setErrorMsg('Koneksi ke Server SPCT Gagal.');
      setIsSubmittingExit(false);
    }
  };

  // Memindai plat dari kamera (ALPR) atau memproses langsung antrean terdepan (VIRTUAL FIFO)
  const simulateExitArrival = async () => {
    if (isScanning) return;
    setIsScanning(true);
    setErrorMsg(null);

    // ─────────────────────────────────────────────────────────────────
    // SKENARIO 1: MODE KAMERA ALPR (alpr_microservice.py -> CEK DB -> SIMULASI EXIT)
    // ─────────────────────────────────────────────────────────────────
    if (scanMode === 'ALPR') {
      if (alprStatusRef.current.checked && !alprStatusRef.current.online) {
        setErrorMsg("alpr_microservice.py belum dibuka atau belum aktif. Silakan jalankan 'jalankan_microservice_alpr.bat' terlebih dahulu.");
        setIsScanning(false);
        return;
      }

      setScanStatusText('MEMINDAI KAMERA ALPR...');

      try {
        let baseUrl = (laptopUrl || '').trim() || alprStatusRef.current.alprBaseUrl || 'http://127.0.0.1:5001';
        if (!/^https?:\/\//i.test(baseUrl)) baseUrl = 'http://' + baseUrl;
        baseUrl = baseUrl.replace(/\/+$/, '');

        const response = await fetch(`${baseUrl}/api/alpr/scan`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            gerbang: 'KELUAR',
            jenis,
            timeout: 15,
          })
        });

        const alprRes = await response.json().catch(() => ({}));
        console.log('[ALPR EXIT DETECT]', alprRes);

        if (response.ok && alprRes.status === 'SUKSES' && (alprRes.formatted || alprRes.platNomor)) {
          const platHasil = alprRes.formatted || alprRes.platNomor;
          const cekDb = await verifikasiPlatDiDatabase(platHasil);
          if (!cekDb.ditemukan) {
            setDetectedPlate(null);
            setErrorMsg(cekDb.pesan || `Kendaraan dengan plat ${platHasil} tidak ditemukan di database.`);
            setIsScanning(false);
            return;
          }
          setDetectedPlate({
            platNomor: cekDb.platNomor || platHasil,
            idSlot: cekDb.idSlot || null,
            confidence: alprRes.confidence ?? 0.95,
          });
          setIsScanning(false);
          return;
        }

        if (response.status === 408 || alprRes.status === 'TIMEOUT') {
          setErrorMsg('Waktu pemindaian kamera habis (15 detik). Plat keluar tidak terdeteksi oleh kamera.');
          setIsScanning(false);
          return;
        }

        setErrorMsg(alprRes.pesan || `Gagal memindai plat dari kamera ALPR (${alprRes.status || response.status}).`);
        setIsScanning(false);
      } catch (err) {
        console.error('Gagal terhubung ke microservice ALPR:', err);
        setErrorMsg("alpr_microservice.py belum terhubung. Pastikan 'jalankan_microservice_alpr.bat' sudah dijalankan.");
        setIsScanning(false);
      }
      return;
    }

    // ─────────────────────────────────────────────────────────────────
    // SKENARIO 2: MODE SIMULASI VIRTUAL (ANTREAN FIFO DARI PARKIRAN)
    // ─────────────────────────────────────────────────────────────────
    if (!kendaraanTerdepan && antrean.length === 0) {
      setErrorMsg('Tidak ada kendaraan yang sedang parkir di dalam area parkir.');
      setIsScanning(false);
      return;
    }

    setScanStatusText('MEMPROSES KELUAR...');
    const platKeluar = kendaraanTerdepan ? kendaraanTerdepan.platNomor : 'QUEUE';

    try {
      const response = await fetch('/api/gate/keluar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          platNomor: platKeluar,
          jenisKendaraan: jenis,
          saldoEwallet: Number(saldo),
          durasiMenit: Number(durasiSimulasi)
        })
      });

      const data = await response.json();
      console.log('Response dari Backend (Exit):', data);

      if (response.status === 402 || data.status === 'SALDO_KURANG') {
        navigate('/exit/failed', { state: { data, jenisKendaraan: jenis } });
        return;
      }

      if (!response.ok) {
        setErrorMsg(data.pesan || data.pesanKeterangan || `Server error: ${response.status}`);
        setIsScanning(false);
        return;
      }

      navigate('/exit/success', { state: { data, jenisKendaraan: jenis } });
    } catch (error) {
      console.error('Gagal terhubung ke server:', error);
      setErrorMsg('Koneksi ke Server SPCT Gagal.');
      setIsScanning(false);
    }
  };

  return (
    <div className="min-h-screen w-screen flex flex-col relative overflow-hidden text-slate-100 select-none">
      {/* Cahaya latar ambient halus bertema rose-coral untuk gerbang keluar */}
      <div className="pointer-events-none fixed inset-0 z-0">
        <div className="absolute -top-32 left-1/4 w-[480px] h-[480px] rounded-full bg-rose-500/[0.09] blur-[120px]" />
        <div className="absolute -bottom-32 right-1/4 w-[480px] h-[480px] rounded-full bg-amber-500/[0.06] blur-[120px]" />
      </div>

      {/* Header navigasi modern dengan struktur identik gerbang masuk */}
      <header className="kiosk-header relative z-20 w-full px-6 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2.5 pr-3 border-r border-white/10">
            <img src={logoSmartParking} alt="Smart Parking" className="w-8 h-8 object-contain" />
            <div className="hidden sm:flex flex-col leading-tight">
              <span className="text-sm font-bold tracking-tight text-white">Smart Parking</span>
              <span className="text-[10px] font-medium text-rose-400 tracking-wider uppercase">Gerbang Keluar</span>
            </div>
          </div>

          {/* Toggle Pilihan Mode Keluar: Kamera ALPR Laptop vs Antrean FIFO Virtual */}
          <div className="kiosk-pill flex items-center p-1 rounded-full text-xs">
            <button
              type="button"
              onClick={() => toggleScanMode('ALPR')}
              className={`px-3.5 py-1.5 rounded-full flex items-center gap-1.5 font-semibold transition-all duration-200 cursor-pointer ${
                scanMode === 'ALPR'
                  ? 'bg-rose-600 text-white shadow-[0_0_16px_rgba(244,63,94,0.38)]'
                  : 'text-slate-400 hover:text-slate-100 hover:bg-white/[0.05]'
              }`}
            >
              <span className="material-symbols-outlined text-[16px]">videocam</span>
              <span>Kamera ALPR (Laptop)</span>
            </button>
            <button
              type="button"
              onClick={() => toggleScanMode('VIRTUAL')}
              className={`px-3.5 py-1.5 rounded-full flex items-center gap-1.5 font-semibold transition-all duration-200 cursor-pointer ${
                scanMode === 'VIRTUAL'
                  ? 'bg-white/15 text-rose-200 border border-rose-400/30'
                  : 'text-slate-400 hover:text-slate-100 hover:bg-white/[0.05]'
              }`}
            >
              <span className="material-symbols-outlined text-[16px]">queue</span>
              <span>Antrean FIFO</span>
            </button>
          </div>
        </div>

        {/* Kontrol konfigurasi IP, tipe kendaraan, switch gerbang, dan identitas kamera */}
        <div className="flex items-center gap-2.5 flex-wrap">
          {scanMode === 'ALPR' && (
            <button
              type="button"
              onClick={() => setShowConfigModal(true)}
              className="kiosk-pill hover:bg-white/[0.08] text-slate-300 hover:text-white px-3.5 py-1.5 rounded-full text-xs font-medium flex items-center gap-1.5 transition-all cursor-pointer"
              title="Atur Alamat IP Laptop"
            >
              <span className="material-symbols-outlined text-[16px] text-rose-400">settings_ethernet</span>
              <span className="font-mono text-[11px]">{laptopUrl ? laptopUrl.replace(/https?:\/\//, '') : 'IP Laptop: Default'}</span>
            </button>
          )}

          <JenisKendaraanToggle jenis={jenis} accent="red" onChange={(j) => navigate(j === 'MOTOR' ? '/exit/motor' : '/exit')} />

          <button
            type="button"
            onClick={() => navigate(isMotor ? '/motor' : '/')}
            className="kiosk-pill hover:bg-white/[0.09] text-slate-200 hover:text-white px-4 py-1.5 rounded-full flex items-center gap-1.5 transition-all cursor-pointer text-xs font-semibold"
          >
            <span className="material-symbols-outlined text-[17px] text-emerald-400">swap_horiz</span>
            <span>Switch to Entrance</span>
          </button>

          <div className="kiosk-pill flex items-center gap-2 text-slate-200 px-3.5 py-1.5 rounded-full text-xs font-mono font-semibold">
            <span className="w-2 h-2 rounded-full bg-rose-400 shadow-[0_0_8px_#fb7185] animate-pulse" />
            <span className="material-symbols-outlined text-[16px] text-rose-400">videocam</span>
            <span>{labelKamera}</span>
          </div>
        </div>
      </header>

      {/* Panel simulasi mengambang hanya tampil pada mode Antrean FIFO */}
      {scanMode === 'VIRTUAL' && (
        <PanelSimulasiExit
          saldo={saldo}
          setSaldo={setSaldo}
          durasi={durasiSimulasi}
          setDurasi={ubahDurasiSimulasi}
        />
      )}

      {/* Konten utama kartu terminal kiosk keluar */}
      <main className="flex-1 flex items-center justify-center px-6 py-6 relative z-10 overflow-y-auto">
        <div className="kiosk-surface relative w-full max-w-[540px] rounded-3xl p-7 sm:p-8 flex flex-col items-center overflow-hidden">
          {/* Aksen garis tipis bercahaya di bagian atas kartu */}
          <div className="absolute top-0 inset-x-10 h-[2px] bg-gradient-to-r from-transparent via-rose-400/70 to-transparent" />

          {/* Label konteks gerbang & kendaraan */}
          <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-rose-500/10 border border-rose-400/25 text-rose-300 text-[11px] font-semibold tracking-widest uppercase mb-5">
            <span className="material-symbols-outlined text-[15px]">
              {isMotor ? 'two_wheeler' : 'directions_car'}
            </span>
            <span>Gerbang Keluar • {isMotor ? 'Motor' : 'Mobil'}</span>
          </div>

          {/* Bingkai visual bidikan kamera pemindai gerbang keluar */}
          <div className={`relative w-full aspect-[16/9] rounded-2xl bg-slate-950/75 border border-white/[0.08] mb-6 flex items-center justify-center overflow-hidden shadow-inner ${
            scanMode === 'ALPR' ? '' : 'kiosk-scan-grid'
          }`}>
            {scanMode === 'ALPR' ? (
              <AlprLiveFeed
                laptopUrl={laptopUrl}
                isMotor={isMotor}
                accent="rose"
                onStatusChange={handleAlprStatusChange}
              />
            ) : (
              <>
                {/* Garis laser pemindai bergerak saat aktif di mode FIFO */}
                {isScanning && (
                  <div className="absolute left-4 right-4 h-[2px] bg-gradient-to-r from-transparent via-rose-400 to-transparent shadow-[0_0_18px_rgba(251,113,133,0.95)] animate-scan-sweep z-20" />
                )}

                <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(244,63,94,0.11)_0%,transparent_70%)] pointer-events-none" />

                {isLoadingAntrean ? (
                  <span className="relative z-10 text-xs font-medium text-slate-400 animate-pulse">
                    Mendeteksi kendaraan di area parkir...
                  </span>
                ) : kendaraanTerdepan ? (
                  <div className="relative z-10 flex flex-col items-center gap-2.5 px-5 text-center">
                    <span className="text-[11px] font-semibold tracking-wider uppercase px-3 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-400/30 flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-ping" />
                      Antrean 1 dari {antrean.length}
                    </span>
                    <div className="flex items-center gap-2.5 bg-white/[0.05] border border-white/15 px-5 py-2 rounded-xl">
                      <span className="material-symbols-outlined text-[24px] text-rose-400">
                        {isMotor ? 'two_wheeler' : 'directions_car'}
                      </span>
                      <span className="font-mono text-2xl font-bold tracking-widest text-white">
                        {kendaraanTerdepan.platNomor}
                      </span>
                    </div>
                    <span className="text-xs text-slate-400">
                      Posisi Slot:{' '}
                      <strong className="font-mono text-emerald-400 font-bold">
                        {kendaraanTerdepan.idSlot ? kendaraanTerdepan.idSlot.replace(/^M(\d+)/, 'B$1') : '-'}
                      </strong>
                    </span>
                  </div>
                ) : (
                  <div className="relative z-10 flex flex-col items-center gap-1.5 text-center px-5">
                    <div className="w-14 h-14 rounded-2xl bg-white/[0.03] border border-white/[0.07] flex items-center justify-center mb-1">
                      <span className="material-symbols-outlined text-[32px] text-slate-500" style={{ fontVariationSettings: "'FILL' 0" }}>
                        {isMotor ? 'two_wheeler' : 'directions_car'}
                      </span>
                    </div>
                    <span className="text-xs font-semibold text-slate-300 tracking-wide uppercase">
                      Area Parkir Kosong
                    </span>
                    <span className="text-[11px] text-slate-500">
                      Belum ada kendaraan aktif di antrean keluar
                    </span>
                  </div>
                )}
              </>
            )}
          </div>

          {/* Bagian bawah kartu: Simulasi Exit inline bila kamera ALPR sudah mendeteksi plat, atau tombol scan normal */}
          {scanMode === 'ALPR' && detectedPlate ? (
            <div className="w-full flex flex-col gap-4">
              {/* Lencana plat terdeteksi */}
              <div className="flex items-center justify-between bg-slate-950/70 border border-emerald-400/35 rounded-2xl px-4 py-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-emerald-500/15 border border-emerald-400/30 flex items-center justify-center">
                    <span className="material-symbols-outlined text-emerald-400 text-[18px]">check_circle</span>
                  </div>
                  <div className="flex flex-col text-left leading-tight">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-emerald-400">
                      Plat Terverifikasi di Database{detectedPlate.idSlot ? ` • Slot ${detectedPlate.idSlot.replace(/^M(\d+)/, 'B$1')}` : ''}
                    </span>
                    <span className="font-mono text-lg font-bold tracking-widest text-white">
                      {detectedPlate.platNomor}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setDetectedPlate(null);
                    setErrorMsg(null);
                  }}
                  disabled={isSubmittingExit}
                  className="text-xs font-semibold text-slate-300 hover:text-white bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 px-3 py-1.5 rounded-xl flex items-center gap-1 transition-colors cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[15px]">refresh</span>
                  <span>Scan Ulang</span>
                </button>
              </div>

              {/* Panel Simulasi Exit (Saldo E-Wallet & Durasi Parkir) inline */}
              <div className="bg-slate-950/60 border border-white/10 rounded-2xl p-4 flex flex-col gap-3">
                <div className="flex items-center gap-2 pb-2 border-b border-white/[0.08]">
                  <span className="material-symbols-outlined text-rose-400 text-[17px]">tune</span>
                  <span className="text-xs font-semibold text-slate-100 uppercase tracking-wider">
                    Simulasi Exit
                  </span>
                  <span className="text-[11px] text-slate-400 ml-auto">Saldo & Durasi Parkir</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-left">
                  <div>
                    <label className="text-[11px] font-medium text-slate-300 block mb-1.5">
                      Saldo E-Wallet (Rp)
                    </label>
                    <div className="relative flex items-center">
                      <span className="absolute left-3 text-xs font-mono font-semibold text-slate-400">Rp</span>
                      <input
                        type="number"
                        value={saldo}
                        onChange={(e) => setSaldo(e.target.value)}
                        className="bg-slate-900/90 text-white pl-9 pr-3 py-2 rounded-xl border border-white/10 w-full text-sm font-mono tabular-nums focus:outline-none focus:border-rose-400/70 focus:ring-2 focus:ring-rose-500/20 transition-all"
                        placeholder="50000"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="text-[11px] font-medium text-slate-300 block mb-1.5">
                      Simulasi Durasi Parkir
                    </label>
                    <select
                      value={durasiSimulasi}
                      onChange={(e) => ubahDurasiSimulasi(Number(e.target.value))}
                      className="bg-slate-900/90 text-slate-100 px-3 py-2 rounded-xl border border-white/10 w-full text-xs font-medium focus:outline-none focus:border-rose-400/70 focus:ring-2 focus:ring-rose-500/20 transition-all cursor-pointer h-[38px]"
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
              </div>

              {errorMsg && (
                <div className="text-rose-200 bg-rose-500/10 p-3.5 rounded-2xl border border-rose-400/30 text-xs flex items-start gap-2 text-left">
                  <span className="material-symbols-outlined text-rose-400 text-[18px] shrink-0 mt-0.5">warning</span>
                  <span className="font-medium leading-relaxed">{errorMsg}</span>
                </div>
              )}

              {/* Tombol konfirmasi proses pembayaran & keluar */}
              <button
                type="button"
                onClick={prosesKeluarSetelahDeteksi}
                disabled={isSubmittingExit}
                className="kiosk-btn-exit px-6 py-4 rounded-2xl w-full flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-70 disabled:cursor-wait"
              >
                <span className={`material-symbols-outlined text-[22px] ${isSubmittingExit ? 'animate-spin' : ''}`}>
                  {isSubmittingExit ? 'progress_activity' : 'payments'}
                </span>
                <span className="font-bold text-sm tracking-wide uppercase">
                  {isSubmittingExit ? 'Memproses Pembayaran...' : `Proses Keluar (${detectedPlate.platNomor})`}
                </span>
              </button>
            </div>
          ) : (
            <div className="text-center flex flex-col gap-5 w-full">
              <div>
                <h1 className="text-4xl font-extrabold tracking-tight text-white">
                  {isScanning ? scanStatusText : 'PINTU KELUAR'}
                </h1>
                <p className="text-xs text-slate-400 mt-1.5">
                  {isScanning
                    ? 'Memindai plat nomor kendaraan di depan kamera'
                    : 'Posisikan kendaraan di gerbang keluar untuk validasi pembayaran'}
                </p>
              </div>

              {errorMsg && (
                <div className="text-rose-200 bg-rose-500/10 p-3.5 rounded-2xl border border-rose-400/30 text-xs flex flex-col items-center gap-2.5 text-center">
                  <div className="flex items-start gap-2">
                    <span className="material-symbols-outlined text-rose-400 text-[18px] shrink-0 mt-0.5">warning</span>
                    <span className="font-medium leading-relaxed">{errorMsg}</span>
                  </div>
                  {scanMode === 'ALPR' && (
                    <button
                      type="button"
                      onClick={() => toggleScanMode('VIRTUAL')}
                      className="text-[11px] font-semibold bg-rose-500/20 hover:bg-rose-500/35 text-rose-100 px-3.5 py-1.5 rounded-full border border-rose-400/40 transition-all cursor-pointer"
                    >
                      Gunakan Mode Antrean FIFO (Offline)
                    </button>
                  )}
                </div>
              )}

              {/* Tombol aksi pemrosesan keluar kendaraan */}
              <button
                type="button"
                onClick={simulateExitArrival}
                disabled={tombolNonaktif}
                className={`px-6 py-4 rounded-2xl w-full flex items-center justify-center gap-2.5 transition-all ${
                  scanMode === 'VIRTUAL' && !kendaraanTerdepan && antrean.length === 0
                    ? 'bg-white/[0.04] border border-white/10 text-slate-500 cursor-not-allowed'
                    : 'kiosk-btn-exit cursor-pointer disabled:opacity-70 disabled:cursor-wait'
                }`}
              >
                <span className={`material-symbols-outlined text-[22px] ${isScanning ? 'animate-spin' : ''}`}>
                  {isScanning ? 'progress_activity' : (scanMode === 'ALPR' ? 'photo_camera' : 'qr_code_scanner')}
                </span>
                <span className="font-bold text-sm tracking-wide uppercase">
                  {isScanning
                    ? 'Memindai Plat Kendaraan...'
                    : (scanMode === 'ALPR'
                        ? (isMotor ? 'Scan Plat Motor Keluar (Kamera)' : 'Scan Plat Mobil Keluar (Kamera)')
                        : (kendaraanTerdepan
                            ? `Keluar: ${kendaraanTerdepan.platNomor} (${kendaraanTerdepan.idSlot ? kendaraanTerdepan.idSlot.replace(/^M(\d+)/, 'B$1') : '-'})`
                            : 'Tidak Ada Kendaraan di Parkiran'))}
                </span>
              </button>
            </div>
          )}
        </div>
      </main>

      {/* Modal Pengaturan Alamat IP Edge ALPR Laptop */}
      {showConfigModal && (
        <div className="fixed inset-0 bg-slate-950/75 backdrop-blur-md flex items-center justify-center z-50 p-4">
          <div className="kiosk-surface rounded-3xl p-6 w-full max-w-md text-slate-100">
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-white/10">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-rose-500/15 border border-rose-400/30 flex items-center justify-center">
                  <span className="material-symbols-outlined text-rose-400 text-[18px]">lan</span>
                </div>
                <h3 className="font-bold text-base">Konfigurasi Kamera Laptop (Exit)</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowConfigModal(false)}
                className="w-8 h-8 rounded-full hover:bg-white/10 flex items-center justify-center text-slate-400 hover:text-white transition-colors cursor-pointer"
              >
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            </div>

            <p className="text-xs text-slate-400 mb-4 leading-relaxed">
              Jika kamera dijalankan di laptop lain dalam satu Wi-Fi, masukkan alamat IP laptop tersebut (port 5001). Contoh:{' '}
              <code className="text-rose-300 font-mono bg-white/[0.06] px-1.5 py-0.5 rounded">http://192.168.1.15:5001</code>.
            </p>

            <form onSubmit={simpanPengaturanLaptop} className="flex flex-col gap-4">
              <div>
                <label className="text-xs font-medium text-slate-300 block mb-1.5">URL Edge ALPR Laptop</label>
                <input
                  type="text"
                  placeholder="http://127.0.0.1:5001 (Kosongkan untuk default)"
                  value={laptopUrl}
                  onChange={(e) => setLaptopUrl(e.target.value)}
                  className="w-full bg-slate-950/80 border border-white/10 rounded-xl px-4 py-2.5 text-sm font-mono text-rose-300 focus:outline-none focus:border-rose-400/70 focus:ring-2 focus:ring-rose-500/20 transition-all"
                />
              </div>

              <div className="flex justify-end gap-2.5 mt-2">
                <button
                  type="button"
                  onClick={() => setShowConfigModal(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-white/[0.06] hover:bg-white/[0.12] text-slate-300 transition-colors cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="kiosk-btn-exit px-5 py-2 rounded-xl text-xs font-bold cursor-pointer"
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
