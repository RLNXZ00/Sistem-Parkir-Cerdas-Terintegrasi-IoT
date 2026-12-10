// Utilitas terpusat untuk mengelola preferensi tema (terang/gelap) dan bahasa yang terisolasi per akun & peran pengguna

// Awalan kunci localStorage versi 2 agar terpisah bersih dari kunci global lama ('spct_theme')
const THEME_KEY_PREFIX = 'spct_theme_v2_';
const LANG_KEY_PREFIX = 'spct_lang_v2_';

// Kunci khusus saat berada di halaman autentikasi sebelum login (Login, Registrasi, Reset Sandi)
const GUEST_THEME_KEY = 'spct_theme_v2_guest';
const GUEST_LANG_KEY = 'spct_lang_v2_guest';

// Kunci sessionStorage per-tab untuk mengingat konteks peran terakhir (manager / operator) saat berpindah ke /settings
const SESSION_ROLE_SCOPE_KEY = 'spct_role_scope';

// Nama event kustom untuk sinkronisasi tema, bahasa, dan pergantian sesi/rute dalam satu tab
export const EVENT_THEME_CHANGE = 'spct_theme_change';
export const EVENT_LANGUAGE_CHANGE = 'spct_language_change';
export const EVENT_USER_CHANGE = 'spct_user_change';

// Daftar awalan rute khusus autentikasi, manajemen, dan petugas lapangan
const AUTH_PATHS = ['/', '/registrasi', '/reset-password'];
const MANAGER_PREFIXES = ['/dashboard-management', '/reports'];
const OPERATOR_PREFIXES = ['/dashboard', '/gate-live', '/anomaly-logs'];

// Mengecek apakah pathname termasuk rute autentikasi
export function isAuthPath(pathname = '') {
  return AUTH_PATHS.includes(pathname);
}

// Mengecek apakah role pengguna tergolong Manajer / Admin
export function isManagerRole(role) {
  const normalized = String(role || '').trim().toUpperCase();
  return normalized === 'ADMIN' || normalized === 'MANAJEMEN RS' || normalized === 'MANAGER';
}

// Membaca objek data pengguna yang sedang login dari sessionStorage secara aman
export function getCurrentUser() {
  try {
    const raw = sessionStorage.getItem('spct_user');
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

// Memastikan parameter explicitUser benar-benar objek akun valid dan bukan objek DOM Event
function resolveUserObject(explicitUser = null) {
  const isValidUserObject =
    explicitUser &&
    typeof explicitUser === 'object' &&
    !(typeof Event !== 'undefined' && explicitUser instanceof Event) &&
    (
      'idUser' in explicitUser ||
      'id' in explicitUser ||
      'userId' in explicitUser ||
      'username' in explicitUser ||
      'nip' in explicitUser ||
      'email' in explicitUser ||
      'role' in explicitUser
    );
  return isValidUserObject ? explicitUser : getCurrentUser();
}

// Menyimpan konteks peran aktif tab ke sessionStorage agar tetap konsisten saat membuka /settings
export function setSessionRoleScope(scope) {
  if (scope !== 'manager' && scope !== 'operator') return;
  try {
    sessionStorage.setItem(SESSION_ROLE_SCOPE_KEY, scope);
  } catch {
    // Abaikan galat jika sessionStorage tidak tersedia
  }
}

// Menghapus konteks peran aktif tab saat logout
export function clearSessionRoleScope() {
  try {
    sessionStorage.removeItem(SESSION_ROLE_SCOPE_KEY);
  } catch {
    // Abaikan galat jika sessionStorage tidak tersedia
  }
}

// Menentukan konteks peran aktif ('manager' | 'operator' | 'guest') berdasarkan rute URL, data akun, dan sesi tab
export function getActiveRoleScope(explicitUser = null, explicitPath = null) {
  const pathname = explicitPath !== null
    ? explicitPath
    : (typeof window !== 'undefined' ? window.location.pathname : '');

  // Jika sedang memproses login eksplisit dengan objek user, tentukan scope langsung dari role akun tersebut
  if (explicitUser && resolveUserObject(explicitUser) === explicitUser && explicitUser.role) {
    const scope = isManagerRole(explicitUser.role) ? 'manager' : 'operator';
    setSessionRoleScope(scope);
    return scope;
  }

  // Jika berada pada rute khusus Manajemen (/dashboard-management atau /reports), paksa scope 'manager'
  if (MANAGER_PREFIXES.some((prefix) => pathname.startsWith(prefix))) {
    setSessionRoleScope('manager');
    return 'manager';
  }

  // Jika berada pada rute khusus Petugas (/dashboard, /gate-live, /anomaly-logs), paksa scope 'operator'
  if (OPERATOR_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))) {
    setSessionRoleScope('operator');
    return 'operator';
  }

  // Jika berada di halaman autentikasi tanpa login eksplisit, gunakan scope 'guest'
  if (isAuthPath(pathname)) {
    return 'guest';
  }

  // Untuk halaman bersama (seperti /settings atau /panduan), prioritaskan sesi scope tab bila akun tidak login, atau role akun bila login
  const user = resolveUserObject(explicitUser);
  if (user && user.role) {
    const scope = isManagerRole(user.role) ? 'manager' : 'operator';
    setSessionRoleScope(scope);
    return scope;
  }

  try {
    const savedScope = sessionStorage.getItem(SESSION_ROLE_SCOPE_KEY);
    if (savedScope === 'manager' || savedScope === 'operator') {
      return savedScope;
    }
  } catch {
    // Abaikan galat jika sessionStorage tidak tersedia
  }

  return 'operator';
}

// Menghasilkan pengenal unik akun (memeriksa idUser, id, userId, username, nip, email, atau namaLengkap)
export function getCurrentAccountId(explicitUser = null) {
  const user = resolveUserObject(explicitUser);
  if (!user) return null;

  const idCandidate = user.idUser ?? user.id ?? user.userId;
  if (idCandidate !== undefined && idCandidate !== null && String(idCandidate).trim() !== '') {
    return `id_${String(idCandidate).trim()}`;
  }
  if (user.username && String(user.username).trim() !== '') {
    return `user_${String(user.username).trim().toLowerCase()}`;
  }
  if (user.nip && String(user.nip).trim() !== '') {
    return `nip_${String(user.nip).trim()}`;
  }
  if (user.email && String(user.email).trim() !== '') {
    return `email_${String(user.email).trim().toLowerCase()}`;
  }
  if (user.namaLengkap && String(user.namaLengkap).trim() !== '') {
    return `name_${String(user.namaLengkap).trim().toLowerCase().replace(/\s+/g, '_')}`;
  }
  return null;
}

// Menghasilkan kunci penyimpanan localStorage tema yang terisolasi per peran dan akun
export function getThemeStorageKey(explicitUser = null, explicitPath = null) {
  const scope = getActiveRoleScope(explicitUser, explicitPath);
  if (scope === 'guest') return GUEST_THEME_KEY;

  const accountId = getCurrentAccountId(explicitUser);
  // Menggabungkan scope peran + id akun agar Manajer dan Petugas tidak pernah berbagi kunci yang sama
  return `${THEME_KEY_PREFIX}${scope}_${accountId || 'default'}`;
}

// Menghasilkan kunci penyimpanan localStorage bahasa yang terisolasi per peran dan akun
export function getLanguageStorageKey(explicitUser = null, explicitPath = null) {
  const scope = getActiveRoleScope(explicitUser, explicitPath);
  if (scope === 'guest') return GUEST_LANG_KEY;

  const accountId = getCurrentAccountId(explicitUser);
  return `${LANG_KEY_PREFIX}${scope}_${accountId || 'default'}`;
}

// Membaca preferensi tema milik akun/peran aktif ('light' atau 'dark', bawaan 'dark')
export function getCurrentUserTheme(explicitUser = null, explicitPath = null) {
  try {
    const key = getThemeStorageKey(explicitUser, explicitPath);
    const saved = localStorage.getItem(key);
    return saved === 'light' || saved === 'dark' ? saved : 'dark';
  } catch {
    return 'dark';
  }
}

// Menerapkan kelas CSS 'light-theme' dan meta theme-color pada elemen root <html> sesuai tema aktif
export function applyThemeToDocument(theme) {
  if (typeof document === 'undefined') return;
  const isLight = theme === 'light';
  if (isLight) {
    document.documentElement.classList.add('light-theme');
  } else {
    document.documentElement.classList.remove('light-theme');
  }
  const themeMeta = document.querySelector('meta[name="theme-color"]');
  if (themeMeta) {
    themeMeta.setAttribute('content', isLight ? '#f6f8fa' : '#090d11');
  }
}

// Membaca preferensi tema akun aktif saat ini lalu langsung menerapkannya ke DOM
export function syncCurrentUserTheme(explicitUser = null, explicitPath = null) {
  const theme = getCurrentUserTheme(explicitUser, explicitPath);
  applyThemeToDocument(theme);
  return theme;
}

// Menyimpan tema khusus untuk akun aktif saja, menerapkannya ke DOM, lalu memancarkan event pembaruan
export function setCurrentUserTheme(newTheme, explicitUser = null) {
  const normalized = newTheme === 'light' ? 'light' : 'dark';
  try {
    const key = getThemeStorageKey(explicitUser);
    localStorage.setItem(key, normalized);
  } catch {
    // Abaikan galat jika penyimpanan lokal tidak tersedia
  }
  applyThemeToDocument(normalized);
  window.dispatchEvent(new Event(EVENT_THEME_CHANGE));
  return normalized;
}

// Membaca preferensi bahasa milik akun/peran aktif ('id' atau 'en', bawaan 'id')
export function getCurrentUserLanguage(explicitUser = null, explicitPath = null) {
  try {
    const key = getLanguageStorageKey(explicitUser, explicitPath);
    const saved = localStorage.getItem(key);
    return saved === 'id' || saved === 'en' ? saved : 'id';
  } catch {
    return 'id';
  }
}

// Menyimpan bahasa khusus untuk akun aktif saja lalu memancarkan event pembaruan
export function setCurrentUserLanguage(newLang, explicitUser = null) {
  if (newLang !== 'id' && newLang !== 'en') return getCurrentUserLanguage(explicitUser);
  try {
    const key = getLanguageStorageKey(explicitUser);
    localStorage.setItem(key, newLang);
  } catch {
    // Abaikan galat jika penyimpanan lokal tidak tersedia
  }
  window.dispatchEvent(new Event(EVENT_LANGUAGE_CHANGE));
  return newLang;
}

// Memancarkan event perubahan sesi pengguna (dipanggil saat login, logout, atau perpindahan rute)
export function notifyUserSessionChanged(explicitUser = null) {
  syncCurrentUserTheme(explicitUser);
  window.dispatchEvent(new Event(EVENT_THEME_CHANGE));
  window.dispatchEvent(new Event(EVENT_USER_CHANGE));
}
