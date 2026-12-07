// Import hook useState, useEffect, dan useRef dari react untuk state dan referensi DOM elemen popover
import { useState, useEffect, useRef } from 'react';
// Import hook useLocation dari react-router-dom untuk mendeteksi rute halaman aktif
import { useLocation } from 'react-router-dom';
// Import hook useLanguage dari konteks bahasa untuk alih bahasa antarmuka
import { useLanguage } from '../context/LanguageContext';
// Import hook useNotification dari konteks notifikasi untuk mengelola badge lonceng dan daftar peringatan
import { useNotification } from '../context/NotificationContext';
// Import komponen NotificationPopover untuk menampilkan daftar notifikasi melayang
import NotificationPopover from './NotificationPopover';

// Deklarasi fungsi komponen publik TopBar untuk bilah navigasi bagian atas halaman aplikasi web
export default function TopBar({ breadcrumb, status }) {
  // Mengambil instance lokasi rute URL yang sedang aktif
  const location = useLocation();
  // Destrukturisasi bahasa aktif, fungsi alih bahasa, dan helper terjemahan t dari LanguageContext
  const { lang, setLanguage, t } = useLanguage();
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
  // Inisialisasi state theme dari preferensi localStorage 'spct_theme' atau kelas CSS root HTML (default 'dark')
  const [theme, setTheme] = useState(() => {
    // Membaca preferensi tema tersimpan pada penyimpanan lokal peramban
    const saved = localStorage.getItem('spct_theme');
    // Jika nilai tersimpan valid ('light' atau 'dark'), gunakan nilai tersebut
    if (saved === 'light' || saved === 'dark') return saved;
    // Fallback berdasarkan keberadaan kelas 'light-theme' pada elemen root HTML
    return document.documentElement.classList.contains('light-theme') ? 'light' : 'dark';
  });
  // Inisialisasi referensi notificationRef untuk mendeteksi klik di luar wadah popover
  const notificationRef = useRef(null);
  // Inisialisasi referensi wifiRef untuk mendeteksi klik di luar wadah popover Wi-Fi
  const wifiRef = useRef(null);

  // Membaca profil pengguna yang sedang masuk dari sessionStorage atau fallback ke objek kosong
  const userData = JSON.parse(sessionStorage.getItem('spct_user') || '{}');
  // Menentukan apakah pengguna sedang membuka rute modul manajerial (/dashboard-management atau /reports)
  const isManagementRoute = location.pathname.startsWith('/dashboard-management') || location.pathname.startsWith('/reports');
  // Menentukan apakah pengguna berperan sebagai Manajer (ADMIN / Manajemen RS) atau berada pada rute manajemen
  const isManager = userData.role === 'ADMIN' || userData.role === 'Manajemen RS' || isManagementRoute;

  // Memilih daftar notifikasi dan penghitung badge sesuai peran aktif (Manajer vs Petugas Lapangan)
  const activeNotifications = isManager ? managerNotifications : notifications;
  const activeUnreadCount = isManager ? managerUnreadCount : unreadCount;

  // Deklarasi fungsi toggleLanguage untuk beralih antara Bahasa Indonesia dan Bahasa Inggris
  const toggleLanguage = () => {
    setLanguage(lang === 'id' ? 'en' : 'id');
  };

  // Deklarasi fungsi toggleTheme untuk beralih cepat antara mode gelap dan terang bagi seluruh peran pengguna
  const toggleTheme = () => {
    // Menentukan nilai tema berikutnya dengan membalik tema aktif saat ini
    const nextTheme = theme === 'dark' ? 'light' : 'dark';
    // Memperbarui state lokal theme pada TopBar
    setTheme(nextTheme);
    // Menyimpan preferensi tema baru ke localStorage agar persisten lintas halaman dan sesi
    localStorage.setItem('spct_theme', nextTheme);
    // Menambahkan atau menghapus kelas CSS 'light-theme' pada elemen root HTML
    if (nextTheme === 'light') {
      document.documentElement.classList.add('light-theme');
    } else {
      document.documentElement.classList.remove('light-theme');
    }
    // Memancarkan custom event agar komponen lain (seperti SettingsPage) langsung tersinkronisasi
    window.dispatchEvent(new Event('spct_theme_change'));
  };

  // Hook useEffect untuk menyelaraskan kelas root HTML serta mendengarkan perubahan tema dari komponen atau tab lain
  useEffect(() => {
    // Fungsi pembantu untuk menyinkronkan state theme dengan nilai terbaru di localStorage
    const syncTheme = () => {
      const current = localStorage.getItem('spct_theme') || 'dark';
      setTheme(current);
    };
    // Memastikan kelas CSS root HTML sesuai dengan preferensi tema tersimpan saat TopBar dimuat
    const initialTheme = localStorage.getItem('spct_theme') || 'dark';
    if (initialTheme === 'light') {
      document.documentElement.classList.add('light-theme');
    } else {
      document.documentElement.classList.remove('light-theme');
    }
    // Fungsi listener untuk event storage lintas tab pada kunci 'spct_theme'
    const handleStorage = (event) => {
      if (event.key === 'spct_theme') syncTheme();
    };
    // Mendaftarkan listener perubahan tema lintas tab dan lintas komponen
    window.addEventListener('storage', handleStorage);
    window.addEventListener('spct_theme_change', syncTheme);
    // Membersihkan event listener saat komponen TopBar dilepas (unmount)
    return () => {
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener('spct_theme_change', syncTheme);
    };
  }, []);

  // Menentukan teks status koneksi yang ditampilkan (dari prop status atau fallback teks terjemahan)
  const displayStatus = status || t('topbar.systemHealthy', 'IoT Connected');

  // Deklarasi fungsi fetchWifiInfo untuk membaca nama jaringan (SSID) aktif dari backend server
  const fetchWifiInfo = async () => {
    setWifiInfo((prev) => ({ ...prev, loading: true }));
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
  };

  // Deklarasi fungsi handleToggleWifi untuk membuka/menutup popover info jaringan Wi-Fi
  const handleToggleWifi = () => {
    setIsNotificationOpen(false);
    setIsWifiOpen((prev) => {
      const next = !prev;
      if (next) fetchWifiInfo();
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

  // Mengembalikan elemen JSX bilah atas (TopBar)
  return (
    // Wadah header tetap (fixed) di bagian atas layar dengan penyesuaian margin kiri terhadap sidebar
    <header className="bg-surface border-b border-surface-container flex justify-between items-center h-16 px-6 fixed top-0 right-0 z-40 left-20 lg:left-64">
      {/* Bagian jejak navigasi (Breadcrumb) halaman */}
      <nav className="flex text-on-surface-variant font-mono text-sm items-center gap-1">
        <span className="hover:text-primary transition-colors cursor-pointer">SPCT IoT</span>
        <span className="mx-1 opacity-50">/</span>
        <span className="text-primary font-semibold">{breadcrumb}</span>
      </nav>

      {/* Bagian kontrol aksi di sisi kanan bilah atas */}
      <div className="flex items-center gap-4 md:gap-6">
        {/* Tombol bahasa, pengalih tema, dan lencana status sistem disembunyikan untuk peran Manajer karena pengaturan tersedia di menu Settings */}
        {!isManager && (
          <>
            {/* Tombol kapsul pengalih bahasa (ID / EN) cepat */}
            <button
              onClick={toggleLanguage}
              title={lang === 'id' ? 'Switch to English' : 'Ganti ke Bahasa Indonesia'}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-surface-container-high bg-surface-container hover:bg-surface-container-highest transition-all text-xs font-mono font-bold cursor-pointer"
            >
              <span className="material-symbols-outlined text-[15px] text-primary">translate</span>
              <span className={lang === 'id' ? 'text-primary font-extrabold' : 'text-text-muted'}>ID</span>
              <span className="text-text-muted opacity-40">|</span>
              <span className={lang === 'en' ? 'text-primary font-extrabold' : 'text-text-muted'}>EN</span>
            </button>

            {/* Tombol kapsul pengalih mode gelap/terang cepat untuk Dashboard Petugas */}
            <button
              id="btn-topbar-theme"
              type="button"
              onClick={toggleTheme}
              title={
                theme === 'light'
                  ? t('topbar.switchToDark', 'Beralih ke Mode Gelap')
                  : t('topbar.switchToLight', 'Beralih ke Mode Terang')
              }
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-surface-container-high bg-surface-container hover:bg-surface-container-highest transition-all text-xs font-mono font-bold cursor-pointer"
            >
              {/* Ikon matahari (mode terang) atau bulan (mode gelap) sesuai tema aktif */}
              <span className={`material-symbols-outlined text-[15px] ${theme === 'light' ? 'text-amber-500' : 'text-primary'}`}>
                {theme === 'light' ? 'light_mode' : 'dark_mode'}
              </span>
              {/* Label teks status mode tampilan aktif sesuai bahasa antarmuka */}
              <span className="text-on-surface">
                {theme === 'light' ? t('topbar.themeLight', 'Terang') : t('topbar.themeDark', 'Gelap')}
              </span>
            </button>

            {/* Lencana status kesehatan IoT dengan lampu indikator hijau berdenyut */}
            <div className="hidden md:flex items-center gap-2 bg-surface-container-high px-3 py-1.5 rounded-full border border-outline-variant">
              <div className="w-2.5 h-2.5 rounded-full bg-eco-success shadow-[0_0_8px_rgba(46,139,87,0.8)] animate-pulse"></div>
              <span className="font-mono text-[12px] text-on-surface">{displayStatus}</span>
            </div>
          </>
        )}

        {/* Kelompok tombol ikon interaktif */}
        <div className="flex items-center gap-2">
          {/* Wadah pembungkus tombol lonceng dan popover notifikasi */}
          <div className="relative z-50" ref={notificationRef}>
            {/* Tombol ikon lonceng notifikasi */}
            <button
              id="btn-topbar-notification"
              onClick={() => {
                setIsWifiOpen(false);
                setIsNotificationOpen((prev) => !prev);
              }}
              title={t('topbar.notifTooltip', 'Notifikasi Sistem')}
              className={`text-on-surface-variant hover:text-primary transition-all duration-200 w-9 h-9 flex items-center justify-center rounded-full hover:bg-surface-container-high cursor-pointer relative ${
                isNotificationOpen ? 'bg-surface-container-high text-primary' : ''
              }`}
            >
              <span className="material-symbols-outlined text-[20px]">notifications</span>
              {/* Lencana penanda jumlah notifikasi belum terbaca */}
              {activeUnreadCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#ea580c] text-white text-[10px] font-bold font-mono flex items-center justify-center shadow-md animate-pulse">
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
              className={`text-on-surface-variant hover:text-primary transition-all duration-200 w-9 h-9 flex items-center justify-center rounded-full hover:bg-surface-container-high cursor-pointer ${
                isWifiOpen ? 'bg-surface-container-high text-primary' : ''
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
                <div className="notification-popover-header px-4 py-3 border-b border-surface-container flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className={`material-symbols-outlined text-[18px] ${wifiInfo.connected ? 'text-eco-success' : 'text-alert-anomaly'}`}>
                      {wifiInfo.connected ? 'wifi' : 'wifi_off'}
                    </span>
                    <span className="notification-title font-semibold text-sm text-on-surface">
                      {lang === 'en' ? 'Connected Network' : 'Jaringan Terhubung'}
                    </span>
                  </div>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold ${
                    wifiInfo.connected
                      ? 'bg-eco-success/15 text-eco-success border border-eco-success/30'
                      : 'bg-alert-anomaly/15 text-alert-anomaly border border-alert-anomaly/30'
                  }`}>
                    {wifiInfo.connected ? (lang === 'en' ? 'ONLINE' : 'TERHUBUNG') : (lang === 'en' ? 'OFFLINE' : 'TERPUTUS')}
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
                      <div className="flex items-center gap-2">
                        <span className="w-2 h-2 rounded-full bg-eco-success shrink-0"></span>
                        <span className="font-mono font-bold text-sm text-on-surface break-all">
                          {wifiInfo.ssid || '-'}
                        </span>
                      </div>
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

                {/* Footer tombol muat ulang status jaringan */}
                <div className="notification-popover-footer px-4 py-2 border-t border-surface-container flex justify-end">
                  <button
                    type="button"
                    onClick={fetchWifiInfo}
                    disabled={wifiInfo.loading}
                    className="text-[11px] font-mono font-semibold text-primary hover:underline flex items-center gap-1 cursor-pointer disabled:opacity-50"
                  >
                    <span className={`material-symbols-outlined text-[14px] ${wifiInfo.loading ? 'animate-spin' : ''}`}>refresh</span>
                    {lang === 'en' ? 'Refresh' : 'Muat Ulang'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
