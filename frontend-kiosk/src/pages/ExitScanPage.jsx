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
// Import komponen IotModeBanner untuk menampilkan indikator mode FULL_APP vs IOT_DIORAMA dan status koneksi MQTT
import IotModeBanner from '../components/IotModeBanner';
// Import logo resmi Smart Parking
import logoSmartParking from '../assets/Logo.png';

// Fungsi pembantu buildQrisMatrix untuk menghasilkan pola matriks QR Code 21x21 deterministik dari data transaksi
function buildQrisMatrix(seedText) {
  // Ukuran grid standar versi 1 QR Code (21x21 modul)
  const size = 21;
  // Inisialisasi matriks boolean kosong berukuran 21x21
  const grid = Array.from({ length: size }, () => Array(size).fill(false));

  // Fungsi internal untuk menggambar kotak penanda sudut (finder pattern) berukuran 7x7
  const drawFinder = (startR, startC) => {
    for (let r = 0; r < 7; r += 1) {
      for (let c = 0; c < 7; c += 1) {
        const isBorder = r === 0 || r === 6 || c === 0 || c === 6;
        const isInner = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        grid[startR + r][startC + c] = isBorder || isInner;
      }
    }
  };

  // Menggambar tiga kotak penanda sudut QR pada kiri atas, kanan atas, dan kiri bawah
  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  // Menghitung nilai hash deterministik sederhana dari teks seed transaksi
  let hash = 2166136261;
  const source = String(seedText || 'SPCT-QRIS');
  for (let i = 0; i < source.length; i += 1) {
    hash ^= source.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  // Mengisi modul data di luar area tiga kotak penanda sudut menggunakan generator pseudo-acak berbasis hash
  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      const inTopLeft = r < 8 && c < 8;
      const inTopRight = r < 8 && c >= size - 8;
      const inBottomLeft = r >= size - 8 && c < 8;
      if (inTopLeft || inTopRight || inBottomLeft) continue;
      // Garis timing horizontal dan vertikal pada indeks ke-6
      if (r === 6 || c === 6) {
        grid[r][c] = (r + c) % 2 === 0;
        continue;
      }
      // Mengacak nilai piksel secara konsisten berdasarkan posisi (r, c) dan hash transaksi
      hash = Math.imul(hash ^ ((r * 31) + c), 2246822519);
      grid[r][c] = ((hash >>> 15) & 1) === 1;
    }
  }

  return grid;
}

// Fungsi pembantu formatWaktuMasuk untuk memformat stempel waktu masuk ISO menjadi tampilan jam lokal Indonesia
function formatWaktuMasuk(isoString) {
  // Kembalikan tanda hubung apabila stempel waktu kosong
  if (!isoString) return '-';
  // Coba uraikan string tanggal menjadi objek Date
  const parsed = new Date(isoString);
  // Jika format tanggal tidak valid, tampilkan string aslinya secara ringkas
  if (Number.isNaN(parsed.getTime())) return String(isoString).replace('T', ' ').slice(0, 19);
  // Kembalikan format tanggal singkat dan jam lokal WIB
  return parsed.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }) + ' WIB';
}

// Fungsi pembantu formatDurasiMenit untuk menampilkan durasi parkir dalam satuan jam dan menit yang mudah dibaca
function formatDurasiMenit(menit) {
  // Validasi angka durasi menit agar tidak negatif atau NaN
  const total = Math.max(0, Number(menit) || 0);
  // Jika kurang dari 60 menit, langsung tampilkan dalam menit
  if (total < 60) return `${total} menit`;
  // Hitung bagian jam dan sisa menit
  const jam = Math.floor(total / 60);
  const sisaMenit = total % 60;
  return sisaMenit > 0 ? `${jam} jam ${sisaMenit} menit (${total} mnt)` : `${jam} jam (${total} mnt)`;
}

// Fungsi pembantu parseSaldoRupiah untuk mengubah input saldo ("5000", "5.000", "5k", kosong) menjadi angka bulat >= 0 yang tidak pernah NaN/null
function parseSaldoRupiah(nilai) {
  // Jika nilai bertipe number valid dan non-negatif, bulatkan ke bawah
  if (typeof nilai === 'number') {
    return Number.isFinite(nilai) && nilai >= 0 ? Math.floor(nilai) : 0;
  }
  // Normalisasi teks input ke huruf kecil tanpa spasi luar
  const teks = String(nilai ?? '').trim().toLowerCase();
  // Kembalikan 0 bila input kosong agar tidak pernah mengirim null yang memicu fallback 50.000 di backend
  if (!teks) return 0;

  // Mendukung format singkatan ribuan seperti "5k" atau "5.5k" -> 5000 / 5500
  const cocokSingkat = teks.match(/^(\d+(?:[.,]\d+)?)\s*k$/);
  if (cocokSingkat) {
    const angka = parseFloat(cocokSingkat[1].replace(',', '.'));
    return Number.isFinite(angka) && angka >= 0 ? Math.round(angka * 1000) : 0;
  }

  // Menghapus karakter non-digit (termasuk titik/koma pemisah ribuan seperti "5.000")
  const hanyaDigit = teks.replace(/[^0-9]/g, '');
  if (!hanyaDigit) return 0;
  const hasil = parseInt(hanyaDigit, 10);
  return Number.isFinite(hasil) && hasil >= 0 ? hasil : 0;
}

// Fungsi pembantu hitungEstimasiTarifSimulasi untuk pratinjau tarif di UI sesuai aturan TransaksiPembayaranService
function hitungEstimasiTarifSimulasi(durasiMenit) {
  // Mode real-time (0 menit) dihitung penuh oleh backend berdasarkan waktu masuk aktual
  if (!durasiMenit || durasiMenit <= 0) return null;
  // Grace period <= 10 menit bebas biaya (Rp 0)
  if (durasiMenit <= 10) return 0;
  // Pembulatan ke atas ke satuan jam
  const jam = Math.ceil(durasiMenit / 60);
  // Rawat inap (> 12 jam) flat maksimal Rp 10.000
  if (jam > 12) return 10000;
  // Parkir normal <= 8 jam flat Rp 5.000
  if (jam <= 8) return 5000;
  // Jam ke-9 s.d. ke-12 ditambah Rp 2.000 per jam tambahan
  return 5000 + (jam - 8) * 2000;
}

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

  // Parameter simulasi saldo e-wallet (persisten di localStorage agar tidak reset diam-diam ke 50.000) dan durasi parkir
  const [saldo, setSaldo] = useState(() => {
    if (location.state?.retrySaldo !== undefined) return String(location.state.retrySaldo);
    const saldoTersimpan = localStorage.getItem('spct_exit_saldo_simulasi');
    return saldoTersimpan !== null ? saldoTersimpan : '50000';
  });
  const [durasiSimulasi, setDurasiSimulasi] = useState(() => {
    if (location.state?.retryDurasi !== undefined) return Number(location.state.retryDurasi);
    const durasiTersimpan = localStorage.getItem('spct_exit_durasi_simulasi');
    return durasiTersimpan !== null ? Number(durasiTersimpan) : 0;
  });

  // Nilai numerik saldo aktif dan estimasi tarif simulasi untuk validasi dan indikator UI
  const saldoNumerikAktif = parseSaldoRupiah(saldo);
  const estimasiTarifAktif = hitungEstimasiTarifSimulasi(Number(durasiSimulasi));
  const isSaldoInlineKurang = estimasiTarifAktif !== null && estimasiTarifAktif > 0 && saldoNumerikAktif < estimasiTarifAktif;

  // Fungsi ubahSaldoSimulasi untuk memperbarui state saldo dan menyimpannya ke localStorage secara persisten
  const ubahSaldoSimulasi = (nilaiSaldo) => {
    setSaldo(nilaiSaldo);
    localStorage.setItem('spct_exit_saldo_simulasi', String(nilaiSaldo));
  };

  // State status integrasi diorama IoT (FULL_APP / IOT_DIORAMA) dari komponen IotModeBanner
  const [iotStatus, setIotStatus] = useState({
    mode: 'FULL_APP',
    mqttConnected: false,
    fullMobil: false,
    fullMotor: false,
  });
  // State sesi pembayaran keluar fisik aktif yang diperoleh dari endpoint GET /api/iot/pending-exit
  const [pendingExit, setPendingExit] = useState(null);
  // State tab metode pembayaran interaktif di modal keluar IoT ('ETOLL_MANDIRI' atau 'QRIS')
  const [iotPaymentMethod, setIotPaymentMethod] = useState('ETOLL_MANDIRI');
  // State nominal simulasi saldo kartu E-Toll pada demonstrasi Card Reader (default Rp 50.000)
  const [etollSaldo, setEtollSaldo] = useState(50000);
  // State status loading ketika mengirim konfirmasi pembayaran keluar ke POST /api/iot/confirm-exit-payment
  const [isProcessingIotPayment, setIsProcessingIotPayment] = useState(false);
  // State pesan galat pembayaran IoT (termasuk penanda khusus SALDO_KURANG saat servo tetap tertutup)
  const [iotPaymentError, setIotPaymentError] = useState(null);
  // State pesan sukses sesaat sebelum pindah ke halaman /exit/success setelah palang servo terbuka
  const [iotPaymentSuccess, setIotPaymentSuccess] = useState(null);
  // Referensi ID sesi pembayaran yang sudah lunas agar panel tidak muncul ulang sebelum polling berikutnya selesai
  const completedSessionIdRef = useRef(null);
  // Referensi ID sesi keluar yang dibatalkan via tombol Scan Ulang agar tidak otomatis terbuka kembali
  const dismissedSessionIdRef = useRef(null);
  // Referensi ID sesi keluar terakhir yang aktif untuk mendeteksi pergantian sesi baru
  const activeSessionIdRef = useRef(null);
  // Referensi penanda bahwa state isScanning di gerbang keluar sedang dipicu oleh tombol fisik ESP32
  const iotExitScanningRef = useRef(false);
  // Referensi ID event error pemindaian keluar terakhir agar pesan galat tidak berulang
  const lastExitScanEventIdRef = useRef(null);

  // Callback memoize untuk menerima pembaruan status mode IoT dari IotModeBanner
  const handleIotStatusChange = useCallback((statusObj) => {
    setIotStatus(statusObj);
    // Jika mode kembali ke FULL_APP, bersihkan modal pembayaran fisik diorama secara langsung
    if (statusObj.mode !== 'IOT_DIORAMA') {
      setPendingExit(null);
      setIotPaymentError(null);
      activeSessionIdRef.current = null;
    }
  }, []);

  // Mengevaluasi apakah sistem berjalan pada mode perangkat fisik Diorama IoT
  const isIotDiorama = iotStatus.mode === 'IOT_DIORAMA';

  // Reset plat terdeteksi dan state pembayaran IoT hanya saat jenis kendaraan gerbang benar-benar berpindah (bukan saat mount dari Coba Lagi)
  const prevJenisRef = useRef(jenis);
  useEffect(() => {
    if (prevJenisRef.current !== jenis) {
      prevJenisRef.current = jenis;
      setDetectedPlate(null);
      setErrorMsg(null);
      setPendingExit(null);
      setIotPaymentError(null);
      setIotPaymentSuccess(null);
      activeSessionIdRef.current = null;
    }
  }, [jenis]);

  // Hook useEffect untuk melakukan polling sesi keluar fisik (GET /api/iot/pending-exit) tiap 500 ms saat mode IOT_DIORAMA
  useEffect(() => {
    // Hentikan polling sesi keluar fisik apabila sistem sedang berada pada mode FULL_APP
    if (!isIotDiorama) {
      activeSessionIdRef.current = null;
      if (iotExitScanningRef.current) {
        iotExitScanningRef.current = false;
        setIsScanning(false);
      }
      return;
    }

    // Penanda siklus hidup efek agar tidak memperbarui state setelah komponen unmount
    let isMounted = true;

    // Deklarasi fungsi asinkron pollPendingExit untuk memeriksa sesi pembayaran gerbang keluar dari tombol fisik ESP32
    const pollPendingExit = async () => {
      try {
        // Memanggil endpoint GET /api/iot/pending-exit tanpa cache
        const res = await fetch('/api/iot/pending-exit', { cache: 'no-store' });
        // Hentikan bila respons gagal atau komponen sudah dilepas
        if (!res.ok || !isMounted) return;
        // Mengurai payload JSON sesi keluar yang menunggu pembayaran
        const data = await res.json();

        // Cek apakah tombol fisik gerbang keluar sedang memindai plat untuk jenis kendaraan halaman aktif
        const scanJenis = data?.scanningJenis
          ? String(data.scanningJenis).toUpperCase()
          : (data?.scanningGate === 4 ? 'MOTOR' : (data?.scanningGate === 3 ? 'MOBIL' : ''));

        if (data?.scanning && (!scanJenis || scanJenis === jenis.toUpperCase())) {
          iotExitScanningRef.current = true;
          setErrorMsg(null);
          setScanStatusText('MEMINDAI KAMERA...');
          setIsScanning(true);
          return;
        }

        // Jika proses scan fisik selesai, lepaskan state freeze kamera
        if (iotExitScanningRef.current) {
          iotExitScanningRef.current = false;
          setIsScanning(false);
        }

        // Tampilkan pesan galat pemindaian keluar dari tombol fisik apabila ada event error baru
        if (
          data?.scanError &&
          data?.scanEventId &&
          data.scanEventId !== lastExitScanEventIdRef.current &&
          (!scanJenis || scanJenis === jenis.toUpperCase())
        ) {
          lastExitScanEventIdRef.current = data.scanEventId;
          setErrorMsg(data.scanError);
        }

        // Jika tidak ada sesi keluar aktif di backend, tutup modal pembayaran (kecuali sedang tampil transisi sukses)
        if (!data || !data.active) {
          if (!completedSessionIdRef.current) {
            setPendingExit(null);
            setIotPaymentError(null);
          }
          activeSessionIdRef.current = null;
          return;
        }

        // Menentukan kategori kendaraan sesi keluar (berdasarkan jenisKendaraan atau nomor gate 3=MOBIL, 4=MOTOR)
        const exitJenis = data.jenisKendaraan
          ? String(data.jenisKendaraan).toUpperCase()
          : (data.gate === 4 ? 'MOTOR' : (data.gate === 3 ? 'MOBIL' : ''));

        // Abaikan sesi keluar apabila bukan untuk jenis gerbang Kiosk yang sedang aktif
        if (exitJenis && exitJenis !== jenis.toUpperCase()) {
          setPendingExit(null);
          return;
        }

        // Abaikan sesi yang baru saja diselesaikan atau dibatalkan via Scan Ulang oleh pengguna
        if (
          data.sessionId &&
          (data.sessionId === completedSessionIdRef.current || data.sessionId === dismissedSessionIdRef.current)
        ) {
          return;
        }

        // Jika muncul sessionId baru dari tombol fisik gerbang keluar, langsung tampilkan panel 'Simulasi Exit'
        if (data.sessionId && data.sessionId !== activeSessionIdRef.current) {
          activeSessionIdRef.current = data.sessionId;
          setErrorMsg(null);
          setIotPaymentError(null);
          setIotPaymentSuccess(null);
          setScanMode('ALPR');
          setDetectedPlate({
            platNomor: data.platNomor,
            idSlot: data.idSlot || null,
            sessionId: data.sessionId,
            gate: data.gate || (isMotor ? 4 : 3),
            fromIotDiorama: true,
          });
        }

        // Simpan data sesi keluar aktif untuk referensi pembayaran
        setPendingExit(data);
      } catch {
        // Abaikan kesalahan jaringan sementara saat polling background
      }
    };

    // Jalankan pemeriksaan awal lalu jadwalkan polling cepat tiap 500 ms agar freeze kamera bereaksi instan
    pollPendingExit();
    const intervalId = setInterval(pollPendingExit, 500);

    // Membersihkan interval saat komponen unmount atau dependensi berubah
    return () => {
      isMounted = false;
      clearInterval(intervalId);
    };
  }, [isIotDiorama, jenis]);

  // Deklarasi fungsi asinkron handleConfirmIotPayment untuk mengirim konfirmasi pembayaran Card Reader / QRIS ke backend
  const handleConfirmIotPayment = async () => {
    // Cegah pengiriman ganda apabila sesi kosong atau proses pembayaran sedang berjalan
    if (!pendingExit || isProcessingIotPayment) return;
    setIsProcessingIotPayment(true);
    setIotPaymentError(null);

    try {
      // Menentukan nominal saldo yang dikirim: untuk QRIS diasumsikan saldo cukup sesuai tagihan, untuk E-Toll memakai parser saldo aman
      const nominalTagihan = Number(pendingExit.nominalTagihan || 0);
      const saldoEtollNumerik = parseSaldoRupiah(etollSaldo);
      const saldoDikirim = iotPaymentMethod === 'QRIS'
        ? Math.max(nominalTagihan, 100000)
        : saldoEtollNumerik;

      // Mengirimkan permintaan HTTP POST ke endpoint konfirmasi pembayaran diorama backend
      const response = await fetch('/api/iot/confirm-exit-payment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: pendingExit.sessionId,
          metodePembayaran: iotPaymentMethod,
          saldoEwallet: saldoDikirim,
          durasiMenit: null,
        }),
      });

      // Mengurai respons JSON hasil verifikasi pembayaran dan perintah pembukaan palang servo
      const resData = await response.json().catch(() => ({}));

      // Evaluasi kasus khusus SALDO_KURANG (HTTP 402 atau status 'SALDO_KURANG'): servo fisik tetap tertutup
      if (response.status === 402 || resData?.status === 'SALDO_KURANG') {
        setIotPaymentError({
          isInsufficientBalance: true,
          message:
            resData?.pesan ||
            `Saldo kartu E-Toll (Rp ${saldoEtollNumerik.toLocaleString('id-ID')}) tidak mencukupi untuk tagihan Rp ${nominalTagihan.toLocaleString('id-ID')}. Palang servo tetap tertutup.`,
          raw: resData,
        });
        setIsProcessingIotPayment(false);
        return;
      }

      // Jika terjadi galat lain selain sukses pembayaran, tampilkan peringatan kesalahan
      if (!response.ok || (resData?.status && resData.status !== 'SUKSES')) {
        setIotPaymentError({
          isInsufficientBalance: false,
          message: resData?.pesan || `Gagal memproses pembayaran diorama (HTTP ${response.status}).`,
          raw: resData,
        });
        setIsProcessingIotPayment(false);
        return;
      }

      // Pembayaran LUNAS dan palang servo gerbang keluar fisik telah diperintahkan terbuka
      completedSessionIdRef.current = pendingExit.sessionId;
      const pesanSukses = resData?.pesan || 'Pembayaran Lunas — Palang Servo Gerbang Keluar Terbuka!';
      setIotPaymentSuccess(pesanSukses);

      // Beri jeda singkat 900 ms agar pesan pembukaan palang servo terbaca sebelum berpindah ke layar /exit/success
      setTimeout(() => {
        navigate('/exit/success', {
          state: {
            data: {
              ...resData,
              platNomor: resData?.platNomor || pendingExit.platNomor,
              totalBiaya: resData?.totalBiaya ?? resData?.nominalTagihan ?? nominalTagihan,
              pesan: pesanSukses,
            },
            jenisKendaraan: jenis,
            fromIotDiorama: true,
          },
        });
      }, 900);
    } catch (err) {
      // Menangkap kegagalan koneksi jaringan saat konfirmasi pembayaran keluar diorama
      console.error('Gagal mengirim konfirmasi pembayaran keluar IoT:', err);
      setIotPaymentError({
        isInsufficientBalance: false,
        message: 'Koneksi ke Server SPCT Gagal saat mengonfirmasi pembayaran.',
        raw: null,
      });
      setIsProcessingIotPayment(false);
    }
  };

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

    // Mengurai nominal saldo menjadi bilangan bulat valid >= 0 agar tidak pernah terkirim sebagai NaN/null
    const saldoNumerik = parseSaldoRupiah(saldo);

    try {
      let response;
      let data = null;
      const gunakanConfirmIot = isIotDiorama && Boolean(detectedPlate.sessionId);

      if (gunakanConfirmIot) {
        response = await fetch('/api/iot/confirm-exit-payment', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sessionId: detectedPlate.sessionId,
            metodePembayaran: 'ETOLL_MANDIRI',
            saldoEwallet: saldoNumerik,
            durasiMenit: Number(durasiSimulasi),
          }),
        });
        data = await response.json().catch(() => null);
      }

      // Fallback ke /api/gate/keluar apabila tidak ada sesi tombol fisik aktif atau sesi sudah kedaluwarsa
      if (!gunakanConfirmIot || data?.status === 'TIDAK_ADA_SESI' || data?.status === 'SESI_KEDALUWARSA') {
        response = await fetch('/api/gate/keluar', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            platNomor: detectedPlate.platNomor,
            jenisKendaraan: jenis,
            saldoEwallet: saldoNumerik,
            durasiMenit: Number(durasiSimulasi)
          })
        });
        data = await response.json().catch(() => null);
      }

      console.log('[EXIT CHECKOUT RESPONSE]', detectedPlate, data);

      // Tangani transaksi gagal saldo kurang (HTTP 402 / status SALDO_KURANG / saldo lebih kecil dari total tagihan)
      const tagihanAktual = Number(data?.totalBiaya ?? data?.nominalTagihan ?? 0);
      if (response.status === 402 || data?.status === 'SALDO_KURANG' || (tagihanAktual > 0 && saldoNumerik < tagihanAktual)) {
        navigate('/exit/failed', {
          state: {
            data: {
              ...data,
              totalBiaya: tagihanAktual,
            },
            jenisKendaraan: jenis,
            detectedPlate,
            saldo: saldoNumerik,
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

      if (detectedPlate.sessionId) {
        completedSessionIdRef.current = detectedPlate.sessionId;
      }
      navigate('/exit/success', {
        state: {
          data: {
            ...data,
            totalBiaya: data?.totalBiaya ?? data?.nominalTagihan ?? 0,
          },
          jenisKendaraan: jenis,
          fromIotDiorama: Boolean(detectedPlate.fromIotDiorama),
        }
      });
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
        let baseUrl = (alprStatusRef.current.alprBaseUrl || laptopUrl || '').trim() || 'http://127.0.0.1:5001';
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
    // Mengurai saldo simulasi menjadi bilangan bulat non-negatif agar tidak pernah terkirim null/NaN ke backend
    const saldoNumerik = parseSaldoRupiah(saldo);

    try {
      const response = await fetch('/api/gate/keluar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          platNomor: platKeluar,
          jenisKendaraan: jenis,
          saldoEwallet: saldoNumerik,
          durasiMenit: Number(durasiSimulasi)
        })
      });

      const data = await response.json().catch(() => ({}));
      console.log('Response dari Backend (Exit):', data);

      // Tangani transaksi gagal saldo kurang dan tampilkan layar /exit/failed lengkap dengan rincian saldo & tagihan
      const tagihanAktual = data?.totalBiaya !== undefined ? Number(data.totalBiaya) : 0;
      if (response.status === 402 || data?.status === 'SALDO_KURANG' || (tagihanAktual > 0 && saldoNumerik < tagihanAktual)) {
        navigate('/exit/failed', {
          state: {
            data,
            jenisKendaraan: jenis,
            saldo: saldoNumerik,
            durasiSimulasi,
          }
        });
        return;
      }

      if (!response.ok || (data?.status && data.status !== 'SUKSES')) {
        setErrorMsg(data?.pesan || data?.pesanKeterangan || `Server error: ${response.status}`);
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

        {/* Kontrol indikator mode IoT, konfigurasi IP, tipe kendaraan, switch gerbang, dan identitas kamera */}
        <div className="flex items-center gap-2.5 flex-wrap">
          {/* Lencana indikator mode FULL_APP vs IOT_DIORAMA dan status koneksi broker MQTT */}
          <IotModeBanner jenis={jenis} onStatusChange={handleIotStatusChange} />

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
          setSaldo={ubahSaldoSimulasi}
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
                frozen={isScanning}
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
                    if (detectedPlate?.sessionId) {
                      dismissedSessionIdRef.current = detectedPlate.sessionId;
                    }
                    setDetectedPlate(null);
                    setPendingExit(null);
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
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-[11px] font-medium text-slate-300">
                        Saldo E-Wallet (Rp)
                      </label>
                      <span className="text-[10px] font-mono text-sky-300 font-semibold">
                        Rp {saldoNumerikAktif.toLocaleString('id-ID')}
                      </span>
                    </div>
                    <div className="relative flex items-center">
                      <span className="absolute left-3 text-xs font-mono font-semibold text-slate-400">Rp</span>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={saldo}
                        onChange={(e) => ubahSaldoSimulasi(e.target.value)}
                        className={`bg-slate-900/90 text-white pl-9 pr-3 py-2 rounded-xl border w-full text-sm font-mono tabular-nums focus:outline-none focus:ring-2 transition-all ${
                          isSaldoInlineKurang
                            ? 'border-rose-400/70 focus:border-rose-400 focus:ring-rose-500/25'
                            : 'border-white/10 focus:border-rose-400/70 focus:ring-rose-500/20'
                        }`}
                        placeholder="5000 atau 5k"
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

                {/* Peringatan langsung di panel inline bila saldo lebih kecil dari estimasi biaya durasi terpilih */}
                {isSaldoInlineKurang && (
                  <div className="rounded-xl bg-rose-500/15 border border-rose-400/40 px-3 py-2 text-[11px] text-rose-200 flex items-center gap-2 text-left">
                    <span className="material-symbols-outlined text-rose-400 text-[16px] shrink-0">warning</span>
                    <span>
                      Saldo <strong>Rp {saldoNumerikAktif.toLocaleString('id-ID')}</strong> kurang dari estimasi biaya{' '}
                      <strong>Rp {estimasiTarifAktif.toLocaleString('id-ID')}</strong> (kurang Rp {(estimasiTarifAktif - saldoNumerikAktif).toLocaleString('id-ID')}).
                    </span>
                  </div>
                )}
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
                    : isIotDiorama
                      ? 'Tekan Push Button keluar pada Diorama ESP32 untuk memindai plat dan menampilkan Simulasi Exit'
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

      {/* Modal Pembayaran Interaktif Kiosk Keluar Diorama IoT hanya tampil bila panel Simulasi Exit tidak aktif */}
      {false && isIotDiorama && pendingExit && pendingExit.active && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-md flex items-center justify-center z-50 p-4 overflow-y-auto">
          <div className="kiosk-surface relative rounded-3xl p-6 sm:p-7 w-full max-w-lg text-slate-100 max-h-[92vh] overflow-y-auto">
            {/* Garis aksen bercahaya di bagian atas modal pembayaran */}
            <div className="absolute top-0 inset-x-10 h-[2px] bg-gradient-to-r from-transparent via-rose-400/80 to-transparent" />

            {/* Header modal pembayaran menampilkan kategori gerbang dan status palang servo */}
            <div className="flex items-center justify-between gap-3 pb-4 border-b border-white/10">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-rose-500/15 border border-rose-400/35 flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-rose-300 text-[22px]">point_of_sale</span>
                </div>
                <div className="flex flex-col leading-tight">
                  <span className="text-[10px] font-semibold uppercase tracking-widest text-rose-300">
                    Gerbang Keluar Diorama IoT • {isMotor ? 'Motor' : 'Mobil'}
                  </span>
                  <h2 className="text-base font-bold text-white">Konfirmasi Pembayaran Parkir</h2>
                </div>
              </div>
              {/* Lencana status palang servo gerbang keluar */}
              <span className={`px-3 py-1 rounded-full text-[10px] font-mono font-bold uppercase tracking-wider border ${
                iotPaymentSuccess
                  ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-300'
                  : 'bg-amber-500/15 border-amber-400/35 text-amber-200'
              }`}>
                {iotPaymentSuccess ? 'Servo Terbuka' : 'Servo Tertutup'}
              </span>
            </div>

            {/* Rincian transaksi kendaraan real-time dari GET /api/iot/pending-exit */}
            <div className="mt-4 bg-slate-950/70 border border-white/10 rounded-2xl p-4 flex flex-col gap-3">
              {/* Baris atas: plat nomor & posisi slot parkir */}
              <div className="flex items-center justify-between gap-3">
                <div className="flex flex-col">
                  <span className="text-[10px] uppercase tracking-widest text-slate-400">Plat Nomor</span>
                  <span className="font-mono text-2xl font-extrabold tracking-widest text-white">
                    {pendingExit.platNomor || '-'}
                  </span>
                </div>
                <div className="text-right">
                  <span className="text-[10px] uppercase tracking-widest text-slate-400 block">Slot Parkir</span>
                  <span className="inline-block mt-0.5 px-3 py-1 rounded-xl bg-emerald-500/15 border border-emerald-400/30 font-mono text-sm font-bold text-emerald-300">
                    {pendingExit.idSlot ? String(pendingExit.idSlot).replace(/^M(\d+)/, 'B$1') : '-'}
                  </span>
                </div>
              </div>

              {/* Grid informasi waktu masuk dan durasi parkir */}
              <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-white/[0.08] text-xs">
                <div className="bg-white/[0.03] rounded-xl px-3 py-2 border border-white/[0.06]">
                  <span className="text-[10px] text-slate-400 uppercase tracking-wider block">Waktu Masuk</span>
                  <span className="font-mono font-semibold text-slate-200">
                    {formatWaktuMasuk(pendingExit.waktuMasuk)}
                  </span>
                </div>
                <div className="bg-white/[0.03] rounded-xl px-3 py-2 border border-white/[0.06]">
                  <span className="text-[10px] text-slate-400 uppercase tracking-wider block">Durasi Parkir</span>
                  <span className="font-mono font-semibold text-sky-300">
                    {formatDurasiMenit(pendingExit.durasiMenit)}
                  </span>
                </div>
              </div>

              {/* Kotak nominal tagihan resmi dari rumus TransaksiPembayaranService */}
              <div className="flex items-center justify-between bg-rose-500/10 border border-rose-400/30 rounded-xl px-4 py-3">
                <span className="text-xs font-semibold uppercase tracking-wider text-rose-200">
                  Total Tagihan Resmi
                </span>
                <span className="font-mono text-2xl font-extrabold text-white tabular-nums">
                  Rp {Number(pendingExit.nominalTagihan || 0).toLocaleString('id-ID')}
                </span>
              </div>
            </div>

            {/* Banner konfirmasi sukses bila pembayaran lunas dan palang servo fisik telah terbuka */}
            {iotPaymentSuccess ? (
              <div className="mt-4 rounded-2xl bg-emerald-500/15 border border-emerald-400/45 p-4 flex items-center gap-3 text-emerald-200">
                <span className="material-symbols-outlined text-[28px] text-emerald-300 shrink-0">check_circle</span>
                <div className="text-left">
                  <div className="font-bold text-sm text-white">{iotPaymentSuccess}</div>
                  <div className="text-xs text-emerald-200/80 mt-0.5">Mengalihkan ke layar konfirmasi keluar...</div>
                </div>
              </div>
            ) : (
              <>
                {/* Tab pilihan 2 metode pembayaran: Card Reader / E-Toll vs QRIS Nirkontak */}
                <div className="mt-4 grid grid-cols-2 gap-2 p-1 rounded-2xl bg-slate-950/75 border border-white/10">
                  {/* Tab 1: Card Reader / E-Toll */}
                  <button
                    type="button"
                    onClick={() => {
                      setIotPaymentMethod('ETOLL_MANDIRI');
                      setIotPaymentError(null);
                    }}
                    disabled={isProcessingIotPayment}
                    className={`py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                      iotPaymentMethod === 'ETOLL_MANDIRI'
                        ? 'bg-sky-500/20 text-sky-200 border border-sky-400/45 shadow-[0_0_18px_rgba(56,189,248,0.2)]'
                        : 'text-slate-400 hover:text-slate-100 hover:bg-white/[0.04]'
                    }`}
                  >
                    <span className="material-symbols-outlined text-[18px]">contactless</span>
                    <span>Card Reader / E-Toll</span>
                  </button>

                  {/* Tab 2: QRIS Nirkontak */}
                  <button
                    type="button"
                    onClick={() => {
                      setIotPaymentMethod('QRIS');
                      setIotPaymentError(null);
                    }}
                    disabled={isProcessingIotPayment}
                    className={`py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                      iotPaymentMethod === 'QRIS'
                        ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/45 shadow-[0_0_18px_rgba(16,185,129,0.2)]'
                        : 'text-slate-400 hover:text-slate-100 hover:bg-white/[0.04]'
                    }`}
                  >
                    <span className="material-symbols-outlined text-[18px]">qr_code_2</span>
                    <span>QRIS Nirkontak</span>
                  </button>
                </div>

                {/* Konten metode pembayaran aktif */}
                {iotPaymentMethod === 'ETOLL_MANDIRI' ? (
                  <div className="mt-4 bg-slate-950/60 border border-white/10 rounded-2xl p-4 flex flex-col gap-3.5">
                    {/* Ilustrasi ringkas pembaca kartu NFC E-Toll */}
                    <div className="flex items-center justify-between gap-3 bg-gradient-to-r from-sky-900/50 via-slate-900/80 to-indigo-900/40 border border-sky-400/30 rounded-xl px-4 py-3">
                      <div className="flex items-center gap-3">
                        <span className="material-symbols-outlined text-[28px] text-sky-300">credit_card</span>
                        <div className="leading-tight">
                          <span className="text-[10px] font-mono uppercase tracking-wider text-sky-300 block">
                            NFC E-TOLL READER
                          </span>
                          <span className="text-xs font-semibold text-white">e-Money / Flazz / Brizzi</span>
                        </div>
                      </div>
                      <span className="material-symbols-outlined text-[24px] text-sky-300 animate-pulse">contactless</span>
                    </div>

                    {/* Tombol preset saldo cepat untuk demonstrasi sukses maupun SALDO_KURANG */}
                    <div>
                      <span className="text-[11px] font-medium text-slate-300 block mb-2">
                        Pilih Preset Saldo Kartu E-Toll (Demo):
                      </span>
                      <div className="grid grid-cols-3 gap-2">
                        <button
                          type="button"
                          onClick={() => setEtollSaldo(50000)}
                          className={`py-2 px-2 rounded-xl text-[11px] font-mono font-bold border transition-all cursor-pointer ${
                            Number(etollSaldo) === 50000
                              ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                              : 'bg-white/[0.04] border-white/10 text-slate-300 hover:bg-white/[0.08]'
                          }`}
                        >
                          Rp 50.000
                        </button>
                        <button
                          type="button"
                          onClick={() => setEtollSaldo(15000)}
                          className={`py-2 px-2 rounded-xl text-[11px] font-mono font-bold border transition-all cursor-pointer ${
                            Number(etollSaldo) === 15000
                              ? 'bg-sky-500/20 border-sky-400/50 text-sky-200'
                              : 'bg-white/[0.04] border-white/10 text-slate-300 hover:bg-white/[0.08]'
                          }`}
                        >
                          Rp 15.000
                        </button>
                        <button
                          type="button"
                          onClick={() => setEtollSaldo(2000)}
                          className={`py-2 px-2 rounded-xl text-[11px] font-mono font-bold border transition-all cursor-pointer ${
                            Number(etollSaldo) === 2000
                              ? 'bg-rose-500/20 border-rose-400/50 text-rose-200'
                              : 'bg-white/[0.04] border-white/10 text-slate-300 hover:bg-white/[0.08]'
                          }`}
                          title="Simulasi demo saldo tidak mencukupi (SALDO_KURANG)"
                        >
                          Rp 2.000
                        </button>
                      </div>
                    </div>

                    {/* Input manual nominal saldo kartu E-Toll */}
                    <div>
                      <label className="text-[11px] font-medium text-slate-300 block mb-1.5">
                        Nominal Saldo Kartu E-Toll (Rp)
                      </label>
                      <div className="relative flex items-center">
                        <span className="absolute left-3.5 text-xs font-mono font-semibold text-slate-400">Rp</span>
                        <input
                          type="text"
                          inputMode="numeric"
                          value={etollSaldo}
                          onChange={(e) => setEtollSaldo(e.target.value)}
                          className="bg-slate-900/90 text-white pl-10 pr-4 py-2.5 rounded-xl border border-white/10 w-full text-sm font-mono tabular-nums focus:outline-none focus:border-sky-400/70 focus:ring-2 focus:ring-sky-500/20 transition-all"
                          placeholder="50000 atau 5k"
                        />
                      </div>
                    </div>
                  </div>
                ) : (
                  /* Konten metode pembayaran QRIS dengan visual kode QR SVG dinamis */
                  <div className="mt-4 bg-slate-950/60 border border-white/10 rounded-2xl p-4 flex flex-col items-center gap-3 text-center">
                    <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-[10px] font-mono font-bold tracking-widest uppercase text-emerald-300">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                      QRIS DINAMIS • SPCT SMART PARKING
                    </div>

                    {/* Bingkai putih kode QR SVG yang dibangkitkan deterministik dari data transaksi aktif */}
                    <div className="bg-white p-3 rounded-2xl shadow-[0_0_28px_rgba(16,185,129,0.22)]">
                      <svg
                        viewBox="0 0 21 21"
                        className="w-36 h-36"
                        shapeRendering="crispEdges"
                        aria-label="Kode QR Pembayaran QRIS"
                      >
                        <rect width="21" height="21" fill="#ffffff" />
                        {buildQrisMatrix(
                          `${pendingExit.sessionId}-${pendingExit.platNomor}-${pendingExit.nominalTagihan}`
                        ).map((row, rIdx) =>
                          row.map((filled, cIdx) =>
                            filled ? (
                              <rect key={`${rIdx}-${cIdx}`} x={cIdx} y={rIdx} width="1" height="1" fill="#0f172a" />
                            ) : null
                          )
                        )}
                      </svg>
                    </div>

                    <p className="text-[11px] text-slate-300 max-w-xs leading-relaxed">
                      Pindai kode QRIS di atas melalui aplikasi e-Wallet atau Mobile Banking, lalu tekan tombol konfirmasi untuk membuka palang servo keluar.
                    </p>
                  </div>
                )}

                {/* Peringatan kesalahan / SALDO_KURANG saat konfirmasi pembayaran gagal */}
                {iotPaymentError && (
                  <div className="mt-4 rounded-2xl bg-rose-500/15 border border-rose-400/45 p-3.5 flex flex-col gap-2.5 text-left">
                    <div className="flex items-start gap-2.5">
                      <span className="material-symbols-outlined text-rose-400 text-[20px] shrink-0 mt-0.5">
                        {iotPaymentError.isInsufficientBalance ? 'account_balance_wallet' : 'warning'}
                      </span>
                      <div className="flex flex-col gap-0.5">
                        {iotPaymentError.isInsufficientBalance && (
                          <span className="text-xs font-extrabold uppercase tracking-wider text-rose-200">
                            SALDO KURANG — Palang Servo Tetap Tertutup
                          </span>
                        )}
                        <span className="text-xs text-rose-100 leading-relaxed">{iotPaymentError.message}</span>
                      </div>
                    </div>

                    {/* Tombol pemulihan cepat bila saldo kartu E-Toll kurang */}
                    {iotPaymentError.isInsufficientBalance && (
                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            setIotPaymentMethod('QRIS');
                            setIotPaymentError(null);
                          }}
                          className="flex-1 py-2 px-3 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/35 border border-emerald-400/45 text-emerald-100 text-[11px] font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer"
                        >
                          <span className="material-symbols-outlined text-[15px]">qr_code_2</span>
                          <span>Coba Bayar via QRIS</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            navigate('/exit/failed', {
                              state: {
                                data: {
                                  ...(iotPaymentError.raw || {}),
                                  platNomor: pendingExit.platNomor,
                                  totalBiaya: pendingExit.nominalTagihan,
                                  durasiJam: Math.max(1, Math.ceil(Number(pendingExit.durasiMenit || 0) / 60)),
                                },
                                jenisKendaraan: jenis,
                                saldo: parseSaldoRupiah(etollSaldo),
                              },
                            })
                          }
                          className="py-2 px-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-slate-200 text-[11px] font-semibold transition-all cursor-pointer"
                        >
                          Layar Gagal
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* Tombol aksi utama untuk mengeksekusi POST /api/iot/confirm-exit-payment */}
                <button
                  type="button"
                  onClick={handleConfirmIotPayment}
                  disabled={isProcessingIotPayment}
                  className={`mt-5 px-6 py-4 rounded-2xl w-full flex items-center justify-center gap-2.5 font-bold text-sm tracking-wide uppercase cursor-pointer disabled:opacity-70 disabled:cursor-wait ${
                    iotPaymentMethod === 'QRIS' ? 'kiosk-btn-entry' : 'kiosk-btn-exit'
                  }`}
                >
                  <span className={`material-symbols-outlined text-[22px] ${isProcessingIotPayment ? 'animate-spin' : ''}`}>
                    {isProcessingIotPayment
                      ? 'progress_activity'
                      : iotPaymentMethod === 'QRIS'
                        ? 'qr_code_scanner'
                        : 'contactless'}
                  </span>
                  <span>
                    {isProcessingIotPayment
                      ? 'Memverifikasi & Membuka Servo...'
                      : iotPaymentMethod === 'QRIS'
                        ? 'Konfirmasi Bayar QRIS'
                        : 'Tap Kartu E-Toll'}
                  </span>
                </button>
              </>
            )}
          </div>
        </div>
      )}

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
