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
// Import utilitas guard persisten agar event keluar yang sudah selesai tidak memicu loop navigasi ulang
import {
  isExitEventHandled,
  isExitScanErrorHandled,
  isGraceEventStale,
  markExitEventHandled,
  markExitScanErrorHandled,
} from '../utils/exitEventGuard';
// Import logo resmi Smart Parking
import logoSmartParking from '../assets/Logo.png';
// Import ikon vektor SVG modern standar Figma
import {
  AlertTriangleIcon,
  BanknoteIcon,
  BikeIcon,
  CameraScanIcon,
  CarIcon,
  CheckCircleIcon,
  ContactlessIcon,
  CreditCardIcon,
  LoaderIcon,
  NetworkIcon,
  QrCodeIcon,
  QueueListIcon,
  ReceiptIcon,
  RefreshIcon,
  SlidersIcon,
  SwapIcon,
  VideoIcon,
  WalletIcon,
  XIcon,
} from '../components/KioskIcons';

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
  // Referensi penanda bahwa pemeriksaan awal sinyal Grace Period pada mount halaman sudah dilakukan
  const hasInitializedGraceBaselineRef = useRef(false);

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

  // Hook useEffect untuk melakukan polling sesi keluar fisik (GET /api/iot/pending-exit) tiap 250 ms saat mode IOT_DIORAMA
  useEffect(() => {
    // Hentikan polling sesi keluar fisik apabila sistem sedang berada pada mode FULL_APP
    if (!isIotDiorama) {
      activeSessionIdRef.current = null;
      hasInitializedGraceBaselineRef.current = false;
      if (iotExitScanningRef.current) {
        iotExitScanningRef.current = false;
        setIsScanning(false);
      }
      return;
    }

    // Penanda siklus hidup efek agar tidak memperbarui state setelah komponen unmount
    let isMounted = true;
    // Reset penanda baseline awal setiap kali efek polling dipasang ulang
    hasInitializedGraceBaselineRef.current = false;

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

        if (data?.scanning) {
          if (scanJenis && scanJenis !== jenis.toUpperCase()) {
            navigate(scanJenis === 'MOTOR' ? '/exit/motor' : '/exit', { replace: true });
            return;
          }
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

        // Tampilkan pesan galat pemindaian keluar dari tombol fisik apabila ada event error baru yang belum pernah tampil
        if (
          data?.scanError &&
          data?.scanEventId &&
          data.scanEventId !== lastExitScanEventIdRef.current &&
          !isExitScanErrorHandled(data.scanEventId) &&
          (!scanJenis || scanJenis === jenis.toUpperCase())
        ) {
          lastExitScanEventIdRef.current = data.scanEventId;
          markExitScanErrorHandled(data.scanEventId);
          setErrorMsg(data.scanError);
        }

        // Jika backend langsung membuka palang otomatis untuk Grace Period gratis (Rp 0), cek guard persisten agar tidak loop
        if (data?.autoGracePeriod && data?.graceEventId) {
          // Kumpulkan seluruh kandidat ID dari sinyal Grace Period (graceEventId dan sessionId di dalam graceExitData)
          const graceSessionId = data.graceExitData?.sessionId || null;
          const sudahDitangani =
            data.graceEventId === completedSessionIdRef.current ||
            isExitEventHandled(data.graceEventId, graceSessionId);

          // Jika tab baru dibuka lama setelah Grace Period terakhir selesai (> 15 detik), catat saja sebagai baseline tanpa redirect
          if (!sudahDitangani && !hasInitializedGraceBaselineRef.current && isGraceEventStale(data.graceExitData)) {
            completedSessionIdRef.current = data.graceEventId;
            markExitEventHandled(data.graceEventId, graceSessionId);
            hasInitializedGraceBaselineRef.current = true;
            return;
          }

          // Tandai pemeriksaan baseline awal telah selesai dilewati
          hasInitializedGraceBaselineRef.current = true;

          // Alihkan ke /exit/success hanya apabila sinyal Grace Period ini benar-benar baru dan belum pernah ditampilkan
          if (!sudahDitangani) {
            completedSessionIdRef.current = data.graceEventId;
            markExitEventHandled(data.graceEventId, graceSessionId);
            const freeJenis = data.jenisKendaraan
              ? String(data.jenisKendaraan).toUpperCase()
              : (data.gate === 4 ? 'MOTOR' : jenis);
            navigate('/exit/success', {
              replace: true,
              state: {
                data: {
                  ...(data.graceExitData || data),
                  graceEventId: data.graceEventId,
                  totalBiaya: 0,
                },
                graceEventId: data.graceEventId,
                sessionId: graceSessionId || data.graceEventId,
                jenisKendaraan: freeJenis,
                fromIotDiorama: true,
              },
            });
            return;
          }
        } else {
          // Tandai baseline awal selesai ketika tidak ada sinyal Grace Period aktif di backend
          hasInitializedGraceBaselineRef.current = true;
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

        // Jika sesi keluar berasal dari gerbang kategori lain (misal tombol fisik Motor saat di halaman Mobil), alihkan otomatis
        if (exitJenis && exitJenis !== jenis.toUpperCase()) {
          navigate(exitJenis === 'MOTOR' ? '/exit/motor' : '/exit', { replace: true });
          return;
        }

        // Abaikan sesi yang baru saja diselesaikan (termasuk lintas remount via guard persisten) atau dibatalkan via Scan Ulang
        if (
          data.sessionId &&
          (
            data.sessionId === completedSessionIdRef.current ||
            data.sessionId === dismissedSessionIdRef.current ||
            isExitEventHandled(data.sessionId)
          )
        ) {
          return;
        }

        // Jika muncul sessionId baru dari tombol fisik gerbang keluar, langsung pindah ke layar pembayaran QR Code (/exit/payment)
        if (data.sessionId && data.sessionId !== activeSessionIdRef.current) {
          activeSessionIdRef.current = data.sessionId;
          setErrorMsg(null);
          setIotPaymentError(null);
          setIotPaymentSuccess(null);
          navigate('/exit/payment', {
            state: {
              session: data,
              jenisKendaraan: jenis,
              durasiSimulasi,
              saldo,
            },
          });
          return;
        }

        // Simpan data sesi keluar aktif untuk referensi pembayaran
        setPendingExit(data);
      } catch {
        // Abaikan kesalahan jaringan sementara saat polling background
      }
    };

    // Jalankan pemeriksaan awal lalu jadwalkan polling cepat tiap 250 ms agar freeze kamera & panel bayar bereaksi instan
    pollPendingExit();
    const intervalId = setInterval(pollPendingExit, 250);

    // Membersihkan interval saat komponen unmount atau dependensi berubah
    return () => {
      isMounted = false;
      clearInterval(intervalId);
    };
  }, [isIotDiorama, jenis, navigate]);

  // Hook useEffect untuk memantau konfirmasi pembayaran QRIS dari Dashboard Petugas agar Kiosk otomatis pindah ke /exit/success
  useEffect(() => {
    const activeSid = detectedPlate?.sessionId;
    if (!activeSid) return undefined;

    let isMounted = true;
    const pollOfficerConfirm = async () => {
      try {
        const res = await fetch('/api/iot/payment-gateway/qris/active', { cache: 'no-store' });
        if (!res.ok || !isMounted) return;
        const payload = await res.json();
        const confirmed = payload?.lastConfirmedExit;

        // Jika petugas sudah mengonfirmasi pembayaran QRIS untuk sesi aktif ini, langsung arahkan ke halaman sukses
        if (
          confirmed &&
          confirmed.sessionId === activeSid &&
          confirmed.sessionId !== completedSessionIdRef.current &&
          !isExitEventHandled(activeSid)
        ) {
          completedSessionIdRef.current = activeSid;
          markExitEventHandled(activeSid);
          navigate('/exit/success', {
            replace: true,
            state: {
              data: {
                ...confirmed,
                totalBiaya: confirmed.totalBiaya ?? confirmed.nominalTagihan ?? 0,
              },
              sessionId: activeSid,
              jenisKendaraan: jenis,
              fromIotDiorama: true,
            },
          });
        }
      } catch {
        // Abaikan gangguan jaringan sementara saat polling konfirmasi petugas
      }
    };

    pollOfficerConfirm();
    const timer = setInterval(pollOfficerConfirm, 800);
    return () => {
      isMounted = false;
      clearInterval(timer);
    };
  }, [detectedPlate?.sessionId, jenis, navigate]);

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
            `Saldo E-Toll (Rp ${saldoEtollNumerik.toLocaleString('id-ID')}) kurang untuk tagihan Rp ${nominalTagihan.toLocaleString('id-ID')}. Palang tetap tertutup.`,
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
      markExitEventHandled(pendingExit.sessionId, resData?.sessionId);
      const pesanSukses = resData?.pesan || 'Pembayaran lunas. Palang gerbang keluar terbuka.';
      setIotPaymentSuccess(pesanSukses);

      // Beri jeda singkat 900 ms agar pesan pembukaan palang servo terbaca sebelum berpindah ke layar /exit/success
      setTimeout(() => {
        navigate('/exit/success', {
          replace: true,
          state: {
            data: {
              ...resData,
              platNomor: resData?.platNomor || pendingExit.platNomor,
              totalBiaya: resData?.totalBiaya ?? resData?.nominalTagihan ?? nominalTagihan,
              pesan: pesanSukses,
            },
            sessionId: pendingExit.sessionId,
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
        message: 'Gagal terhubung ke server SPCT saat memproses pembayaran.',
        raw: null,
      });
      setIsProcessingIotPayment(false);
    }
  };

  // Fungsi pembantu inisiasiQrisKeOled untuk mengirim QR Code QRIS ke layar OLED gerbang keluar setelah ANPR memindai plat
  const inisiasiQrisKeOled = useCallback(async (platNomor, durasiOverride = null) => {
    try {
      const res = await fetch('/api/iot/payment-gateway/qris/init', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          platNomor,
          jenisKendaraan: jenis,
          durasiMenit: durasiOverride && durasiOverride > 0 ? durasiOverride : null,
        }),
      });
      if (!res.ok) return null;
      const data = await res.json().catch(() => null);
      // Jika tarif Rp 0 (Grace Period <= 10 menit), backend langsung membuka palang otomatis tanpa layar QRIS
      if (data?.status === 'GRATIS_OTOMATIS' || data?.autoGracePeriod) {
        const freeData = data.data || data;
        // Catat ID event Grace Period secara persisten agar polling tidak memantul ulang setelah kembali ke gerbang
        const freeId = freeData?.sessionId || freeData?.graceEventId || data?.graceEventId || null;
        if (freeId) {
          completedSessionIdRef.current = freeId;
        }
        markExitEventHandled(freeData?.sessionId, freeData?.graceEventId, data?.graceEventId);
        return {
          autoGracePeriod: true,
          graceEventId: freeId,
          data: freeData,
        };
      }
      if (data?.status === 'SUKSES' && data?.session) {
        activeSessionIdRef.current = data.session.sessionId;
        setPendingExit(data.session);
        return data.session;
      }
      return null;
    } catch {
      return null;
    }
  }, [jenis]);

  const ubahDurasiSimulasi = (nilaiDurasi) => {
    const durasiBaru = Number(nilaiDurasi);
    setDurasiSimulasi(durasiBaru);
    localStorage.setItem('spct_exit_durasi_simulasi', String(durasiBaru));
    // Jika plat keluar sudah terdeteksi, perbarui nominal & QR Code QRIS di OLED secara otomatis
    if (detectedPlate?.platNomor) {
      inisiasiQrisKeOled(detectedPlate.platNomor, durasiBaru).then((sesi) => {
        if (!sesi) return;
        // Jika perubahan durasi langsung memicu bebas biaya Grace Period, langsung pindah ke layar sukses
        if (sesi.autoGracePeriod) {
          const freeId = sesi.graceEventId || sesi.data?.sessionId || null;
          markExitEventHandled(freeId, sesi.data?.sessionId, sesi.data?.graceEventId);
          navigate('/exit/success', {
            replace: true,
            state: {
              data: { ...(sesi.data || {}), totalBiaya: 0 },
              graceEventId: freeId,
              sessionId: sesi.data?.sessionId || freeId,
              jenisKendaraan: jenis,
              fromIotDiorama: true,
            },
          });
          return;
        }
        setDetectedPlate((prev) => prev ? {
          ...prev,
          sessionId: sesi.sessionId,
          qrisInvoiceId: sesi.qrisInvoiceId,
          nominalTagihan: sesi.nominalTagihan,
          gate: sesi.gate,
          oledQrSent: Boolean(sesi.oledQrSent),
        } : prev);
      });
    }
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
        pesan: 'Gagal terhubung ke server SPCT saat memeriksa database kendaraan.',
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
          pesan: `Gerbang tidak sesuai: kendaraan ${cocok.platNomor} bertipe ${cocok.jenisKendaraan}, bukan gerbang keluar ${jenis}.`,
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
        pesan: 'Gagal terhubung ke server SPCT saat memeriksa database kendaraan.',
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
      // Catat ID sesi selesai pada guard persisten sebelum pindah ke layar sukses keluar
      markExitEventHandled(detectedPlate.sessionId, data?.sessionId);
      navigate('/exit/success', {
        replace: true,
        state: {
          data: {
            ...data,
            totalBiaya: data?.totalBiaya ?? data?.nominalTagihan ?? 0,
          },
          sessionId: detectedPlate.sessionId || data?.sessionId || null,
          jenisKendaraan: jenis,
          fromIotDiorama: Boolean(detectedPlate.fromIotDiorama),
        }
      });
    } catch (err) {
      console.error('Gagal memproses pembayaran keluar:', err);
      setErrorMsg('Gagal terhubung ke server SPCT.');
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
        setErrorMsg("alpr_microservice.py belum aktif. Jalankan 'jalankan_microservice_alpr.bat' lebih dulu.");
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
          const platResmi = cekDb.platNomor || platHasil;
          // Otomatis inisiasi sesi keluar: jika gratis (Rp 0) langsung ke /exit/success & buka palang, jika berbayar ke /exit/payment
          setScanStatusText('MENYIAPKAN KELUAR...');
          const sesiQris = await inisiasiQrisKeOled(platResmi, Number(durasiSimulasi));
          setIsScanning(false);
          if (sesiQris?.autoGracePeriod) {
            // Pastikan ID Grace Period tercatat persisten agar layar sukses tidak looping ulang setelah 10 detik
            const freeId = sesiQris.graceEventId || sesiQris.data?.sessionId || null;
            markExitEventHandled(freeId, sesiQris.data?.sessionId, sesiQris.data?.graceEventId);
            navigate('/exit/success', {
              replace: true,
              state: {
                data: { ...(sesiQris.data || {}), totalBiaya: 0 },
                graceEventId: freeId,
                sessionId: sesiQris.data?.sessionId || freeId,
                jenisKendaraan: jenis,
                fromIotDiorama: true,
              },
            });
            return;
          }
          if (sesiQris?.sessionId) {
            navigate('/exit/payment', {
              state: {
                session: sesiQris,
                jenisKendaraan: jenis,
                durasiSimulasi,
                saldo,
              },
            });
            return;
          }
          setErrorMsg('Gagal menyiapkan sesi pembayaran QRIS di server SPCT.');
          return;
        }

        if (response.status === 408 || alprRes.status === 'TIMEOUT') {
          setErrorMsg('Waktu pemindaian habis (15 detik). Plat keluar tidak terbaca kamera.');
          setIsScanning(false);
          return;
        }

        setErrorMsg(alprRes.pesan || `Gagal memindai plat dari kamera ALPR (${alprRes.status || response.status}).`);
        setIsScanning(false);
      } catch (err) {
        console.error('Gagal terhubung ke microservice ALPR:', err);
        setErrorMsg("alpr_microservice.py belum terhubung. Pastikan 'jalankan_microservice_alpr.bat' sedang berjalan.");
        setIsScanning(false);
      }
      return;
    }

    // ─────────────────────────────────────────────────────────────────
    // SKENARIO 2: MODE SIMULASI VIRTUAL (ANTREAN FIFO -> LANGSUNG PINDAH KE UI QR CODE /exit/payment)
    // ─────────────────────────────────────────────────────────────────
    if (!kendaraanTerdepan && antrean.length === 0) {
      setErrorMsg('Tidak ada kendaraan di dalam area parkir.');
      setIsScanning(false);
      return;
    }

    setScanStatusText('MENYIAPKAN QR PEMBAYARAN...');
    const platKeluar = kendaraanTerdepan ? kendaraanTerdepan.platNomor : null;
    if (!platKeluar) {
      setErrorMsg('Tidak ada plat kendaraan aktif yang siap diproses keluar.');
      setIsScanning(false);
      return;
    }

    try {
      const sesiQris = await inisiasiQrisKeOled(platKeluar, Number(durasiSimulasi));
      setIsScanning(false);
      // Jika gratis (Grace Period Rp 0), langsung ke layar sukses & buka palang tanpa menampilkan UI payment
      if (sesiQris?.autoGracePeriod) {
        // Catat ID event Grace Period secara persisten sebelum navigasi agar tidak kembali memantul ke layar sukses
        const freeId = sesiQris.graceEventId || sesiQris.data?.sessionId || null;
        markExitEventHandled(freeId, sesiQris.data?.sessionId, sesiQris.data?.graceEventId);
        navigate('/exit/success', {
          replace: true,
          state: {
            data: { ...(sesiQris.data || {}), totalBiaya: 0 },
            graceEventId: freeId,
            sessionId: sesiQris.data?.sessionId || freeId,
            jenisKendaraan: jenis,
            fromIotDiorama: true,
          },
        });
        return;
      }
      if (sesiQris?.sessionId) {
        navigate('/exit/payment', {
          state: {
            session: sesiQris,
            jenisKendaraan: jenis,
            durasiSimulasi,
            saldo,
          },
        });
        return;
      }
      setErrorMsg(`Gagal menyiapkan QR pembayaran untuk plat ${platKeluar}. Pastikan backend terbaru aktif.`);
    } catch (error) {
      console.error('Gagal menyiapkan QR keluar:', error);
      setErrorMsg('Gagal terhubung ke server SPCT.');
      setIsScanning(false);
    }
  };

  return (
    <div className={`${scanMode === 'ALPR' && !detectedPlate ? 'h-screen' : 'min-h-screen'} w-screen flex flex-col relative overflow-hidden text-slate-100 select-none`}>
      {/* Cahaya latar ambient halus bertema rose-coral untuk gerbang keluar */}
      <div className="pointer-events-none fixed inset-0 z-0 bg-[radial-gradient(ellipse_75%_45%_at_50%_-10%,rgba(244,63,94,0.06),transparent_70%)]" />

      {/* Header navigasi arsitektural konsisten dengan gerbang masuk (tinggi h-9 rounded-lg) */}
      <header className="kiosk-header relative z-20 w-full px-5 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3.5">
          <div className="flex items-center gap-2.5 pr-3.5 border-r border-white/10">
            <img src={logoSmartParking} alt="Smart Parking" className="w-8 h-8 object-contain" />
            <div className="hidden sm:flex flex-col leading-tight">
              <span className="text-sm font-semibold tracking-tight text-white">Smart Parking</span>
              <span className="text-[10px] font-mono font-medium text-rose-400 tracking-wider uppercase">Gerbang Keluar</span>
            </div>
          </div>

          {/* Toggle Pilihan Mode Keluar: Kamera ALPR Laptop vs Antrean FIFO Virtual */}
          <div className="kiosk-pill h-9 inline-flex items-center gap-1 p-1 rounded-lg text-xs">
            <button
              type="button"
              onClick={() => toggleScanMode('ALPR')}
              className={`h-7 px-3 rounded-md inline-flex items-center gap-1.5 transition-colors duration-150 cursor-pointer ${
                scanMode === 'ALPR'
                  ? 'kiosk-seg-exit font-semibold'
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
                  ? 'kiosk-seg-exit font-semibold'
                  : 'border border-transparent font-medium text-slate-400 hover:text-slate-100 hover:bg-white/[0.05]'
              }`}
            >
              <QueueListIcon className="w-3.5 h-3.5 shrink-0" />
              <span>Antrean FIFO</span>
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
              <NetworkIcon className="w-3.5 h-3.5 text-rose-400 shrink-0" />
              <span className="font-mono text-[11px]">{laptopUrl ? laptopUrl.replace(/https?:\/\//, '') : 'IP: Default'}</span>
            </button>
          )}

          <JenisKendaraanToggle jenis={jenis} accent="red" onChange={(j) => navigate(j === 'MOTOR' ? '/exit/motor' : '/exit')} />

          <button
            type="button"
            onClick={() => navigate(isMotor ? '/motor' : '/')}
            className="kiosk-btn-secondary h-9 px-3 rounded-lg inline-flex items-center gap-1.5 cursor-pointer text-xs font-medium"
          >
            <SwapIcon className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>Switch to Entrance</span>
          </button>

          <div className="kiosk-pill h-9 inline-flex items-center gap-2 text-slate-200 px-3 rounded-lg text-xs font-mono font-semibold">
            <span className="w-1.5 h-1.5 rounded-full bg-rose-400" aria-hidden="true" />
            <VideoIcon className="w-3.5 h-3.5 text-rose-400 shrink-0" />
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

      {/* Konten utama terminal kiosk keluar: kamera hampir penuh saat mode ALPR siaga, panel pembayaran saat plat terdeteksi, dan kartu ringkas saat Antrean FIFO */}
      <main className={`flex-1 flex items-center justify-center relative z-10 ${
        scanMode === 'ALPR' && !detectedPlate
          ? 'min-h-0 w-full px-4 sm:px-6 py-4 overflow-hidden'
          : 'px-5 sm:px-6 py-6 overflow-y-auto'
      }`}>
        {scanMode === 'ALPR' && !detectedPlate ? (
          /* Tata letak kamera hampir penuh layar tanpa tombol scan (pemindaian dipicu tombol fisik IoT gerbang keluar) */
          <div className="kiosk-surface relative w-full max-w-6xl h-full min-h-0 rounded-2xl p-2.5 sm:p-3 flex flex-col gap-3 overflow-hidden">
            {/* Area tampilan kamera ALPR gerbang keluar hampir memenuhi seluruh ruang layar */}
            <div className="relative flex-1 min-h-0 w-full rounded-xl bg-[#0b1016] border border-white/[0.08] flex items-center justify-center overflow-hidden">
              <AlprLiveFeed
                laptopUrl={laptopUrl}
                isMotor={isMotor}
                accent="rose"
                frozen={isScanning}
                onStatusChange={handleAlprStatusChange}
              />

              {/* Lencana identitas gerbang keluar mengambang di pojok kiri atas frame kamera */}
              <div className="absolute top-3 left-3 z-20 inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-[#090d11]/85 backdrop-blur-md border border-rose-500/35 text-rose-300 text-[11px] font-mono font-semibold tracking-wider uppercase">
                {isMotor ? <BikeIcon className="w-3.5 h-3.5" /> : <CarIcon className="w-3.5 h-3.5" />}
                <span>Gerbang Keluar · {isMotor ? 'Motor' : 'Mobil'}</span>
              </div>

              {/* Indikator status pemicu tombol fisik IoT di pojok kanan atas frame kamera */}
              <div className="absolute top-3 right-3 z-20 inline-flex items-center gap-2 h-8 px-3 rounded-lg bg-[#090d11]/85 backdrop-blur-md border border-white/[0.12] text-slate-200 text-[11px] font-mono font-medium">
                {isScanning ? (
                  <>
                    <LoaderIcon className="w-3.5 h-3.5 text-rose-400 animate-spin" />
                    <span className="text-rose-300 uppercase tracking-wider">Memindai...</span>
                  </>
                ) : (
                  <>
                    <span className="w-2 h-2 rounded-full bg-rose-400 animate-pulse" />
                    <span className="uppercase tracking-wider">Siap · Tombol IoT</span>
                  </>
                )}
              </div>
            </div>

            {/* Bilah status ringkas rata tengah di bawah kamera gerbang keluar tanpa tombol scan layar */}
            <div className="shrink-0 flex flex-col items-center gap-2.5 px-2 pb-1 text-center">
              <div className="flex flex-col items-center text-center">
                <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
                  {isScanning ? scanStatusText : 'PINTU KELUAR'}
                </h1>
                <p className="text-xs sm:text-[13px] text-slate-400 mt-0.5">
                  {isScanning
                    ? 'Memindai plat nomor kendaraan di depan kamera untuk validasi pembayaran'
                    : 'Posisikan plat nomor kendaraan di depan kamera lalu tekan tombol fisik gerbang keluar'}
                </p>
              </div>

              {/* Tampilan pesan galat ringkas apabila pemindaian kamera gerbang keluar gagal */}
              {errorMsg && (
                <div className="w-full text-rose-200 bg-rose-500/[0.09] px-3.5 py-2.5 rounded-xl border border-rose-500/30 text-xs flex flex-wrap items-center justify-center gap-2.5 text-center">
                  <div className="flex items-center gap-2">
                    <AlertTriangleIcon className="w-4 h-4 text-rose-400 shrink-0" />
                    <span className="font-medium leading-relaxed">{errorMsg}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => toggleScanMode('VIRTUAL')}
                    className="h-7 px-3 rounded-lg text-[11px] font-semibold bg-rose-500/15 hover:bg-rose-500/25 text-rose-200 border border-rose-500/35 transition-colors cursor-pointer shrink-0"
                  >
                    Gunakan Mode Antrean FIFO (Offline)
                  </button>
                </div>
              )}
            </div>
          </div>
        ) : scanMode === 'ALPR' && detectedPlate ? (
          /* Tata letak 2 kolom pasca-deteksi plat: kamera besar di kiri, QRIS OLED & Simulasi Pembayaran di kanan */
          <div className="kiosk-surface relative w-full max-w-5xl rounded-2xl p-5 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start overflow-hidden">
            {/* Kolom kiri: tampilan kamera & identitas plat terverifikasi */}
            <div className="lg:col-span-6 flex flex-col gap-3.5">
              <div className="relative w-full aspect-[16/10] rounded-xl bg-[#0b1016] border border-white/[0.08] flex items-center justify-center overflow-hidden">
                <AlprLiveFeed
                  laptopUrl={laptopUrl}
                  isMotor={isMotor}
                  accent="rose"
                  frozen={isScanning}
                  onStatusChange={handleAlprStatusChange}
                />
                <div className="absolute top-3 left-3 z-20 inline-flex items-center gap-1.5 h-7 px-3 rounded-lg bg-[#090d11]/85 backdrop-blur-md border border-rose-500/35 text-rose-300 text-[11px] font-mono font-semibold tracking-wider uppercase">
                  {isMotor ? <BikeIcon className="w-3.5 h-3.5" /> : <CarIcon className="w-3.5 h-3.5" />}
                  <span>Gerbang Keluar · {isMotor ? 'Motor' : 'Mobil'}</span>
                </div>
              </div>

              {/* Lencana plat terdeteksi */}
              <div className="flex items-center justify-between bg-[#0b1016] border border-emerald-500/30 rounded-xl px-4 py-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-emerald-500/12 border border-emerald-500/25 flex items-center justify-center shrink-0">
                    <CheckCircleIcon className="w-4 h-4 text-emerald-400" />
                  </div>
                  <div className="flex flex-col text-left leading-tight">
                    <span className="text-[10px] font-mono font-semibold uppercase tracking-wider text-emerald-400">
                      Plat Terverifikasi{detectedPlate.idSlot ? ` · Slot ${detectedPlate.idSlot.replace(/^M(\d+)/, 'B$1')}` : ''}
                    </span>
                    <span className="font-mono text-lg font-semibold tracking-widest text-white">
                      {detectedPlate.platNomor}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (detectedPlate?.sessionId) {
                      dismissedSessionIdRef.current = detectedPlate.sessionId;
                      fetch('/api/iot/payment-gateway/qris/cancel', { method: 'POST' }).catch(() => {});
                    }
                    setDetectedPlate(null);
                    setPendingExit(null);
                    setErrorMsg(null);
                  }}
                  disabled={isSubmittingExit}
                  className="kiosk-btn-secondary h-8 px-3 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshIcon className="w-3.5 h-3.5" />
                  <span>Scan Ulang</span>
                </button>
              </div>
            </div>

            {/* Kolom kanan: informasi QRIS OLED, panel Simulasi Exit inline, dan tombol konfirmasi pembayaran */}
            <div className="lg:col-span-6 w-full flex flex-col gap-3.5">
              {/* Indikator Payment Gateway QRIS aktif di layar OLED gerbang keluar menunggu konfirmasi petugas */}
              {detectedPlate?.sessionId && (
                <div className="bg-emerald-500/[0.08] border border-emerald-500/30 rounded-xl px-4 py-3 flex items-start gap-3 text-left">
                  <div className="w-8 h-8 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center shrink-0 mt-0.5">
                    <QrCodeIcon className="w-4 h-4 text-emerald-400" />
                  </div>
                  <div className="flex flex-col gap-0.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-mono font-semibold uppercase tracking-wider text-emerald-300">
                        QRIS Tampil di OLED Gerbang {detectedPlate.gate || (isMotor ? 4 : 3)}
                      </span>
                      <span className="font-mono text-xs font-bold text-white tabular-nums">
                        Rp {Number(detectedPlate.nominalTagihan ?? pendingExit?.nominalTagihan ?? 0).toLocaleString('id-ID')}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-300 leading-relaxed">
                      Silakan pindai QR Code QRIS pada layar OLED gerbang keluar untuk membayar. Setelah pembayaran berhasil, petugas akan mengonfirmasi untuk membuka palang secara otomatis.
                    </p>
                    {detectedPlate.qrisInvoiceId && (
                      <span className="text-[10px] font-mono text-slate-400">
                        Invoice: {detectedPlate.qrisInvoiceId}
                      </span>
                    )}
                  </div>
                </div>
              )}

              {/* Panel Simulasi Exit (Saldo E-Wallet & Durasi Parkir) inline */}
              <div className="bg-[#0b1016] border border-white/[0.08] rounded-xl p-4 flex flex-col gap-3">
                <div className="flex items-center gap-2 pb-2.5 border-b border-white/[0.08]">
                  <SlidersIcon className="w-4 h-4 text-rose-400 shrink-0" />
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
                      <span className="text-[10px] font-mono tabular-nums text-sky-400 font-semibold">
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
                        className={`bg-[#10151c] text-white h-9 pl-9 pr-3 rounded-lg border w-full text-sm font-mono tabular-nums focus:outline-none focus:ring-2 transition-colors ${
                          isSaldoInlineKurang
                            ? 'border-rose-500/60 focus:border-rose-400 focus:ring-rose-500/20'
                            : 'border-white/[0.11] focus:border-emerald-500/70 focus:ring-emerald-500/15'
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
                      className="bg-[#10151c] text-slate-100 h-9 px-3 rounded-lg border border-white/[0.11] w-full text-xs font-medium focus:outline-none focus:border-emerald-500/70 focus:ring-2 focus:ring-emerald-500/15 transition-colors cursor-pointer"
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
                  <div className="rounded-lg bg-rose-500/[0.1] border border-rose-500/35 px-3 py-2 text-[11px] text-rose-200 flex items-center gap-2 text-left">
                    <AlertTriangleIcon className="w-4 h-4 text-rose-400 shrink-0" />
                    <span>
                      Saldo <strong>Rp {saldoNumerikAktif.toLocaleString('id-ID')}</strong> kurang dari estimasi biaya{' '}
                      <strong>Rp {estimasiTarifAktif.toLocaleString('id-ID')}</strong> (kurang Rp {(estimasiTarifAktif - saldoNumerikAktif).toLocaleString('id-ID')}).
                    </span>
                  </div>
                )}
              </div>

              {errorMsg && (
                <div className="text-rose-200 bg-rose-500/[0.09] p-3.5 rounded-xl border border-rose-500/30 text-xs flex items-start gap-2 text-left">
                  <AlertTriangleIcon className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  <span className="font-medium leading-relaxed">{errorMsg}</span>
                </div>
              )}

              {/* Tombol konfirmasi proses pembayaran & keluar */}
              <button
                type="button"
                onClick={prosesKeluarSetelahDeteksi}
                disabled={isSubmittingExit}
                className="kiosk-btn-exit h-11 px-5 rounded-xl w-full flex items-center justify-center gap-2 cursor-pointer disabled:opacity-65 disabled:cursor-wait"
              >
                {isSubmittingExit ? (
                  <LoaderIcon className="w-4 h-4 animate-spin" />
                ) : (
                  <BanknoteIcon className="w-4 h-4" />
                )}
                <span className="font-semibold text-sm tracking-wide">
                  {isSubmittingExit ? 'Memproses Pembayaran...' : `Proses Keluar (${detectedPlate.platNomor})`}
                </span>
              </button>
            </div>
          </div>
        ) : (
          /* Tata letak kartu ringkas standar khusus untuk mode Antrean FIFO (simulasi tanpa kamera) */
          <div className="kiosk-surface relative w-full max-w-[540px] rounded-2xl p-6 sm:p-7 flex flex-col items-center overflow-hidden">
            {/* Label konteks gerbang & kendaraan */}
            <div className="inline-flex items-center gap-1.5 h-7 px-3 rounded-lg bg-rose-500/10 border border-rose-500/25 text-rose-300 text-[11px] font-mono font-semibold tracking-wider uppercase mb-5">
              {isMotor ? <BikeIcon className="w-3.5 h-3.5" /> : <CarIcon className="w-3.5 h-3.5" />}
              <span>Gerbang Keluar · {isMotor ? 'Motor' : 'Mobil'}</span>
            </div>

            {/* Bingkai visual antrean FIFO gerbang keluar */}
            <div className="relative w-full aspect-[16/9] rounded-xl bg-[#0b1016] border border-white/[0.08] mb-6 flex items-center justify-center overflow-hidden kiosk-scan-grid">
              {isScanning && (
                <div className="absolute left-4 right-4 h-[2px] bg-gradient-to-r from-transparent via-rose-400 to-transparent animate-scan-sweep z-20" />
              )}

              {isLoadingAntrean ? (
                <span className="relative z-10 text-xs font-medium text-slate-400 animate-pulse">
                  Mendeteksi kendaraan di area parkir...
                </span>
              ) : kendaraanTerdepan ? (
                <div className="relative z-10 flex flex-col items-center gap-2.5 px-5 text-center">
                  <span className="text-[11px] font-mono font-semibold tracking-wider uppercase px-2.5 py-0.5 rounded-md bg-amber-500/12 text-amber-300 border border-amber-500/25 inline-flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
                    Antrean 1 dari {antrean.length}
                  </span>
                  <div className="flex items-center gap-2.5 bg-white/[0.04] border border-white/10 px-5 py-2 rounded-xl">
                    {isMotor ? (
                      <BikeIcon className="w-5 h-5 text-rose-400" />
                    ) : (
                      <CarIcon className="w-5 h-5 text-rose-400" />
                    )}
                    <span className="font-mono text-2xl font-bold tracking-widest text-white">
                      {kendaraanTerdepan.platNomor}
                    </span>
                  </div>
                  <span className="text-xs text-slate-400">
                    Posisi Slot:{' '}
                    <strong className="font-mono text-emerald-400 font-semibold">
                      {kendaraanTerdepan.idSlot ? kendaraanTerdepan.idSlot.replace(/^M(\d+)/, 'B$1') : '-'}
                    </strong>
                  </span>
                </div>
              ) : (
                <div className="relative z-10 flex flex-col items-center gap-1.5 text-center px-5">
                  <div className="w-12 h-12 rounded-xl bg-white/[0.03] border border-white/[0.08] flex items-center justify-center mb-1">
                    {isMotor ? (
                      <BikeIcon className="w-6 h-6 text-slate-500" />
                    ) : (
                      <CarIcon className="w-6 h-6 text-slate-500" />
                    )}
                  </div>
                  <span className="text-xs font-semibold text-slate-300 tracking-wide uppercase">
                    Area Parkir Kosong
                  </span>
                  <span className="text-[11px] text-slate-500">
                    Belum ada kendaraan aktif di antrean keluar
                  </span>
                </div>
              )}
            </div>

            <div className="text-center flex flex-col gap-4 w-full">
              <div>
                <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-white">
                  {isScanning ? scanStatusText : 'PINTU KELUAR'}
                </h1>
                <p className="text-[13px] text-slate-400 mt-1">
                  {isScanning
                    ? 'Memproses validasi pembayaran kendaraan keluar'
                    : 'Pilih simulasi saldo dan durasi di panel kanan lalu tekan tombol keluar'}
                </p>
              </div>

              {errorMsg && (
                <div className="text-rose-200 bg-rose-500/[0.09] p-3.5 rounded-xl border border-rose-500/30 text-xs flex items-start gap-2 text-center justify-center">
                  <AlertTriangleIcon className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  <span className="font-medium leading-relaxed">{errorMsg}</span>
                </div>
              )}

              {/* Tombol aksi pemrosesan keluar kendaraan mode antrean FIFO */}
              <button
                type="button"
                onClick={simulateExitArrival}
                disabled={tombolNonaktif}
                className={`h-11 px-5 rounded-xl w-full flex items-center justify-center gap-2 transition-colors ${
                  !kendaraanTerdepan && antrean.length === 0
                    ? 'bg-white/[0.04] border border-white/[0.09] text-slate-500 cursor-not-allowed'
                    : 'kiosk-btn-exit cursor-pointer disabled:opacity-65 disabled:cursor-wait'
                }`}
              >
                {isScanning ? (
                  <LoaderIcon className="w-4 h-4 animate-spin" />
                ) : (
                  <QrCodeIcon className="w-4 h-4" />
                )}
                <span className="font-semibold text-sm tracking-wide">
                  {isScanning
                    ? 'Memproses Pembayaran...'
                    : (kendaraanTerdepan
                        ? `Keluar: ${kendaraanTerdepan.platNomor} (${kendaraanTerdepan.idSlot ? kendaraanTerdepan.idSlot.replace(/^M(\d+)/, 'B$1') : '-'})`
                        : 'Tidak Ada Kendaraan di Parkiran')}
                </span>
              </button>
            </div>
          </div>
        )}
      </main>

      {/* Modal Pembayaran Interaktif Kiosk Keluar Diorama IoT hanya tampil bila panel Simulasi Exit tidak aktif */}
      {false && isIotDiorama && pendingExit && pendingExit.active && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-md flex items-center justify-center z-50 p-4 overflow-y-auto">
          <div className="kiosk-surface relative rounded-2xl p-6 sm:p-7 w-full max-w-lg text-slate-100 max-h-[92vh] overflow-y-auto">
            {/* Header modal pembayaran menampilkan kategori gerbang dan status palang servo */}
            <div className="flex items-center justify-between gap-3 pb-4 border-b border-white/10">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-lg bg-rose-500/12 border border-rose-500/25 flex items-center justify-center shrink-0">
                  <ReceiptIcon className="w-4 h-4 text-rose-400" />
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
              <div className="mt-4 rounded-xl bg-emerald-500/12 border border-emerald-500/35 p-4 flex items-center gap-3 text-emerald-200">
                <CheckCircleIcon className="w-6 h-6 text-emerald-400 shrink-0" />
                <div className="text-left">
                  <div className="font-semibold text-sm text-white">{iotPaymentSuccess}</div>
                  <div className="text-xs text-emerald-200/80 mt-0.5">Mengalihkan ke layar konfirmasi keluar...</div>
                </div>
              </div>
            ) : (
              <>
                {/* Tab pilihan 2 metode pembayaran: Card Reader / E-Toll vs QRIS Nirkontak */}
                <div className="mt-4 grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#0b1016] border border-white/[0.08]">
                  {/* Tab 1: Card Reader / E-Toll */}
                  <button
                    type="button"
                    onClick={() => {
                      setIotPaymentMethod('ETOLL_MANDIRI');
                      setIotPaymentError(null);
                    }}
                    disabled={isProcessingIotPayment}
                    className={`h-9 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                      iotPaymentMethod === 'ETOLL_MANDIRI'
                        ? 'kiosk-seg-sky'
                        : 'text-slate-400 hover:text-slate-100 hover:bg-white/[0.04]'
                    }`}
                  >
                    <ContactlessIcon className="w-4 h-4" />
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
                    className={`h-9 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                      iotPaymentMethod === 'QRIS'
                        ? 'kiosk-seg-entry'
                        : 'text-slate-400 hover:text-slate-100 hover:bg-white/[0.04]'
                    }`}
                  >
                    <QrCodeIcon className="w-4 h-4" />
                    <span>QRIS Nirkontak</span>
                  </button>
                </div>

                {/* Konten metode pembayaran aktif */}
                {iotPaymentMethod === 'ETOLL_MANDIRI' ? (
                  <div className="mt-4 bg-[#0b1016] border border-white/[0.08] rounded-xl p-4 flex flex-col gap-3.5">
                    {/* Ilustrasi ringkas pembaca kartu NFC E-Toll */}
                    <div className="flex items-center justify-between gap-3 bg-[#10151c] border border-sky-500/25 rounded-lg px-4 py-3">
                      <div className="flex items-center gap-3">
                        <CreditCardIcon className="w-6 h-6 text-sky-400" />
                        <div className="leading-tight">
                          <span className="text-[10px] font-mono uppercase tracking-wider text-sky-400 block">
                            NFC E-TOLL READER
                          </span>
                          <span className="text-xs font-semibold text-white">e-Money / Flazz / Brizzi</span>
                        </div>
                      </div>
                      <ContactlessIcon className="w-5 h-5 text-sky-400 animate-pulse" />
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
                    <div className="inline-flex items-center gap-2 px-3 py-1 rounded-lg bg-emerald-500/12 border border-emerald-500/25 text-[10px] font-mono font-semibold tracking-wider uppercase text-emerald-300">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                      QRIS DINAMIS · SPCT SMART PARKING
                    </div>

                    {/* Bingkai putih kode QR SVG yang dibangkitkan deterministik dari data transaksi aktif */}
                    <div className="bg-white p-3 rounded-2xl shadow-lg ring-1 ring-white/15">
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
                      Pindai kode QRIS dengan e-Wallet atau Mobile Banking, lalu tekan tombol konfirmasi untuk membuka palang.
                    </p>
                  </div>
                )}

                {/* Peringatan kesalahan / SALDO_KURANG saat konfirmasi pembayaran gagal */}
                {iotPaymentError && (
                  <div className="mt-4 rounded-xl bg-rose-500/[0.1] border border-rose-500/35 p-3.5 flex flex-col gap-2.5 text-left">
                    <div className="flex items-start gap-2.5">
                      {iotPaymentError.isInsufficientBalance ? (
                        <WalletIcon className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
                      ) : (
                        <AlertTriangleIcon className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
                      )}
                      <div className="flex flex-col gap-0.5">
                        {iotPaymentError.isInsufficientBalance && (
                          <span className="text-xs font-semibold uppercase tracking-wider text-rose-200">
                            SALDO KURANG · Palang Servo Tetap Tertutup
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
                          className="flex-1 h-8 px-3 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-200 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                        >
                          <QrCodeIcon className="w-3.5 h-3.5" />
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
                          className="kiosk-btn-secondary h-8 px-3 rounded-lg text-xs font-medium cursor-pointer"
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
                  className={`mt-5 h-11 px-5 rounded-xl w-full flex items-center justify-center gap-2 font-semibold text-sm tracking-wide cursor-pointer disabled:opacity-65 disabled:cursor-wait ${
                    iotPaymentMethod === 'QRIS' ? 'kiosk-btn-entry' : 'kiosk-btn-exit'
                  }`}
                >
                  {isProcessingIotPayment ? (
                    <LoaderIcon className="w-4 h-4 animate-spin" />
                  ) : iotPaymentMethod === 'QRIS' ? (
                    <QrCodeIcon className="w-4 h-4" />
                  ) : (
                    <ContactlessIcon className="w-4 h-4" />
                  )}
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
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="kiosk-surface rounded-2xl p-6 w-full max-w-md text-slate-100">
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-white/[0.08]">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-rose-500/12 border border-rose-500/25 flex items-center justify-center">
                  <NetworkIcon className="w-4 h-4 text-rose-400" />
                </div>
                <h3 className="font-semibold text-base">Konfigurasi Kamera Laptop (Exit)</h3>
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
              Jika kamera berjalan di laptop lain pada Wi-Fi yang sama, masukkan IP laptop tersebut (port 5001). Contoh:{' '}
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
                  className="w-full h-10 bg-[#0b1016] border border-white/[0.11] rounded-lg px-3.5 text-sm font-mono text-rose-300 focus:outline-none focus:border-rose-500/70 focus:ring-2 focus:ring-rose-500/15 transition-colors"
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
                  className="kiosk-btn-exit h-9 px-4 rounded-lg text-xs font-semibold cursor-pointer"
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
