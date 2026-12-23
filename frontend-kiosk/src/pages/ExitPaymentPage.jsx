// =================================================================================================
// [HALAMAN KIOSK KELUAR: PEMBAYARAN QR CODE QRIS & SIMULASI E-WALLET] — Rute: /exit/payment
// Ditampilkan otomatis begitu pemindaian plat gerbang keluar (ALPR maupun Simulasi Virtual) berhasil.
// Menampilkan QR Code siap pindai kamera HP (identik dengan OLED), QR Midtrans Sandbox, dan deteksi
// otomatis pelunasan (auto-open palang & pindah ke /exit/success).
// =================================================================================================
import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
// Import logo resmi Smart Parking
import logoSmartParking from '../assets/Logo.png';
// Import ikon standar KioskIcons
import {
  AlertTriangleIcon,
  BikeIcon,
  CarIcon,
  CheckCircleIcon,
  ContactlessIcon,
  LoaderIcon,
  QrCodeIcon,
  RefreshIcon,
  SlidersIcon,
} from '../components/KioskIcons';

// Import utilitas pencatat ID event keluar agar layar gerbang tidak memantul kembali ke halaman sukses
import { markExitEventHandled } from '../utils/exitEventGuard';

// Fungsi pembantu drawQrCanvas untuk menggambar matriks QR Code biner dari backend ke elemen <canvas> secara tajam
function drawQrCanvas(canvas, qrSize, qrHex) {
  if (!canvas || !qrSize || !qrHex) return;
  const quiet = 3;
  const totalModules = qrSize + quiet * 2;
  const cell = Math.max(5, Math.floor(236 / totalModules));
  const dim = totalModules * cell;
  canvas.width = dim;
  canvas.height = dim;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Menggambar latar belakang putih solid untuk kontras tinggi saat dipindai kamera HP
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, dim, dim);

  // Menggambar modul gelap QR Code dari string heksadesimal bit-packed row-major
  ctx.fillStyle = '#000000';
  const hex = String(qrHex);
  for (let y = 0; y < qrSize; y += 1) {
    for (let x = 0; x < qrSize; x += 1) {
      const bitIdx = y * qrSize + x;
      const byteIdx = bitIdx >> 3;
      const hexPos = byteIdx << 1;
      if (hexPos + 1 >= hex.length) continue;
      const byteVal = parseInt(hex.slice(hexPos, hexPos + 2), 16);
      const bitPos = 7 - (bitIdx & 7);
      if ((byteVal >> bitPos) & 1) {
        ctx.fillRect((quiet + x) * cell, (quiet + y) * cell, cell, cell);
      }
    }
  }
}

// Fungsi pembantu parseSaldoRupiah untuk mengurai input saldo e-money secara aman (mendukung "5000", "5.000", "5k")
function parseSaldoRupiah(nilai) {
  if (typeof nilai === 'number' && Number.isFinite(nilai)) {
    return Math.max(0, Math.round(nilai));
  }
  const teks = String(nilai ?? '').trim().toLowerCase();
  if (!teks) return 0;
  const matchSingkat = teks.match(/^(\d+(?:[.,]\d+)?)\s*(k|rb|ribu)$/);
  if (matchSingkat) {
    const angka = parseFloat(matchSingkat[1].replace(',', '.'));
    return Number.isFinite(angka) ? Math.max(0, Math.round(angka * 1000)) : 0;
  }
  const digitSaja = teks.replace(/[^\d]/g, '');
  if (!digitSaja) return 0;
  const parsed = Number.parseInt(digitSaja, 10);
  return Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
}

// Fungsi pembantu formatDurasi untuk menampilkan lama parkir dalam format jam dan menit
function formatDurasi(menit) {
  const total = Math.max(0, Number(menit) || 0);
  if (total < 60) return `${total} menit`;
  const jam = Math.floor(total / 60);
  const sisa = total % 60;
  return sisa > 0 ? `${jam} jam ${sisa} menit` : `${jam} jam`;
}

// Komponen publik ExitPaymentPage untuk layar pembayaran QR Code & E-Money di dalam Kiosk Keluar
export default function ExitPaymentPage() {
  const location = useLocation();
  const navigate = useNavigate();

  // Membaca data sesi awal yang dikirim dari ExitScanPage saat scan plat berhasil
  const initialState = location.state || {};
  const jenis = initialState.jenisKendaraan || initialState.session?.jenisKendaraan || 'MOBIL';
  const isMotor = String(jenis).toUpperCase() === 'MOTOR';
  const jalurScanKembali = isMotor ? '/exit/motor' : '/exit';

  // State sesi pembayaran QRIS aktif (berisi qrSize, qrHex, scanUrl, midtransQrImageUrl, nominalTagihan, dll.)
  const [session, setSession] = useState(initialState.session || null);
  // State pilihan tampilan QR Code: 'PHONE' (QR URL Scan Kamera HP identik OLED) atau 'MIDTRANS' (QR Midtrans Simulator)
  const [qrView, setQrView] = useState('PHONE');
  // State simulasi durasi parkir (default mengikuti yang dikirim dari ExitScanPage)
  const [durasiSimulasi, setDurasiSimulasi] = useState(() => {
    if (initialState.durasiSimulasi !== undefined) return Number(initialState.durasiSimulasi);
    const saved = localStorage.getItem('spct_exit_durasi_simulasi');
    return saved !== null ? Number(saved) : 0;
  });
  // State saldo simulasi kartu E-Money untuk pengujian sukses maupun saldo tidak mencukupi
  const [saldoEmoney, setSaldoEmoney] = useState(() => {
    if (initialState.saldo !== undefined && initialState.saldo !== null && String(initialState.saldo).trim() !== '') {
      return String(initialState.saldo);
    }
    const savedSaldo = localStorage.getItem('spct_exit_saldo_simulasi');
    return savedSaldo !== null && savedSaldo.trim() !== '' ? savedSaldo : '10000';
  });
  // State status UI loading, error, dan umpan balik salin URL
  const [isUpdatingDurasi, setIsUpdatingDurasi] = useState(false);
  const [isCheckingMidtrans, setIsCheckingMidtrans] = useState(false);
  const [isSubmittingManual, setIsSubmittingManual] = useState(false);
  const [isTappingCard, setIsTappingCard] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [statusNotice, setStatusNotice] = useState(null);
  const [errorMsg, setErrorMsg] = useState(null);

  // Referensi elemen canvas untuk menggambar QR siap pindai kamera HP
  const qrCanvasRef = useRef(null);
  // Referensi mencegah navigasi sukses ganda
  const navigatedSuccessRef = useRef(false);
  // Referensi ID event gagal terakhir yang sudah ditangani agar tombol Coba Lagi tidak berulang ke layar gagal lama
  const handledFailEventIdRef = useRef(initialState.handledFailEventId || null);

  // Jika halaman dibuka langsung tanpa state sesi, coba pulihkan sesi aktif dari backend atau kembali ke scan
  useEffect(() => {
    if (session?.sessionId) return;
    let mounted = true;
    fetch('/api/iot/payment-gateway/qris/active', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!mounted) return;
        if (data?.session?.active) {
          setSession(data.session);
        } else {
          navigate(jalurScanKembali, { replace: true });
        }
      })
      .catch(() => {
        if (mounted) navigate(jalurScanKembali, { replace: true });
      });
    return () => { mounted = false; };
  }, [session?.sessionId, navigate, jalurScanKembali]);

  // Gambar ulang QR Code tajam ke canvas setiap kali sesi atau mode tampilan QR berubah
  useEffect(() => {
    const effectiveView = (qrView === 'MIDTRANS' && session?.midtransQrImageUrl) ? 'MIDTRANS' : 'PHONE';
    if (effectiveView === 'PHONE' && session?.qrSize > 0 && session?.qrHex && qrCanvasRef.current) {
      drawQrCanvas(qrCanvasRef.current, Number(session.qrSize), session.qrHex);
    }
  }, [qrView, session?.qrSize, session?.qrHex, session?.midtransQrImageUrl]);

  // Polling otomatis tiap 800ms untuk mendeteksi pelunasan dari Scan QR HP maupun Midtrans Sandbox (settlement)
  useEffect(() => {
    const activeSid = session?.sessionId;
    if (!activeSid) return undefined;

    let mounted = true;
    const pollSettlement = async () => {
      try {
        const res = await fetch('/api/iot/payment-gateway/qris/active', { cache: 'no-store' });
        if (!res.ok || !mounted) return;
        const payload = await res.json();
        const confirmed = payload?.lastConfirmedExit;
        const failed = payload?.lastFailedExit;

        // Jika pembayaran lunas (via Scan HP / Midtrans Sandbox / Tap E-Money / Petugas), langsung pindah ke /exit/success
        if (confirmed && confirmed.sessionId === activeSid && !navigatedSuccessRef.current) {
          navigatedSuccessRef.current = true;
          // Tandai ID sesi selesai pada guard persisten agar ExitScanPage tidak memproses ulang sesi ini
          markExitEventHandled(confirmed.sessionId, activeSid);
          navigate('/exit/success', {
            replace: true,
            state: {
              data: {
                ...confirmed,
                totalBiaya: confirmed.totalBiaya ?? confirmed.nominalTagihan ?? 0,
              },
              sessionId: confirmed.sessionId || activeSid,
              jenisKendaraan: jenis,
              fromIotDiorama: true,
            },
          });
          return;
        }

        // Jika terjadi gagal pembayaran E-Money (SALDO_KURANG) untuk sesi aktif ini, langsung pindah ke /exit/failed
        if (
          failed &&
          failed.sessionId === activeSid &&
          failed.eventId &&
          failed.eventId !== handledFailEventIdRef.current &&
          !navigatedSuccessRef.current
        ) {
          handledFailEventIdRef.current = failed.eventId;
          navigate('/exit/failed', {
            replace: true,
            state: {
              data: {
                ...failed,
                totalBiaya: failed.totalBiaya ?? failed.nominalTagihan ?? 0,
              },
              jenisKendaraan: jenis,
              saldo: failed.saldoEwallet,
              durasiSimulasi,
              fromExitPayment: true,
              session: payload?.session?.active ? payload.session : session,
              handledFailEventId: failed.eventId,
            },
          });
          return;
        }

        // Perbarui status Midtrans/sesi terbaru bila masih aktif
        if (payload?.session?.active && payload.session.sessionId === activeSid) {
          setSession((prev) => ({ ...(prev || {}), ...payload.session }));
        }
      } catch {
        // Abaikan gangguan jaringan sementara saat polling background
      }
    };

    pollSettlement();
    const timer = setInterval(pollSettlement, 800);
    return () => {
      mounted = false;
      clearInterval(timer);
    };
  }, [session?.sessionId, jenis, navigate]);

  // Handler mengubah durasi simulasi -> otomatis memperbarui nominal tarif, Order Midtrans, QR Kiosk, dan OLED
  const handleUbahDurasi = async (nilaiDurasi) => {
    const durasiBaru = Number(nilaiDurasi);
    setDurasiSimulasi(durasiBaru);
    localStorage.setItem('spct_exit_durasi_simulasi', String(durasiBaru));
    if (!session?.platNomor || isUpdatingDurasi) return;

    setIsUpdatingDurasi(true);
    setErrorMsg(null);
    setStatusNotice(null);
    try {
      const res = await fetch('/api/iot/payment-gateway/qris/init', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          platNomor: session.platNomor,
          jenisKendaraan: jenis,
          durasiMenit: durasiBaru > 0 ? durasiBaru : null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      // Jika durasi diubah ke gratis (Grace Period <= 10 menit / Rp 0), palang langsung terbuka & pindah ke /exit/success
      if (res.ok && (data?.status === 'GRATIS_OTOMATIS' || data?.autoGracePeriod) && !navigatedSuccessRef.current) {
        navigatedSuccessRef.current = true;
        // Ambil payload bebas biaya dan tandai seluruh ID event keluar agar tidak looping setelah 10 detik
        const freeData = data.data || data;
        const freeId = freeData?.sessionId || freeData?.graceEventId || data?.graceEventId || null;
        markExitEventHandled(freeId, freeData?.sessionId, freeData?.graceEventId, data?.graceEventId, session?.sessionId);
        navigate('/exit/success', {
          replace: true,
          state: {
            data: { ...freeData, totalBiaya: 0 },
            graceEventId: freeId,
            sessionId: freeData?.sessionId || freeId,
            jenisKendaraan: jenis,
            fromIotDiorama: true,
          },
        });
        return;
      }
      if (res.ok && data?.status === 'SUKSES' && data?.session) {
        setSession(data.session);
      } else {
        setErrorMsg(data?.pesan || 'Gagal memperbarui nominal QRIS.');
      }
    } catch {
      setErrorMsg('Gagal terhubung ke server SPCT saat memperbarui durasi.');
    } finally {
      setIsUpdatingDurasi(false);
    }
  };

  // Handler cek status pembayaran Midtrans Sandbox sekarang tanpa menunggu 2 detik
  const handleCekMidtrans = async () => {
    if (isCheckingMidtrans) return;
    setIsCheckingMidtrans(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/iot/payment-gateway/midtrans/check-now', { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (data?.status === 'SUKSES' && !navigatedSuccessRef.current) {
        navigatedSuccessRef.current = true;
        // Tandai ID sesi selesai pada guard persisten sebelum pindah ke layar sukses
        markExitEventHandled(data?.sessionId, session?.sessionId);
        navigate('/exit/success', {
          replace: true,
          state: {
            data: { ...data, totalBiaya: data.totalBiaya ?? data.nominalTagihan ?? 0 },
            sessionId: data?.sessionId || session?.sessionId || null,
            jenisKendaraan: jenis,
            fromIotDiorama: true,
          },
        });
      } else {
        setStatusNotice(data?.pesan || 'Status Midtrans masih menunggu pembayaran.');
      }
    } catch {
      setErrorMsg('Gagal memeriksa status ke Midtrans Sandbox.');
    } finally {
      setIsCheckingMidtrans(false);
    }
  };

  // Handler keluar gratis langsung apabila tarif Rp 0 (Grace Period <= 10 menit)
  const handleKeluarGratis = async () => {
    if (!session?.sessionId || isSubmittingManual) return;
    setIsSubmittingManual(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/iot/payment-gateway/qris/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: session.sessionId,
          namaPetugas: 'Kiosk Keluar (Grace Period)',
          durasiMenit: durasiSimulasi > 0 ? durasiSimulasi : null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.status === 'SUKSES') {
        navigatedSuccessRef.current = true;
        // Catat ID sesi selesai pada guard persisten agar tidak memicu pengalihan ulang
        markExitEventHandled(data?.sessionId, session?.sessionId);
        navigate('/exit/success', {
          replace: true,
          state: {
            data: { ...data, totalBiaya: 0 },
            sessionId: data?.sessionId || session?.sessionId || null,
            jenisKendaraan: jenis,
            fromIotDiorama: true,
          },
        });
      } else {
        setErrorMsg(data?.pesan || 'Gagal memproses keluar bebas biaya.');
        setIsSubmittingManual(false);
      }
    } catch {
      setErrorMsg('Gagal terhubung ke server SPCT.');
      setIsSubmittingManual(false);
    }
  };

  // Handler simulasi tempel kartu E-Money (sukses -> buka servo & /exit/success, saldo kurang -> /exit/failed)
  const handleSimulasiTapKartu = async () => {
    if (!session?.sessionId || isTappingCard) return;
    setIsTappingCard(true);
    setErrorMsg(null);
    setStatusNotice(null);

    const saldoNumerik = parseSaldoRupiah(saldoEmoney);
    localStorage.setItem('spct_exit_saldo_simulasi', String(saldoNumerik));

    try {
      const res = await fetch('/api/iot/confirm-exit-payment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: session.sessionId,
          metodePembayaran: 'ETOLL_MANDIRI',
          saldoEwallet: saldoNumerik,
          durasiMenit: durasiSimulasi > 0 ? durasiSimulasi : null,
        }),
      });
      const data = await res.json().catch(() => ({}));

      if (res.status === 402 || data?.status === 'SALDO_KURANG') {
        if (data?.eventId) {
          handledFailEventIdRef.current = data.eventId;
        }
        navigate('/exit/failed', {
          replace: true,
          state: {
            data: {
              ...data,
              totalBiaya: data?.totalBiaya ?? data?.nominalTagihan ?? Number(session?.nominalTagihan || 0),
            },
            jenisKendaraan: jenis,
            saldo: saldoNumerik,
            durasiSimulasi,
            fromExitPayment: true,
            session,
            handledFailEventId: data?.eventId || null,
          },
        });
        return;
      }

      if (res.ok && data?.status === 'SUKSES') {
        navigatedSuccessRef.current = true;
        // Catat ID sesi selesai pada guard persisten agar ExitScanPage tidak memproses ulang sesi lama
        markExitEventHandled(data?.sessionId, session?.sessionId);
        navigate('/exit/success', {
          replace: true,
          state: {
            data: {
              ...data,
              totalBiaya: data?.totalBiaya ?? data?.nominalTagihan ?? 0,
            },
            sessionId: data?.sessionId || session?.sessionId || null,
            jenisKendaraan: jenis,
            fromIotDiorama: true,
          },
        });
        return;
      }

      setErrorMsg(data?.pesan || `Gagal memproses kartu E-Money (HTTP ${res.status}).`);
      setIsTappingCard(false);
    } catch {
      setErrorMsg('Gagal terhubung ke server SPCT saat memproses kartu E-Money.');
      setIsTappingCard(false);
    }
  };

  // Handler tombol kembali / scan ulang: batalkan sesi QRIS & kembalikan OLED ke tampilan awal
  const handleKembaliKeScan = async () => {
    try {
      await fetch('/api/iot/payment-gateway/qris/cancel', { method: 'POST' });
    } catch {
      // Abaikan jika backend tidak terjangkau saat batal
    }
    navigate(jalurScanKembali, { replace: true });
  };

  const nominalTagihan = Number(session?.nominalTagihan || 0);
  const isGratis = nominalTagihan === 0;
  const isMidtrans = session?.paymentProvider === 'MIDTRANS_SANDBOX';
  const effectiveQrView = (qrView === 'MIDTRANS' && session?.midtransQrImageUrl) ? 'MIDTRANS' : 'PHONE';

  return (
    <div className="min-h-screen w-screen flex flex-col relative overflow-x-hidden text-slate-100 select-none">
      {/* Latar ambient halus gerbang keluar */}
      <div className="pointer-events-none fixed inset-0 z-0 bg-[radial-gradient(ellipse_75%_45%_at_50%_-10%,rgba(16,185,129,0.08),transparent_70%)]" />

      {/* Header Kiosk Keluar */}
      <header className="kiosk-header relative z-20 w-full px-5 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <img src={logoSmartParking} alt="Smart Parking" className="w-8 h-8 object-contain" />
          <div className="flex flex-col leading-tight">
            <span className="text-sm font-semibold tracking-tight text-white">Smart Parking</span>
            <span className="text-[10px] font-mono font-medium text-emerald-400 tracking-wider uppercase">
              Pembayaran Gerbang Keluar · {isMotor ? 'Motor' : 'Mobil'}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-emerald-500/12 border border-emerald-500/30 text-emerald-300 text-[11px] font-mono font-semibold">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            <span>{isMidtrans ? 'Midtrans Sandbox · Auto' : 'QRIS Auto-Detect'}</span>
          </span>
          <button
            type="button"
            onClick={handleKembaliKeScan}
            className="kiosk-btn-secondary h-8 px-3 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshIcon className="w-3.5 h-3.5" />
            <span>Scan Ulang</span>
          </button>
        </div>
      </header>

      {/* Konten Utama Pembayaran Berdampingan: Kiri QRIS & Kanan "Atau Tempelkan Kartu" */}
      <main className="flex-1 flex items-center justify-center px-5 py-6 relative z-10">
        <div className="kiosk-surface w-full max-w-[900px] rounded-2xl p-6 sm:p-7 flex flex-col gap-5">
          {/* Baris Atas: Identitas Kendaraan, Total Tagihan Resmi, dan Simulasi Durasi */}
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-white/[0.08]">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center shrink-0">
                {isMotor ? <BikeIcon className="w-5 h-5 text-emerald-400" /> : <CarIcon className="w-5 h-5 text-emerald-400" />}
              </div>
              <div className="flex flex-col leading-tight">
                <span className="text-[10px] font-mono uppercase tracking-wider text-emerald-400">
                  Plat Terverifikasi · Gate {session?.gate || (isMotor ? 4 : 3)} · Slot {session?.idSlot ? String(session.idSlot).replace(/^M(\d+)/, 'B$1') : '-'}
                </span>
                <span className="font-mono text-2xl font-bold tracking-widest text-white">
                  {session?.platNomor || '-'}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {/* Pemilih Simulasi Durasi */}
              <div className="flex items-center gap-2 bg-[#0b1016] border border-white/[0.09] rounded-xl px-3 py-2">
                <SlidersIcon className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                <select
                  value={durasiSimulasi}
                  onChange={(e) => handleUbahDurasi(Number(e.target.value))}
                  disabled={isUpdatingDurasi}
                  aria-label="Simulasi Durasi Parkir"
                  className="bg-transparent text-slate-100 text-xs font-mono cursor-pointer focus:outline-none"
                >
                  <option value="0" className="bg-slate-900">Real-time ({formatDurasi(session?.durasiMenit)})</option>
                  <option value="5" className="bg-slate-900">5 Menit (Gratis Rp 0)</option>
                  <option value="60" className="bg-slate-900">1 Jam (Rp 5.000)</option>
                  <option value="600" className="bg-slate-900">10 Jam (Rp 9.000)</option>
                  <option value="800" className="bg-slate-900">14 Jam (Rp 10.000)</option>
                </select>
              </div>

              {/* Kotak Ringkas Total Tagihan Resmi */}
              <div className="rounded-xl bg-emerald-500/12 border border-emerald-500/35 px-4 py-2 text-right">
                <span className="text-[10px] font-mono uppercase tracking-wider text-emerald-300 block">
                  Total Tagihan · {formatDurasi(session?.durasiMenit)}
                </span>
                <span className="font-mono text-2xl font-extrabold text-white tabular-nums leading-tight">
                  Rp {nominalTagihan.toLocaleString('id-ID')}
                </span>
              </div>
            </div>
          </div>

          {/* Banner Bebas Biaya Grace Period (Rp 0) bila durasi <= 10 menit */}
          {isGratis && (
            <div className="rounded-xl bg-emerald-500/12 border border-emerald-500/35 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-left">
                <CheckCircleIcon className="w-5 h-5 text-emerald-400 shrink-0" />
                <div className="text-xs text-slate-200">
                  <strong className="text-emerald-300">Bebas Biaya (Grace Period ≤ 10 Menit)</strong> — Anda dapat langsung keluar tanpa biaya, atau ubah simulasi durasi di atas untuk menguji QRIS / Tap Kartu.
                </div>
              </div>
              <button
                type="button"
                onClick={handleKeluarGratis}
                disabled={isSubmittingManual}
                className="h-9 px-4 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-60 shrink-0"
              >
                {isSubmittingManual ? <LoaderIcon className="w-3.5 h-3.5 animate-spin" /> : <CheckCircleIcon className="w-3.5 h-3.5" />}
                <span>Keluar Gratis (Rp 0)</span>
              </button>
            </div>
          )}

          {/* Layout 2 Kolom Sejajar Tanpa Tab: Kiri QRIS | Kanan "Atau Tempelkan Kartu" */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-stretch">
            {/* ==================== KOLOM KIRI: BAYAR DENGAN QRIS ==================== */}
            <div className="rounded-2xl bg-[#0b1016] border border-emerald-500/25 p-5 flex flex-col items-center justify-between gap-3.5">
              <div className="w-full flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
                    <QrCodeIcon className="w-4 h-4 text-emerald-400" />
                  </div>
                  <div className="text-left leading-tight">
                    <h2 className="text-sm font-bold text-white">Bayar dengan QRIS</h2>
                    <span className="text-[10px] font-mono text-emerald-300/80 uppercase">Scan dari Layar atau OLED</span>
                  </div>
                </div>

                {session?.midtransQrImageUrl && (
                  <div className="inline-flex p-0.5 rounded-lg bg-white/[0.04] border border-white/[0.08] text-[10px] font-mono">
                    <button
                      type="button"
                      onClick={() => setQrView('PHONE')}
                      className={`px-2 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
                        effectiveQrView === 'PHONE' ? 'bg-emerald-500/25 text-emerald-200' : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Scan HP
                    </button>
                    <button
                      type="button"
                      onClick={() => setQrView('MIDTRANS')}
                      className={`px-2 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
                        effectiveQrView === 'MIDTRANS' ? 'bg-sky-500/25 text-sky-200' : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Midtrans
                    </button>
                  </div>
                )}
              </div>

              {/* Kotak QR Code Putih Kontras Tinggi */}
              <div className="bg-white rounded-2xl p-3 shadow-lg border-2 border-white/85 flex flex-col items-center justify-center">
                {isUpdatingDurasi ? (
                  <div className="w-[210px] h-[210px] flex flex-col items-center justify-center gap-2 text-slate-600">
                    <LoaderIcon className="w-6 h-6 animate-spin text-emerald-600" />
                    <span className="font-mono text-xs">Memperbarui QR...</span>
                  </div>
                ) : effectiveQrView === 'MIDTRANS' && session?.midtransQrImageUrl ? (
                  <img
                    src={session.midtransQrImageUrl}
                    alt={`Midtrans QRIS ${session.platNomor}`}
                    className="w-[210px] h-[210px] object-contain block"
                  />
                ) : (
                  <canvas
                    ref={qrCanvasRef}
                    className="w-[210px] h-[210px] block"
                    style={{ imageRendering: 'pixelated' }}
                  />
                )}
                <span className="mt-1.5 font-mono text-[10px] font-bold text-slate-700 tracking-wider uppercase">
                  {effectiveQrView === 'MIDTRANS' ? 'MIDTRANS SANDBOX QRIS' : 'ARAHKAN KAMERA HP KE QR INI'}
                </span>
              </div>

              {/* Info Link & Tombol Cepat Midtrans Simulator */}
              <div className="w-full flex flex-col items-center gap-2">
                {session?.scanUrl && effectiveQrView === 'PHONE' && (
                  <a
                    href={session.scanUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="font-mono text-[10px] text-emerald-300/90 hover:underline break-all text-center"
                  >
                    {session.scanUrl}
                  </a>
                )}

                <p className="text-[11px] text-slate-400 text-center leading-relaxed">
                  Palang terbuka otomatis segera setelah pembayaran QRIS selesai &amp; lunas.
                </p>

                {isMidtrans && session?.midtransQrImageUrl && (
                  <div className="flex flex-wrap items-center justify-center gap-1.5 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        if (navigator.clipboard) {
                          navigator.clipboard.writeText(session.midtransQrImageUrl).then(() => {
                            setCopiedUrl(true);
                            setTimeout(() => setCopiedUrl(false), 2500);
                          }).catch(() => {});
                        }
                      }}
                      className="kiosk-btn-secondary h-7 px-2.5 rounded-md text-[11px] font-medium cursor-pointer"
                    >
                      {copiedUrl ? 'Disalin!' : 'Salin URL'}
                    </button>
                    <a
                      href={session.midtransSimulatorUrl || 'https://simulator.sandbox.midtrans.com/v2/qris/index'}
                      target="_blank"
                      rel="noreferrer"
                      className="h-7 px-2.5 rounded-md text-[11px] font-semibold bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200 border border-emerald-400/35 inline-flex items-center transition-colors"
                    >
                      Simulator ↗
                    </a>
                    <button
                      type="button"
                      onClick={handleCekMidtrans}
                      disabled={isCheckingMidtrans}
                      className="kiosk-btn-secondary h-7 px-2.5 rounded-md text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <RefreshIcon className={`w-3 h-3 ${isCheckingMidtrans ? 'animate-spin' : ''}`} />
                      <span>Cek</span>
                    </button>
                  </div>
                )}

                {statusNotice && (
                  <div className="w-full rounded-lg bg-sky-500/10 border border-sky-500/30 px-2.5 py-1.5 text-[11px] text-sky-200 text-center">
                    {statusNotice}
                  </div>
                )}
              </div>
            </div>

            {/* ==================== KOLOM KANAN: ATAU TEMPELKAN KARTU ==================== */}
            <div className="rounded-2xl bg-[#0b1016] border border-sky-500/25 p-6 sm:p-7 flex flex-col items-center justify-between text-center gap-5">
              <div className="flex-1 flex flex-col items-center justify-center gap-4 py-2">
                <div className="w-20 h-20 rounded-2xl bg-sky-500/15 border border-sky-400/35 flex items-center justify-center">
                  <ContactlessIcon className="w-11 h-11 text-sky-300" />
                </div>
                <div className="flex flex-col gap-2 max-w-sm">
                  <span className="text-xs sm:text-sm font-mono font-semibold uppercase tracking-widest text-sky-400">
                    Atau Tempelkan Kartu
                  </span>
                  <h2 className="text-2xl sm:text-3xl font-extrabold text-white leading-tight tracking-tight">
                    Tempelkan Kartu E-Money Anda di Perangkat yang Tersedia
                  </h2>
                </div>
              </div>

              {/* Panel ringkas simulasi Tap Kartu E-Money untuk pengujian lunas maupun saldo tidak mencukupi */}
              <div className="w-full pt-4 border-t border-white/[0.08] flex flex-col gap-2.5 text-left">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-mono uppercase tracking-wider text-slate-400">Simulasi Saldo E-Money</span>
                  <span className="font-mono font-semibold text-sky-300 tabular-nums">
                    Rp {parseSaldoRupiah(saldoEmoney).toLocaleString('id-ID')}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="relative flex items-center flex-1">
                    <span className="absolute left-3 text-xs font-mono font-semibold text-slate-400">Rp</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={saldoEmoney}
                      onChange={(e) => {
                        setSaldoEmoney(e.target.value);
                        localStorage.setItem('spct_exit_saldo_simulasi', e.target.value);
                      }}
                      placeholder="10000"
                      aria-label="Saldo Kartu E-Money"
                      className="bg-[#10151c] text-white h-9 pl-9 pr-3 rounded-lg border border-white/[0.11] w-full text-xs font-mono tabular-nums focus:outline-none focus:border-sky-400/70 focus:ring-2 focus:ring-sky-500/15 transition-colors"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleSimulasiTapKartu}
                    disabled={isTappingCard || !session?.sessionId}
                    className="h-9 px-3.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/40 text-sky-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50 shrink-0"
                  >
                    {isTappingCard ? (
                      <LoaderIcon className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <ContactlessIcon className="w-3.5 h-3.5" />
                    )}
                    <span>{isTappingCard ? 'Memproses...' : 'Tap Kartu'}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          {errorMsg && (
            <div className="text-rose-200 bg-rose-500/[0.09] p-3.5 rounded-xl border border-rose-500/30 text-xs flex items-start gap-2 text-left">
              <AlertTriangleIcon className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span className="font-medium leading-relaxed">{errorMsg}</span>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
