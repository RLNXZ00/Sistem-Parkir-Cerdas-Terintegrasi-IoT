// Import hook useState, useEffect, useRef, dan useCallback dari react untuk state, polling, dan referensi DOM elemen popover
import { useState, useEffect, useRef, useCallback } from 'react';
// Import hook useLocation dari react-router-dom untuk mendeteksi rute halaman aktif
import { useLocation } from 'react-router-dom';
// Import hook useLanguage dari konteks bahasa untuk alih bahasa antarmuka
import { useLanguage } from '../context/LanguageContext';
// Import hook useNotification dari konteks notifikasi untuk mengelola badge lonceng dan daftar peringatan
import { useNotification } from '../context/NotificationContext';
// Import komponen NotificationPopover untuk menampilkan daftar notifikasi melayang
import NotificationPopover from './NotificationPopover';
// Import utilitas preferensi tema per akun agar perubahan tema akun lain tidak memengaruhi akun ini
import {
  EVENT_THEME_CHANGE,
  EVENT_USER_CHANGE,
  getActiveRoleScope,
  getThemeStorageKey,
  syncCurrentUserTheme,
} from '../utils/userPreferences';

// Deklarasi fungsi komponen publik TopBar untuk bilah navigasi bagian atas halaman aplikasi web
export default function TopBar({ breadcrumb }) {
  // Mengambil instance lokasi rute URL yang sedang aktif
  const location = useLocation();
  // Destrukturisasi bahasa aktif dan helper terjemahan t dari LanguageContext
  const { lang, t } = useLanguage();
  // Destrukturisasi state notifikasi petugas, manajer, jumlah belum dibaca, dan aksi baca dari NotificationContext
  const {
    notifications,
    unreadCount,
    managerNotifications,
    managerUnreadCount,
    markAllRead,
    markAsRead,
  } = useNotification();
  // Inisialisasi state isNotificationOpen bertipe boolean dengan nilai awal false untuk status buka/tutup popover
  const [isNotificationOpen, setIsNotificationOpen] = useState(false);
  // Inisialisasi state isWifiOpen bertipe boolean untuk status buka/tutup popover info jaringan Wi-Fi
  const [isWifiOpen, setIsWifiOpen] = useState(false);
  // Inisialisasi state wifiInfo untuk menyimpan nama jaringan (SSID), sinyal, band, dan latensi koneksi
  const [wifiInfo, setWifiInfo] = useState({
    loading: false,
    connected: typeof navigator !== 'undefined' ? navigator.onLine : true,
    ssid: '',
    signal: '-',
    band: '-',
    type: 'Wi-Fi',
    pingMs: null,
  });
  // Inisialisasi referensi notificationRef untuk mendeteksi klik di luar wadah popover
  const notificationRef = useRef(null);
  // Inisialisasi referensi wifiRef untuk mendeteksi klik di luar wadah popover Wi-Fi
  const wifiRef = useRef(null);

  // Membaca profil pengguna yang sedang masuk dari sessionStorage atau fallback ke objek kosong
  const userData = JSON.parse(sessionStorage.getItem('spct_user') || '{}');
  // Menentukan apakah pengguna sedang membuka rute modul manajerial (/dashboard-management atau /reports)
  const isManagementRoute = location.pathname.startsWith('/dashboard-management') || location.pathname.startsWith('/reports');
  // Menentukan apakah pengguna berperan sebagai Manajer (ADMIN / Manajemen RS, rute manajemen, atau konteks peran tab)
  const isManager =
    userData.role === 'ADMIN' ||
    userData.role === 'Manajemen RS' ||
    isManagementRoute ||
    (!userData.role && getActiveRoleScope(null, location.pathname) === 'manager');

  // Memilih daftar notifikasi dan penghitung badge sesuai peran aktif (Manajer vs Petugas Lapangan)
  const activeNotifications = isManager ? managerNotifications : notifications;
  const activeUnreadCount = isManager ? managerUnreadCount : unreadCount;

  // Hook useEffect untuk menyelaraskan kelas root HTML dengan preferensi tema milik akun/peran yang sedang aktif saja
  useEffect(() => {
    // Fungsi pembantu agar objek Event dari listener tidak diteruskan sebagai argumen ke syncCurrentUserTheme
    const handleThemeChange = () => {
      syncCurrentUserTheme(null, location.pathname);
    };
    // Menerapkan preferensi tema khusus akun aktif saat TopBar dimuat atau rute berubah
    handleThemeChange();
    // Fungsi listener untuk event storage lintas tab hanya jika kunci tema milik akun & peran yang sama persis berubah
    const handleStorage = (event) => {
      if (event.key === getThemeStorageKey(null, location.pathname)) {
        handleThemeChange();
      }
    };
    // Mendaftarkan listener perubahan tema lintas tab dan lintas komponen
    window.addEventListener('storage', handleStorage);
    window.addEventListener(EVENT_THEME_CHANGE, handleThemeChange);
    window.addEventListener(EVENT_USER_CHANGE, handleThemeChange);
    // Membersihkan event listener saat komponen TopBar dilepas (unmount)
    return () => {
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener(EVENT_THEME_CHANGE, handleThemeChange);
      window.removeEventListener(EVENT_USER_CHANGE, handleThemeChange);
    };
  }, [location.pathname]);

  // Deklarasi fungsi fetchWifiInfo untuk membaca nama jaringan (SSID) aktif dari backend server
  const fetchWifiInfo = useCallback(async (silent = false) => {
    if (!silent) {
      setWifiInfo((prev) => ({ ...prev, loading: true }));
    }
    const startedAt = performance.now();
    try {
      const res = await fetch('http://localhost:8081/api/hardware/network-info', { cache: 'no-store' });
      const elapsedMs = Math.max(1, Math.round(performance.now() - startedAt));
      if (res.ok) {
        const data = await res.json();
        setWifiInfo({
          loading: false,
          connected: Boolean(data.connected),
          ssid: data.ssid || (lang === 'en' ? 'Unknown Network' : 'Jaringan Tidak Diketahui'),
          signal: data.signal || '-',
          band: data.band || '-',
          type: data.type || 'Wi-Fi',
          pingMs: elapsedMs,
        });
        return;
      }
    } catch {
      // Fallback jika backend belum dimuat ulang atau tidak dapat dijangkau
    }
    const online = typeof navigator !== 'undefined' ? navigator.onLine : false;
    const connType = typeof navigator !== 'undefined' && navigator.connection?.effectiveType
      ? navigator.connection.effectiveType.toUpperCase()
      : 'Wi-Fi / LAN';
    setWifiInfo({
      loading: false,
      connected: online,
      ssid: online
        ? (lang === 'en' ? 'Local Network (Restart backend to read SSID)' : 'Jaringan Lokal (Restart backend untuk baca SSID)')
        : (lang === 'en' ? 'Disconnected' : 'Tidak Terhubung'),
      signal: '-',
      band: '-',
      type: connType,
      pingMs: null,
    });
  }, [lang]);

  // Hook useEffect untuk melakukan polling pembaruan informasi jaringan Wi-Fi otomatis (2 detik saat popover terbuka, 5 detik saat tertutup)
  useEffect(() => {
    fetchWifiInfo(true);
    const interval = setInterval(() => {
      fetchWifiInfo(true);
    }, isWifiOpen ? 2000 : 5000);
    return () => clearInterval(interval);
  }, [isWifiOpen, fetchWifiInfo]);

  // Deklarasi fungsi handleToggleWifi untuk membuka/menutup popover info jaringan Wi-Fi
  const handleToggleWifi = () => {
    setIsNotificationOpen(false);
    setIsWifiOpen((prev) => {
      const next = !prev;
      if (next) fetchWifiInfo(!wifiInfo.ssid ? false : true);
      return next;
    });
  };

  // Hook useEffect untuk menutup popover notifikasi dan Wi-Fi secara otomatis saat pengguna mengklik di luar area
  useEffect(() => {
    // Fungsi event listener klik di luar
    const handleClickOutside = (event) => {
      // Jika ref terpasang dan target klik berada di luar elemen ref, tutup popover notifikasi
      if (notificationRef.current && !notificationRef.current.contains(event.target)) {
        setIsNotificationOpen(false);
      }
      // Jika ref terpasang dan target klik berada di luar elemen ref Wi-Fi, tutup popover Wi-Fi
      if (wifiRef.current && !wifiRef.current.contains(event.target)) {
        setIsWifiOpen(false);
      }
    };

    // Jika salah satu popover sedang terbuka, pasang event listener mousedown pada dokumen
    if (isNotificationOpen || isWifiOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    // Hapus event listener saat popover tertutup atau komponen dilepas
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isNotificationOpen, isWifiOpen]);

  // Deklarasi fungsi handleMarkAllRead untuk menandai seluruh notifikasi sesuai scope peran saat ini telah dibaca
  const handleMarkAllRead = () => {
    markAllRead(isManager ? 'manager' : 'operator');
  };

  // Deklarasi fungsi handleNotificationClick untuk menandai satu item notifikasi spesifik telah dibaca
  const handleNotificationClick = (item) => {
    markAsRead(item.id);
  };

  // Mengembalikan elemen JSX bilah atas (TopBar) bernuansa hijau eco membentang penuh di belakang lengkungan sudut sidebar
  return (
    // Wadah header tetap (fixed) penuh dari kiri ke kanan (z-30 di bawah sidebar z-40) agar sudut melengkung sidebar menyatu mulus
    <header className="spct-topbar-green flex justify-between items-center h-16 pl-[104px] lg:pl-[280px] pr-6 fixed top-0 left-0 right-0 z-30">
      {/* Bagian jejak navigasi (Breadcrumb) halaman */}
      <nav className="flex font-mono text-sm items-center gap-1">
        <span className="text-emerald-100/90 hover:text-white transition-colors cursor-pointer">SPCT IoT</span>
        <span className="mx-1 text-emerald-200/60">/</span>
        <span className="text-white font-semibold">{breadcrumb}</span>
      </nav>

      {/* Bagian kontrol aksi di sisi kanan bilah atas */}
      <div className="flex items-center gap-4 md:gap-6">
        {/* Kelompok tombol ikon interaktif */}
        <div className="flex items-center gap-2">
          {/* Wadah pembungkus tombol lonceng dan popover notifikasi */}
          <div className="relative z-50" ref={notificationRef}>
            {/* Tombol ikon lonceng notifikasi bergaya lingkaran transparan putih */}
            <button
              id="btn-topbar-notification"
              onClick={() => {
                setIsWifiOpen(false);
                setIsNotificationOpen((prev) => !prev);
              }}
              title={t('topbar.notifTooltip', 'Notifikasi Sistem')}
              className={`text-white transition-all duration-200 w-9 h-9 flex items-center justify-center rounded-full cursor-pointer relative ${
                isNotificationOpen ? 'bg-white/30 shadow-sm' : 'bg-white/20 hover:bg-white/30'
              }`}
            >
              <span className="material-symbols-outlined text-[20px]">notifications</span>
              {/* Lencana penanda jumlah notifikasi belum terbaca */}
              {activeUnreadCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#e11d48] text-white text-[10px] font-bold font-mono flex items-center justify-center shadow-md animate-pulse">
                  {activeUnreadCount > 9 ? '9+' : activeUnreadCount}
                </span>
              )}
            </button>

            {/* Komponen popover daftar notifikasi */}
            <NotificationPopover
              isOpen={isNotificationOpen}
              onClose={() => setIsNotificationOpen(false)}
              notifications={activeNotifications}
              onMarkAllRead={handleMarkAllRead}
              onNotificationClick={handleNotificationClick}
            />
          </div>

          {/* Wadah pembungkus tombol ikon Wi-Fi dan popover nama jaringan yang terhubung */}
          <div className="relative z-50" ref={wifiRef}>
            <button
              id="btn-topbar-wifi"
              type="button"
              onClick={handleToggleWifi}
              title={t('topbar.wifiTooltip', 'Status Jaringan IoT')}
              className={`text-white transition-all duration-200 w-9 h-9 flex items-center justify-center rounded-full cursor-pointer ${
                isWifiOpen ? 'bg-white/30 shadow-sm' : 'bg-white/20 hover:bg-white/30'
              }`}
            >
              <span className="material-symbols-outlined text-[20px]">
                {wifiInfo.connected ? 'wifi' : 'wifi_off'}
              </span>
            </button>

            {/* Popover informasi nama jaringan (SSID) yang sedang terhubung */}
            {isWifiOpen && (
              <div className="notification-popover animate-fadeIn absolute right-0 mt-2 w-72 rounded-2xl border border-surface-container-high bg-surface shadow-2xl overflow-hidden z-50">
                {/* Header popover status jaringan */}
                <div className="notification-popover-header px-4 py-3 border-b border-surface-container flex items-center gap-2">
                  <span className={`material-symbols-outlined text-[18px] ${wifiInfo.connected ? 'text-eco-success' : 'text-alert-anomaly'}`}>
                    {wifiInfo.connected ? 'wifi' : 'wifi_off'}
                  </span>
                  <span className="notification-title font-semibold text-sm text-on-surface">
                    {lang === 'en' ? 'Connected Network' : 'Jaringan Terhubung'}
                  </span>
                </div>

                {/* Badan popover menampilkan nama SSID, tipe, sinyal, band, dan latensi */}
                <div className="p-4 flex flex-col gap-3">
                  <div className="rounded-xl bg-surface-container p-3 border border-outline-variant/30">
                    <span className="block text-[10px] font-mono uppercase tracking-wider text-text-muted mb-1">
                      {lang === 'en' ? 'Network Name (SSID)' : 'Nama Jaringan (SSID)'}
                    </span>
                    {wifiInfo.loading ? (
                      <span className="text-xs font-mono text-text-muted animate-pulse">
                        {lang === 'en' ? 'Detecting network...' : 'Mendeteksi jaringan...'}
                      </span>
                    ) : (
                      <span className="font-mono font-bold text-sm text-on-surface break-all">
                        {wifiInfo.ssid || '-'}
                      </span>
                    )}
                  </div>

                  {/* Detail teknis ringkas: Tipe, Sinyal, Band, dan Ping */}
                  <div className="grid grid-cols-2 gap-2 text-[11px] font-mono">
                    <div className="rounded-lg bg-surface-container-lowest px-2.5 py-1.5 border border-outline-variant/20">
                      <span className="text-text-muted block text-[10px]">{lang === 'en' ? 'Type' : 'Tipe'}</span>
                      <span className="text-on-surface font-semibold">{wifiInfo.type}</span>
                    </div>
                    <div className="rounded-lg bg-surface-container-lowest px-2.5 py-1.5 border border-outline-variant/20">
                      <span className="text-text-muted block text-[10px]">{lang === 'en' ? 'Signal' : 'Sinyal'}</span>
                      <span className="text-on-surface font-semibold">{wifiInfo.signal}</span>
                    </div>
                    <div className="rounded-lg bg-surface-container-lowest px-2.5 py-1.5 border border-outline-variant/20">
                      <span className="text-text-muted block text-[10px]">Band</span>
                      <span className="text-on-surface font-semibold">{wifiInfo.band}</span>
                    </div>
                    <div className="rounded-lg bg-surface-container-lowest px-2.5 py-1.5 border border-outline-variant/20">
                      <span className="text-text-muted block text-[10px]">Ping</span>
                      <span className="text-on-surface font-semibold">{wifiInfo.pingMs != null ? `${wifiInfo.pingMs} ms` : '-'}</span>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
