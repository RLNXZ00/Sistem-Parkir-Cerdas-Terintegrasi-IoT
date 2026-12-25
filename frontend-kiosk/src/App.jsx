// Import lazy dan Suspense dari react untuk pemuatan bertahap (code-splitting) rute sekunder
import { lazy, Suspense } from 'react';
// Import komponen routing dari react-router-dom untuk deklarasi navigasi client-side
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';

// Import langsung ScanPage agar layar gerbang masuk utama tampil instan tanpa jeda
import ScanPage from './pages/ScanPage';

// Lazy-load seluruh halaman sekunder Kiosk agar ukuran bundel awal tetap ringan dan responsif
const AllocatingSlotPage = lazy(() => import('./pages/AllocatingSlotPage'));
const NavigationPage = lazy(() => import('./pages/NavigationPage'));
const ExitScanPage = lazy(() => import('./pages/ExitScanPage'));
const ExitPaymentPage = lazy(() => import('./pages/ExitPaymentPage'));
const ExitSuccessPage = lazy(() => import('./pages/ExitSuccessPage'));
const ExitFailedPage = lazy(() => import('./pages/ExitFailedPage'));

// Fallback tampilan singkat saat berpindah ke halaman Kiosk yang dimuat secara dinamis
function KioskLoadingFallback() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="h-screen w-screen flex items-center justify-center bg-[#090d11] text-slate-400 text-xs font-mono tracking-wider"
    >
      Menyiapkan layar terminal SPCT AIoT...
    </div>
  );
}

// Fungsi komponen publik App sebagai deklarasi router utama terminal kios SPCT
export default function App() {
  // Mengembalikan elemen antarmuka JSX dengan pembungkus BrowserRouter dan Suspense
  return (
    <BrowserRouter>
      <Suspense fallback={<KioskLoadingFallback />}>
        <Routes>
          {/* === Alur Gerbang Masuk (Entry Flow) === */}
          <Route path="/" element={<ScanPage key="masuk-mobil" jenis="MOBIL" />} />
          <Route path="/motor" element={<ScanPage key="masuk-motor" jenis="MOTOR" />} />
          <Route path="/allocating" element={<AllocatingSlotPage />} />
          <Route path="/navigation" element={<NavigationPage />} />

          {/* === Alur Gerbang Keluar & Terminal Pembayaran (Exit Flow) === */}
          <Route path="/exit" element={<ExitScanPage key="keluar-mobil" jenis="MOBIL" />} />
          <Route path="/exit/motor" element={<ExitScanPage key="keluar-motor" jenis="MOTOR" />} />
          <Route path="/exit/payment" element={<ExitPaymentPage />} />
          <Route path="/exit/success" element={<ExitSuccessPage />} />
          <Route path="/exit/failed" element={<ExitFailedPage />} />

          {/* Rute fallback untuk mengalihkan URL yang tidak valid kembali ke beranda masuk */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}
