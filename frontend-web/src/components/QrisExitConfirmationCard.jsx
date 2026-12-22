// =================================================================================================
// [KOMPONEN PETUGAS LAPANGAN] — Panel Konfirmasi Payment Gateway QRIS & Layar OLED Gerbang Keluar
// Menampilkan sesi QRIS aktif setelah kamera ANPR gerbang keluar berhasil memindai plat kendaraan,
// pratinjau QR Code QRIS yang sama persis dengan OLED fisik, serta tombol konfirmasi pembukaan palang.
// =================================================================================================
import { useState, useEffect, useCallback } from 'react';
// Import pustaka qrcode untuk merender pratinjau QR Code QRIS identik dengan bitmap OLED
import QRCode from 'qrcode';
// Import ikon standar Lucide untuk status QRIS, gerbang, dan tombol aksi petugas
import {
  AlertCircle,
  Bike,
  CarFront,
  CheckCircle2,
  Clock,
  Loader2,
  QrCode,
  Radio,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
// Import hook useLanguage untuk dukungan dwibahasa Indonesia & Inggris
import { useLanguage } from '../context/LanguageContext';

// Alamat dasar backend Spring Boot (otomatis memakai proxy Vite '/api' saat berjalan di HTTPS)
const API_BASE =
  typeof window !== 'undefined' && window.location.protocol === 'https:'
    ? ''
    : 'http://localhost:8081';

// Helper formatDurasi untuk menampilkan lama parkir dalam format jam & menit yang ringkas
function formatDurasi(menit, lang) {
  const total = Math.max(0, Number(menit) || 0);
  if (total < 60) {
    return lang === 'en' ? `${total} min` : `${total} menit`;
  }
  const jam = Math.floor(total / 60);
  const sisa = total % 60;
  if (lang === 'en') {
    return sisa > 0 ? `${jam}h ${sisa}m` : `${jam}h`;
  }
  return sisa > 0 ? `${jam} jam ${sisa} mnt` : `${jam} jam`;
}

// Helper formatRupiah untuk memformat nominal tagihan parkir dalam Rupiah Indonesia
function formatRupiah(nominal) {
  const angka = Math.max(0, Number(nominal) || 0);
  return `Rp ${angka.toLocaleString('id-ID')}`;
}

// Komponen publik QrisExitConfirmationCard untuk panel konfirmasi pembayaran QRIS petugas
export default function QrisExitConfirmationCard({ compact = false, onPaymentConfirmed }) {
  // Mengambil helper translasi t dan bahasa aktif lang dari context
  const { t, lang } = useLanguage();
  // State status lengkap dari endpoint GET /api/iot/payment-gateway/qris/active
  const [gatewayState, setGatewayState] = useState({
    mode: 'FULL_APP',
    mqttConnected: false,
    servoAutoCloseMs: 5000,
    session: null,
    lastConfirmedExit: null,
  });
  // State data URL PNG hasil render QR Code QRIS
  const [qrDataUrl, setQrDataUrl] = useState('');
  // State penanda proses aksi konfirmasi, kirim ulang, atau pembatalan
  const [isConfirming, setIsConfirming] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [isCancelling, setIsCancelling] = useState(false);
  // State umpan balik pesan sukses atau galat kepada petugas
  const [feedback, setFeedback] = useState(null);

  // Membaca nama petugas dari sesi login aktif untuk dicatat saat konfirmasi pembayaran
  const getNamaPetugas = () => {
    try {
      const user = JSON.parse(sessionStorage.getItem('spct_user') || '{}');
      return user.namaLengkap || user.username || 'Petugas Lapangan';
    } catch {
      return 'Petugas Lapangan';
    }
  };

  // Fungsi memoize fetchQrisStatus untuk mengambil status sesi QRIS keluar terbaru dari backend
  const fetchQrisStatus = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE}/api/iot/payment-gateway/qris/active`, { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        setGatewayState(data);
      }
    } catch {
      // Abaikan gangguan sementara saat polling latar belakang
    }
  }, []);

  // Polling berkala setiap 1 detik agar sesi QRIS dari kamera ANPR keluar langsung tampil instan
  useEffect(() => {
    fetchQrisStatus();
    const timer = setInterval(fetchQrisStatus, 1000);
    return () => clearInterval(timer);
  }, [fetchQrisStatus]);

  // Ekstrak sesi QRIS aktif dan riwayat konfirmasi terakhir
  const activeSession = gatewayState?.session?.active ? gatewayState.session : null;
  const lastConfirmed = gatewayState?.lastConfirmedExit || null;
  const qrSourceText = activeSession?.qrisCompactPayload || activeSession?.qrisPayload || '';

  // Render gambar QR Code nyata setiap kali payload QRIS sesi aktif berubah
  useEffect(() => {
    let active = true;
    if (!qrSourceText) {
      setQrDataUrl('');
      return () => { active = false; };
    }
    QRCode.toDataURL(qrSourceText, {
      width: 200,
      margin: 2,
      errorCorrectionLevel: 'L',
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => { active = false; };
  }, [qrSourceText]);

  // Hilangkan pesan feedback otomatis setelah 7 detik agar tampilan kembali bersih
  useEffect(() => {
    if (!feedback) return undefined;
    const tId = setTimeout(() => setFeedback(null), 7000);
    return () => clearTimeout(tId);
  }, [feedback]);

  // Handler konfirmasi pembayaran QRIS oleh petugas -> membuka palang servo & melepaskan slot
  const handleConfirmPayment = async () => {
    if (!activeSession || isConfirming) return;
    setIsConfirming(true);
    setFeedback(null);
    try {
      const res = await fetch(`${API_BASE}/api/iot/payment-gateway/qris/confirm`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: activeSession.sessionId,
          namaPetugas: getNamaPetugas(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.status !== 'SUKSES') {
        setFeedback({
          type: 'error',
          text: data.pesan || (lang === 'en' ? 'Failed to confirm QRIS payment.' : 'Gagal mengonfirmasi pembayaran QRIS.'),
        });
      } else {
        setFeedback({
          type: 'success',
          text: data.pesan || t('qris.autoRevertHint', 'Palang terbuka — OLED otomatis kembali ke tampilan awal saat palang tertutup.'),
        });
        await fetchQrisStatus();
        if (typeof onPaymentConfirmed === 'function') {
          onPaymentConfirmed(data);
        }
      }
    } catch {
      setFeedback({
        type: 'error',
        text: lang === 'en' ? 'Cannot reach SPCT backend server.' : 'Tidak dapat terhubung ke server backend SPCT.',
      });
    } finally {
      setIsConfirming(false);
    }
  };

  // Handler kirim ulang QR Code QRIS aktif ke layar OLED ESP32 via MQTT
  const handleResendOled = async () => {
    if (!activeSession || isResending) return;
    setIsResending(true);
    try {
      const res = await fetch(`${API_BASE}/api/iot/payment-gateway/qris/resend-oled`, { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      setFeedback({
        type: res.ok && data.status === 'SUKSES' ? 'info' : 'error',
        text: data.pesan || (lang === 'en' ? 'QR resend requested.' : 'Permintaan kirim ulang QR ke OLED diproses.'),
      });
    } catch {
      setFeedback({
        type: 'error',
        text: lang === 'en' ? 'Failed to resend QR to OLED.' : 'Gagal mengirim ulang QR ke OLED.',
      });
    } finally {
      setIsResending(false);
    }
  };

  // Handler batalkan sesi pembayaran QRIS aktif dan kembalikan OLED ke tampilan standby awal
  const handleCancelSession = async () => {
    if (!activeSession || isCancelling) return;
    setIsCancelling(true);
    try {
      const res = await fetch(`${API_BASE}/api/iot/payment-gateway/qris/cancel`, { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      setFeedback({
        type: 'info',
        text: data.pesan || (lang === 'en' ? 'QRIS session cancelled and OLED reset.' : 'Sesi QRIS dibatalkan dan OLED dikembalikan ke tampilan awal.'),
      });
      await fetchQrisStatus();
    } catch {
      setFeedback({
        type: 'error',
        text: lang === 'en' ? 'Failed to cancel QRIS session.' : 'Gagal membatalkan sesi QRIS.',
      });
    } finally {
      setIsCancelling(false);
    }
  };

  // Pada mode compact (Live Dashboard), sembunyikan kartu ketika tidak ada sesi aktif maupun feedback baru
  if (compact && !activeSession && !feedback) {
    return null;
  }

  const isMotor = activeSession?.jenisKendaraan === 'MOTOR';
  const VehicleIcon = isMotor ? Bike : CarFront;
  const gateText = activeSession
    ? (isMotor
        ? (lang === 'en' ? `Gate ${activeSession.gate || 4} · Exit Motorcycle` : `Gerbang ${activeSession.gate || 4} · Keluar Motor`)
        : (lang === 'en' ? `Gate ${activeSession.gate || 3} · Exit Car` : `Gerbang ${activeSession.gate || 3} · Keluar Mobil`))
    : '-';

  return (
    <section
      aria-label={t('qris.title', 'Payment Gateway QRIS — Gerbang Keluar')}
      className={`dashboard-card rounded-xl border p-5 transition-colors ${
        activeSession
          ? 'border-emerald-500/50 ring-1 ring-emerald-500/20'
          : 'border-outline-variant/60'
      }`}
    >
      {/* Header panel Payment Gateway QRIS */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3.5 border-b border-outline-variant/50">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 ${
            activeSession
              ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-500'
              : 'bg-surface-container border-outline-variant/50 text-on-surface-variant'
          }`}>
            <QrCode className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-on-surface leading-tight truncate">
              {t('qris.title', 'Payment Gateway QRIS — Gerbang Keluar')}
            </h2>
            <p className="text-xs text-text-muted mt-0.5">
              {t('qris.subtitle', 'QR Code QRIS otomatis tampil di layar OLED gerbang keluar setelah kamera ANPR memindai plat kendaraan.')}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* Lencana status koneksi MQTT/OLED */}
          <span className={`inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md text-[11px] font-mono border ${
            gatewayState.mqttConnected
              ? 'spct-tone-emerald bg-emerald-500/10 border-emerald-500/25'
              : 'text-text-muted bg-surface-container border-outline-variant/50'
          }`}>
            <Radio className="w-3 h-3" strokeWidth={2} aria-hidden="true" />
            <span>
              {gatewayState.mqttConnected
                ? t('qris.oledActive', 'QRIS Tampil di OLED')
                : t('qris.mqttOffline', 'MQTT Offline (Mode Web)')}
            </span>
          </span>

          {/* Lencana status aktif vs siaga */}
          <span className={`inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md text-[11px] font-mono font-semibold border ${
            activeSession
              ? 'spct-tone-amber bg-amber-500/15 border-amber-500/35'
              : 'text-text-muted bg-surface-container border-outline-variant/50'
          }`}>
            <span className={`w-1.5 h-1.5 rounded-full ${activeSession ? 'bg-amber-400 animate-pulse' : 'bg-outline-variant'}`} />
            <span>
              {activeSession
                ? t('qris.waitingBadge', 'MENUNGGU KONFIRMASI')
                : t('qris.standbyBadge', 'SIAGA GERBANG KELUAR')}
            </span>
          </span>
        </div>
      </div>

      {/* Pesan umpan balik pasca aksi petugas */}
      {feedback && (
        <div className={`mt-3.5 px-3.5 py-2.5 rounded-lg border text-xs flex items-center gap-2.5 ${
          feedback.type === 'success'
            ? 'bg-emerald-500/10 border-emerald-500/30 spct-tone-emerald'
            : feedback.type === 'error'
              ? 'bg-rose-500/10 border-rose-500/30 spct-tone-rose'
              : 'bg-sky-500/10 border-sky-500/30 text-on-surface'
        }`}>
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" strokeWidth={2} aria-hidden="true" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" strokeWidth={2} aria-hidden="true" />
          )}
          <div className="min-w-0">
            <p className="font-medium">{feedback.text}</p>
            {feedback.type === 'success' && (
              <p className="text-[11px] opacity-85 mt-0.5">
                {t('qris.autoRevertHint', 'Palang terbuka — OLED otomatis kembali ke tampilan awal saat palang tertutup.')}
              </p>
            )}
          </div>
        </div>
      )}

      {/* Konten Utama: Tampilan Aktif Menunggu Konfirmasi Petugas vs Tampilan Siaga */}
      {activeSession ? (
        <div className="mt-4 grid grid-cols-1 md:grid-cols-[190px_1fr] gap-5 items-center">
          {/* Kolom Kiri: Pratinjau QR Code QRIS identik dengan tampilan OLED SSD1306 */}
          <div className="flex flex-col items-center justify-center bg-surface-container rounded-xl border border-outline-variant/50 p-3">
            <div className="bg-white p-2 rounded-lg shadow-sm border border-slate-200">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt={`QRIS ${activeSession.platNomor}`}
                  className="w-36 h-36 object-contain block"
                />
              ) : (
                <div className="w-36 h-36 flex items-center justify-center text-slate-400">
                  <Loader2 className="w-6 h-6 animate-spin" />
                </div>
              )}
            </div>
            <span className="mt-2 font-mono text-[10px] text-text-muted uppercase tracking-wider">
              OLED {activeSession.qrSize || 29}×{activeSession.qrSize || 29} · QRIS
            </span>
          </div>

          {/* Kolom Kanan: Rincian Kendaraan Keluar, Nominal Tagihan, & Tombol Konfirmasi Petugas */}
          <div className="flex flex-col gap-3.5 min-w-0">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
              <div className="bg-surface-container rounded-lg border border-outline-variant/50 px-3 py-2">
                <p className="text-[10px] font-mono uppercase tracking-wider text-text-muted">
                  {t('qris.plateLabel', 'Plat Nomor')}
                </p>
                <p className="font-mono text-base font-bold text-on-surface mt-0.5 truncate">
                  {activeSession.platNomor || '-'}
                </p>
              </div>
              <div className="bg-surface-container rounded-lg border border-outline-variant/50 px-3 py-2">
                <p className="text-[10px] font-mono uppercase tracking-wider text-text-muted">
                  {t('qris.gateLabel', 'Gerbang Keluar')}
                </p>
                <p className="text-xs font-semibold text-on-surface mt-1 inline-flex items-center gap-1.5">
                  <VehicleIcon className="w-3.5 h-3.5 text-emerald-500 shrink-0" strokeWidth={2} aria-hidden="true" />
                  <span className="truncate">{gateText}</span>
                </p>
              </div>
              <div className="bg-surface-container rounded-lg border border-outline-variant/50 px-3 py-2">
                <p className="text-[10px] font-mono uppercase tracking-wider text-text-muted">
                  {t('qris.slotLabel', 'Slot Parkir')}
                </p>
                <p className="font-mono text-sm font-semibold text-on-surface mt-0.5">
                  {activeSession.idSlot || '-'}
                </p>
              </div>
              <div className="bg-surface-container rounded-lg border border-outline-variant/50 px-3 py-2">
                <p className="text-[10px] font-mono uppercase tracking-wider text-text-muted">
                  {t('qris.durationLabel', 'Durasi Parkir')}
                </p>
                <p className="font-mono text-sm font-semibold text-on-surface mt-0.5 inline-flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5 text-text-muted shrink-0" strokeWidth={2} aria-hidden="true" />
                  <span>{formatDurasi(activeSession.durasiMenit, lang)}</span>
                </p>
              </div>
            </div>

            {/* Baris Nominal Tagihan QRIS & Nomor Invoice */}
            <div className="flex flex-wrap items-center justify-between gap-3 bg-emerald-500/10 border border-emerald-500/25 rounded-xl px-4 py-3">
              <div>
                <p className="text-[10px] font-mono uppercase tracking-wider text-text-muted">
                  {t('qris.totalLabel', 'Total Tagihan QRIS')}
                </p>
                <p className="font-mono text-2xl font-bold spct-tone-emerald tabular-nums">
                  {formatRupiah(activeSession.nominalTagihan)}
                </p>
              </div>
              <div className="text-right">
                <p className="text-[10px] font-mono uppercase tracking-wider text-text-muted">
                  {t('qris.invoiceLabel', 'ID Invoice')}
                </p>
                <p className="font-mono text-xs text-on-surface-variant mt-0.5">
                  {activeSession.qrisInvoiceId || '-'}
                </p>
              </div>
            </div>

            <p className="text-xs text-on-surface-variant leading-relaxed">
              {t('qris.oledHint', 'QR Code identik sedang ditampilkan pada layar OLED fisik gerbang keluar. Konfirmasi setelah pembayaran pengendara terverifikasi untuk membuka palang.')}
            </p>

            {/* Baris Tombol Aksi Petugas */}
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleConfirmPayment}
                disabled={isConfirming}
                className="spct-btn-primary h-10 px-4 rounded-lg text-xs font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {isConfirming ? (
                  <Loader2 className="w-4 h-4 animate-spin" strokeWidth={2} aria-hidden="true" />
                ) : (
                  <ShieldCheck className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
                )}
                <span>
                  {isConfirming
                    ? t('qris.btnConfirming', 'Membuka Palang...')
                    : t('qris.btnConfirm', 'Konfirmasi Pembayaran & Buka Palang')}
                </span>
              </button>

              <button
                type="button"
                onClick={handleResendOled}
                disabled={isResending || isConfirming}
                className="spct-btn-secondary h-10 px-3.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isResending ? 'animate-spin' : ''}`} strokeWidth={2} aria-hidden="true" />
                <span>{t('qris.btnResendOled', 'Kirim Ulang ke OLED')}</span>
              </button>

              <button
                type="button"
                onClick={handleCancelSession}
                disabled={isCancelling || isConfirming}
                className="h-10 px-3.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 border border-rose-500/30 bg-rose-500/10 spct-tone-rose hover:bg-rose-500/20 transition-colors cursor-pointer disabled:opacity-50"
              >
                <XCircle className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
                <span>{t('qris.btnCancel', 'Batalkan Sesi')}</span>
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="mt-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-xs text-text-muted leading-relaxed">
            {t('qris.standbyDesc', 'Belum ada kendaraan keluar yang menunggu konfirmasi QRIS. Setelah kamera ANPR gerbang keluar berhasil memindai plat, QR Code QRIS otomatis dikirim ke layar OLED dan muncul di sini untuk Anda konfirmasi.')}
          </p>
          {lastConfirmed && (
            <div className="shrink-0 px-3 py-2 rounded-lg bg-surface-container border border-outline-variant/50 text-xs">
              <span className="text-[10px] font-mono uppercase tracking-wider text-text-muted block">
                {t('qris.lastConfirmed', 'Konfirmasi Terakhir')}
              </span>
              <span className="font-mono font-semibold text-on-surface">
                {lastConfirmed.platNomor} · {formatRupiah(lastConfirmed.totalBiaya)}
              </span>
              <span className="text-[11px] text-text-muted ml-2">
                ({lastConfirmed.confirmedBy || 'Petugas'})
              </span>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
