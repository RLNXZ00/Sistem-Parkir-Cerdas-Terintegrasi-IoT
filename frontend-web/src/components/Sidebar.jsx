// =================================================================================================
// [KOMPONEN BERSAMA: PETUGAS & MANAJER] — Bilah Navigasi Samping (Sidebar)
// Catatan: Daftar menu otomatis bercabang antara blok [DASHBOARD MANAJER] dan [DASHBOARD PETUGAS]
//   berdasarkan variabel `isManager`. Teks label menu utama berada di `src/i18n/translations.js` ('nav.*').
// =================================================================================================
// Import komponen NavLink, useNavigate, dan useLocation dari react-router-dom untuk tautan menu dan deteksi rute aktif
import { NavLink, useNavigate, useLocation } from 'react-router-dom';
// Import ikon Lucide profesional untuk bilah navigasi
import {
  AlertTriangle,
  BarChart3,
  LayoutDashboard,
  LogOut,
  Settings,
  Video,
} from 'lucide-react';
// Import hook useLanguage dari konteks bahasa untuk internasionalisasi label navigasi
import { useLanguage } from '../context/LanguageContext';
// Import gambar logo resmi Smart Parking dari direktori aset lokal
import logoSmartParking from '../assets/Logo.png';
// Import utilitas sesi & peran agar logout mereset tema/bahasa dan navigasi tetap konsisten per peran
import { clearSessionRoleScope, getActiveRoleScope, notifyUserSessionChanged } from '../utils/userPreferences';

// Deklarasi fungsi komponen publik Sidebar untuk panel bilah samping navigasi utama aplikasi
export default function Sidebar() {
  // Inisialisasi fungsi navigate untuk berpindah rute halaman secara terprogram
  const navigate = useNavigate();
  // Inisialisasi objek location untuk memperoleh path URL yang sedang dibuka pengguna
  const location = useLocation();
  // Mengambil fungsi translasi t dari context LanguageContext
  const { t } = useLanguage();

  // Membaca data pengguna yang tersimpan di sessionStorage atau fallback ke objek kosong
  const userData = JSON.parse(sessionStorage.getItem('spct_user') || '{}');

  // Menentukan apakah rute aktif saat ini berada di bawah cakupan modul manajemen (/dashboard-management atau /reports)
  const isManagementRoute = location.pathname.startsWith('/dashboard-management') || location.pathname.startsWith('/reports');
  // Menentukan apakah pengguna berperan sebagai Manajer (dari role akun login, rute manajemen, atau konteks peran tab)
  const isManager =
    userData.role === 'ADMIN' ||
    userData.role === 'Manajemen RS' ||
    isManagementRoute ||
    (!userData.role && getActiveRoleScope(null, location.pathname) === 'manager');

  // Mendefinisikan daftar item menu navigasi secara dinamis berbasis Role-Based Access Control (RBAC)
  const navItems = isManager
    ? [
      // === [BLOK MENU DASHBOARD MANAJER / ADMIN] ===
      // Menu untuk peran Manajemen RS: Dashboard Manajemen dan Laporan Analitik
      { to: '/dashboard-management', Icon: LayoutDashboard, label: t('nav.managementDashboard', 'Dashboard Manajemen') },
      { to: '/reports', Icon: BarChart3, label: t('nav.reports', 'Laporan Analitik') },
    ]
    : [
      // === [BLOK MENU DASHBOARD PETUGAS LAPANGAN] ===
      // Menu untuk peran Petugas Lapangan: Live Dashboard Operasional, Gate OCR Feed, dan Log Anomali
      { to: '/dashboard', Icon: LayoutDashboard, label: t('nav.fieldDashboard', 'Live Dashboard') },
      { to: '/gate-live', Icon: Video, label: t('nav.gateLive', 'Gate OCR Feed') },
      { to: '/anomaly-logs', Icon: AlertTriangle, label: t('nav.anomalyLogs', 'Anomaly Logs') },
    ];

  // Mengembalikan elemen JSX bilah samping navigasi berbatas hairline 1px bersih
  return (
    // Wadah navigasi tetap (fixed) di sisi kiri layar dengan garis pemisah presisi
    <nav
      aria-label="Navigasi Utama"
      className="spct-sidebar-elevated w-20 lg:w-64 h-screen fixed left-0 top-0 flex flex-col z-40 transition-colors duration-200"
    >
      {/* Bagian identitas brand dan logo resmi Smart Parking di bagian atas sidebar */}
      <div className="spct-brand-bar relative z-10 h-16 px-4 lg:px-5 flex items-center justify-center lg:justify-start gap-3 shrink-0">
        {/* Gambar logo resmi Smart Parking */}
        <img
          src={logoSmartParking}
          alt="Logo Smart Parking"
          className="w-8 h-8 object-contain shrink-0"
        />
        {/* Teks nama aplikasi adaptif mode terang dan gelap */}
        <div className="hidden lg:block min-w-0">
          <p className="font-semibold text-sm leading-tight text-on-surface truncate tracking-tight">SPCT IoT</p>
          <p className="font-mono text-[11px] text-text-muted truncate">{t('nav.systemSubtitle', 'Sistem Monitoring Parkir Terpadu')}</p>
        </div>
      </div>

      {/* Badan sidebar dengan pengelompokan navigasi rapi */}
      <div className="flex-1 flex flex-col py-5 overflow-y-auto">
        <p className="hidden lg:block px-5 mb-2 text-[11px] font-mono uppercase tracking-wider text-text-muted">
          Menu Utama
        </p>

        {/* Daftar tautan navigasi utama inset */}
        <ul className="flex flex-col gap-1 px-2.5 lg:px-3">
          {/* Looping untuk merender setiap item menu sesuai hak akses peran pengguna */}
          {navItems.map(({ to, Icon, label }) => (
            <li key={to}>
              <NavLink
                to={to}
                title={label}
                aria-label={label}
                className={({ isActive }) =>
                  `flex items-center justify-center lg:justify-start gap-3 px-3 py-2.5 rounded-lg transition-colors duration-150 text-[13px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 ${
                    isActive
                      ? 'spct-nav-pill-active font-semibold'
                      : 'spct-nav-pill-idle font-medium text-on-surface-variant'
                  }`
                }
              >
                <Icon className="w-[18px] h-[18px] shrink-0" strokeWidth={1.85} aria-hidden="true" />
                <span className="hidden lg:block truncate">{label}</span>
              </NavLink>
            </li>
          ))}
        </ul>

        {/* === [BLOK MENU BERSAMA: PETUGAS & MANAJER] — Pengaturan Sistem & Keluar Akun === */}
        {/* Daftar tautan di bagian bawah sidebar untuk pengaturan dan tombol keluar */}
        <div className="mt-auto pt-4 border-t border-outline-variant/60">
          <p className="hidden lg:block px-5 mb-2 text-[11px] font-mono uppercase tracking-wider text-text-muted">
            Sistem
          </p>
          <ul className="flex flex-col gap-1 px-2.5 lg:px-3">
            {/* Item menu Pengaturan Sistem */}
            <li>
              <NavLink
                to="/settings"
                title={t('nav.settings', 'Settings')}
                aria-label={t('nav.settings', 'Settings')}
                className={({ isActive }) =>
                  `w-full flex items-center justify-center lg:justify-start gap-3 px-3 py-2.5 rounded-lg transition-colors duration-150 text-[13px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 ${
                    isActive
                      ? 'spct-nav-pill-active font-semibold'
                      : 'spct-nav-pill-idle font-medium text-on-surface-variant'
                  }`
                }
              >
                <Settings className="w-[18px] h-[18px] shrink-0" strokeWidth={1.85} aria-hidden="true" />
                <span className="hidden lg:block truncate">{t('nav.settings', 'Settings')}</span>
              </NavLink>
            </li>
            {/* Tombol keluar (Logout) akun dari sistem */}
            <li>
              <button
                type="button"
                title={t('nav.logout', 'Logout')}
                aria-label={t('nav.logout', 'Logout')}
                onClick={() => {
                  // Menghapus sesi akun dan konteks peran tab agar tema serta bahasa tidak terbawa ke akun berikutnya
                  sessionStorage.removeItem('spct_user');
                  clearSessionRoleScope();
                  notifyUserSessionChanged();
                  navigate('/');
                }}
                className="w-full flex items-center justify-center lg:justify-start gap-3 px-3 py-2.5 rounded-lg text-[13px] font-medium text-on-surface-variant hover:bg-rose-500/10 hover:text-rose-500 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/60 cursor-pointer"
              >
                <LogOut className="w-[18px] h-[18px] shrink-0" strokeWidth={1.85} aria-hidden="true" />
                <span className="hidden lg:block truncate">{t('nav.logout', 'Logout')}</span>
              </button>
            </li>
          </ul>
        </div>
      </div>
    </nav>
  );
}
