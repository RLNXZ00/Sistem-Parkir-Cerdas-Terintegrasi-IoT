// Import hook useEffect, lazy, dan Suspense dari react untuk sinkronisasi preferensi & code-splitting rute
import { useEffect, lazy, Suspense } from 'react';
// Import komponen BrowserRouter, Routes, Route, Navigate, dan hook useLocation dari react-router-dom
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
// Import LanguageProvider dari context/LanguageContext untuk menyediakan state internasionalisasi bahasa
import { LanguageProvider } from './context/LanguageContext';
// Import NotificationProvider dari context/NotificationContext untuk menyediakan state notifikasi sistem
import { NotificationProvider } from './context/NotificationContext';
// Import utilitas sinkronisasi tema & bahasa per akun/rute agar preferensi Manajer dan Petugas selalu terpisah
import { EVENT_THEME_CHANGE, EVENT_USER_CHANGE, syncCurrentUserTheme } from './utils/userPreferences';

// Import langsung LoginPage sebagai pintu masuk utama agar render awal instan tanpa jeda
import LoginPage from './pages/LoginPage';

// Lazy-load seluruh halaman sekunder dan modul analitik berat (Chart.js, PDF/Excel) demi performa optimal
const RegistrasiPage = lazy(() => import('./pages/RegistrasiPage'));
const ResetPasswordPage = lazy(() => import('./pages/ResetPasswordPage'));
const DashboardPage = lazy(() => import('./pages/DashboardPage'));
const DashboardManagementPage = lazy(() => import('./pages/DashboardManagementPage'));
const GateLivePage = lazy(() => import('./pages/GateLivePage'));
const AnomalyLogsPage = lazy(() => import('./pages/AnomalyLogsPage'));
const ReportsPage = lazy(() => import('./pages/ReportsPage'));
const SettingsPage = lazy(() => import('./pages/SettingsPage'));
const PanduanPage = lazy(() => import('./pages/PanduanPage'));
const PhoneCameraPage = lazy(() => import('./pages/PhoneCameraPage'));

// Komponen fallback pemuatan rute yang minimalis dan selaras dengan tema aktif
function RouteLoadingFallback() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="min-h-screen w-full flex items-center justify-center bg-[var(--spct-canvas)] text-slate-400 text-xs font-mono tracking-wider"
    >
      Memuat antarmuka SPCT AIoT...
    </div>
  );
}

// Komponen pembantu internal untuk menyinkronkan tema dan bahasa sesuai akun/peran setiap kali rute berpindah
function RoutePreferencesSync() {
  const location = useLocation();

  useEffect(() => {
    syncCurrentUserTheme(null, location.pathname);
    window.dispatchEvent(new Event(EVENT_THEME_CHANGE));
    window.dispatchEvent(new Event(EVENT_USER_CHANGE));
  }, [location.pathname]);

  return null;
}

// Deklarasi fungsi komponen utama publik App sebagai pusat konfigurasi rute aplikasi web SPCT
export default function App() {
  // Mengembalikan hierarki penyedia context dan routing React Router
  return (
    // Penyedia context bahasa (LanguageProvider) untuk mendukung dwibahasa (ID dan EN)
    <LanguageProvider>
      {/* Penyedia context notifikasi (NotificationProvider) untuk lonceng peringatan */}
      <NotificationProvider>
        {/* Router berbasis peramban (BrowserRouter) untuk sinkronisasi URL dengan UI */}
        <BrowserRouter>
          {/* Sinkronisasi otomatis tema & bahasa milik akun/peran saat berpindah halaman */}
          <RoutePreferencesSync />
          {/* Wadah deklarasi kumpulan rute dengan lazy-loading Suspense */}
          <Suspense fallback={<RouteLoadingFallback />}>
            <Routes>
              {/* Rute autentikasi: Halaman masuk login default */}
              <Route path="/" element={<LoginPage />} />
              {/* Rute autentikasi: Halaman registrasi akun baru */}
              <Route path="/registrasi" element={<RegistrasiPage />} />
              {/* Rute autentikasi: Halaman reset password akun */}
              <Route path="/reset-password" element={<ResetPasswordPage />} />

              {/* Rute dashboard operasional untuk petugas lapangan */}
              <Route path="/dashboard" element={<DashboardPage />} />

              {/* Rute dashboard manajerial analitik untuk supervisor dan eksekutif */}
              <Route path="/dashboard-management" element={<DashboardManagementPage />} />

              {/* Rute pemantauan siaran langsung feed kamera gerbang OCR */}
              <Route path="/gate-live" element={<GateLivePage />} />

              {/* Rute audit log dan pencatatan anomali operasional */}
              <Route path="/anomaly-logs" element={<AnomalyLogsPage />} />

              {/* Rute pembuatan dan peninjauan laporan operasional */}
              <Route path="/reports" element={<ReportsPage />} />

              {/* Rute halaman panduan pengguna dan SOP parkir cerdas */}
              <Route path="/panduan" element={<PanduanPage />} />

              {/* Rute halaman pengaturan konfigurasi sistem dan akun */}
              <Route path="/settings" element={<SettingsPage />} />

              {/* Rute khusus kamera browser HP untuk pemantauan slot real-time tanpa aplikasi tambahan */}
              <Route path="/cam-hp" element={<PhoneCameraPage />} />

              {/* Rute fallback untuk mengarahkan rute yang tidak dikenal kembali ke halaman login */}
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </BrowserRouter>
      </NotificationProvider>
    </LanguageProvider>
  );
}
