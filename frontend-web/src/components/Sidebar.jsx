// Import komponen NavLink, useNavigate, dan useLocation dari react-router-dom untuk tautan menu dan deteksi rute aktif
import { NavLink, useNavigate, useLocation } from 'react-router-dom';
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
      // Menu untuk peran Manajemen RS: Dashboard Manajemen (2 baris agar tidak melewati batas sidebar) dan Laporan Analitik
      { to: '/dashboard-management', icon: 'dashboard', label: t('nav.managementDashboard', 'Dashboard Manajemen').replace(' ', '\n') },
      { to: '/reports', icon: 'bar_chart', label: t('nav.reports', 'Laporan Analitik') }
    ]
    : [
      // Menu untuk peran Petugas Lapangan: Live Dashboard Operasional, Gate OCR Feed, Diorama IoT, dan Log Anomali
      { to: '/dashboard', icon: 'dashboard', label: t('nav.fieldDashboard', 'Live Dashboard') },
      { to: '/gate-live', icon: 'videocam', label: t('nav.gateLive', 'Gate OCR Feed') },
      { to: '/iot-diorama', icon: 'sensors', label: t('nav.iotDiorama', 'Diorama IoT') },
      { to: '/anomaly-logs', icon: 'report_problem', label: t('nav.anomalyLogs', 'Anomaly Logs') }
    ];

  // Mengembalikan elemen JSX bilah samping navigasi dengan header brand hijau menyatu dengan TopBar
  return (
    // Wadah navigasi tetap (fixed) di sisi kiri layar dengan bayangan samping lembut
    <nav className="spct-sidebar-elevated bg-surface w-20 lg:w-64 h-screen fixed left-0 top-0 flex flex-col z-40">
      {/* Bagian identitas brand dan logo resmi Smart Parking di bilah hijau bagian atas (selaras dengan TopBar) */}
      <div className="spct-brand-bar relative z-10 h-16 px-4 lg:px-5 flex items-center gap-3 shrink-0">
        {/* Gambar logo resmi Smart Parking transparan langsung tanpa kotak background */}
        <img
          src={logoSmartParking}
          alt="Logo Smart Parking"
          className="w-10 h-10 object-contain shrink-0 drop-shadow-[0_2px_4px_rgba(0,0,0,0.22)]"
        />
        {/* Teks nama aplikasi berwarna putih bersih pada layar desktop besar (lg) */}
        <div className="hidden lg:block overflow-hidden">
          <p className="font-bold text-[15px] leading-tight text-white truncate tracking-tight">Smart Parking</p>
          <p className="font-mono text-[11px] text-white/80 truncate">{t('nav.systemSubtitle', 'Sistem Parkir Cerdas')}</p>
        </div>
      </div>

      {/* Badan sidebar di bawah bilah hijau dengan ruang napas dan daftar menu rapi */}
      <div className="flex-1 flex flex-col py-6 overflow-y-auto">
        {/* Daftar tautan navigasi utama menempel sisi kiri dengan ujung kanan melengkung */}
        <ul className="flex flex-col gap-1.5 pr-3 lg:pr-4">
          {/* Looping untuk merender setiap item menu sesuai hak akses peran pengguna */}
          {navItems.map(({ to, icon, label }) => (
            <li key={to}>
              {/* Tautan navigasi NavLink bergaya tab aktif hijau penuh menempel kiri dan melengkung kanan */}
              <NavLink
                to={to}
                className={({ isActive }) =>
                  `flex items-center justify-center lg:justify-start gap-3.5 pl-4 lg:pl-6 pr-4 py-3 rounded-r-xl rounded-l-none transition-all duration-200 ease-in-out text-sm font-medium
                  ${isActive
                    ? 'spct-nav-pill-active font-bold'
                    : 'spct-nav-pill-idle text-on-surface-variant'
                  }`
                }
              >
                {/* Ikon menu Material Symbols */}
                <span className="material-symbols-outlined text-[20px] shrink-0 transition-colors duration-200">{icon}</span>
                {/* Label nama menu navigasi dengan dukungan multi-baris agar tidak melewati batas bar */}
                <span className="hidden lg:block whitespace-pre-line leading-snug">{label}</span>
              </NavLink>
            </li>
          ))}
        </ul>

        {/* Daftar tautan di bagian bawah sidebar untuk pengaturan dan tombol keluar */}
        <div className="mt-auto pt-4">
          <ul className="flex flex-col gap-1.5 pr-3 lg:pr-4">
            {/* Item menu Pengaturan Sistem */}
            <li>
              <NavLink
                to="/settings"
                className={({ isActive }) =>
                  `w-full flex items-center justify-center lg:justify-start gap-3.5 pl-4 lg:pl-6 pr-4 py-3 rounded-r-xl rounded-l-none transition-all duration-200 ease-in-out text-sm font-medium
                  ${isActive
                    ? 'spct-nav-pill-active font-bold'
                    : 'spct-nav-pill-idle text-on-surface-variant'
                  }`
                }
              >
                <span className="material-symbols-outlined text-[20px] transition-colors duration-200">settings</span>
                <span className="hidden lg:block whitespace-nowrap">{t('nav.settings', 'Settings')}</span>
              </NavLink>
            </li>
            {/* Tombol keluar (Logout) akun dari sistem */}
            <li>
              <button
                onClick={() => {
                  // Menghapus sesi akun dan konteks peran tab agar tema serta bahasa tidak terbawa ke akun berikutnya
                  sessionStorage.removeItem('spct_user');
                  clearSessionRoleScope();
                  notifyUserSessionChanged();
                  navigate('/');
                }}
                className="w-full flex items-center justify-center lg:justify-start gap-3.5 pl-4 lg:pl-6 pr-4 py-3 rounded-r-xl rounded-l-none text-sm text-on-surface-variant hover:bg-rose-500/10 hover:text-rose-500 transition-all duration-200 ease-in-out font-medium cursor-pointer"
              >
                <span className="material-symbols-outlined text-[20px] transition-colors duration-200">logout</span>
                <span className="hidden lg:block whitespace-nowrap">{t('nav.logout', 'Logout')}</span>
              </button>
            </li>
          </ul>
        </div>
      </div>
    </nav>
  );
}
