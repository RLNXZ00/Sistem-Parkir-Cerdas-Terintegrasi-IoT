// =================================================================================================
// [UTILITAS GUARD EVENT KELUAR KIOSK] — Mencegah loop redirect ulang ke /exit/success setelah 10 dtk
// Menyimpan ID sesi & graceEventId yang sudah selesai ditangani di memori modul dan sessionStorage
// agar tetap bertahan saat komponen ExitScanPage unmount dan mount ulang dari halaman sukses.
// =================================================================================================

// Kunci penyimpanan sessionStorage untuk daftar ID sesi/event keluar yang sudah selesai ditampilkan
const HANDLED_EXIT_EVENTS_KEY = 'spct_handled_exit_event_ids';
// Kunci penyimpanan sessionStorage untuk daftar ID event error pemindaian keluar yang sudah ditampilkan
const HANDLED_EXIT_SCAN_ERRORS_KEY = 'spct_handled_exit_scan_error_ids';
// Batas maksimum jumlah ID terakhir yang disimpan agar kapasitas sessionStorage tetap ringkas
const MAX_STORED_IDS = 30;
// Ambang batas usia sinyal Grace Period lama (15 detik) saat membuka tab baru tanpa riwayat sessionStorage
const DEFAULT_STALE_GRACE_MS = 15000;

// Set in-memory sebagai cadangan bila sessionStorage browser dibatasi atau tidak tersedia
const memoryHandledExitIds = new Set();
// Set in-memory khusus untuk ID event error pemindaian gerbang keluar
const memoryHandledScanErrorIds = new Set();

// Fungsi internal readStoredIdList untuk membaca array string ID secara aman dari sessionStorage
function readStoredIdList(storageKey) {
  try {
    // Memastikan objek window.sessionStorage tersedia pada lingkungan browser aktif
    if (typeof window === 'undefined' || !window.sessionStorage) return [];
    // Membaca string JSON tersimpan berdasarkan kunci penyimpanan
    const raw = window.sessionStorage.getItem(storageKey);
    // Kembalikan array kosong apabila belum ada data tersimpan
    if (!raw) return [];
    // Mengurai string JSON menjadi struktur array
    const parsed = JSON.parse(raw);
    // Pastikan hanya elemen string non-kosong yang dikembalikan
    return Array.isArray(parsed) ? parsed.filter((item) => typeof item === 'string' && item.trim() !== '') : [];
  } catch {
    // Kembalikan array kosong apabila akses sessionStorage diblokir browser
    return [];
  }
}

// Fungsi internal writeStoredIdList untuk menyimpan daftar ID terbaru (dibatasi MAX_STORED_IDS) ke sessionStorage
function writeStoredIdList(storageKey, idList) {
  try {
    // Hentikan bila lingkungan browser tidak menyediakan sessionStorage
    if (typeof window === 'undefined' || !window.sessionStorage) return;
    // Potong daftar agar hanya menyimpan sejumlah ID paling akhir
    const trimmed = idList.slice(-MAX_STORED_IDS);
    // Serialisasi array menjadi string JSON dan simpan ke sessionStorage
    window.sessionStorage.setItem(storageKey, JSON.stringify(trimmed));
  } catch {
    // Abaikan galat kuota atau mode privat karena cadangan in-memory Set tetap aktif
  }
}

// Fungsi internal normalizeIds untuk menyaring dan menormalisasi daftar argumen ID menjadi string valid
function normalizeIds(ids) {
  // Mengubah nilai non-null menjadi string bersih dan membuang nilai kosong
  return ids
    .filter((id) => id !== null && id !== undefined && String(id).trim() !== '')
    .map((id) => String(id).trim());
}

// Fungsi publik markExitEventHandled untuk menandai satu atau beberapa ID sesi/grace keluar sudah selesai ditangani
export function markExitEventHandled(...ids) {
  // Normalisasi seluruh kandidat ID yang diberikan pemanggil
  const validIds = normalizeIds(ids);
  // Hentikan segera apabila tidak ada ID valid yang perlu dicatat
  if (validIds.length === 0) return;

  // Membaca daftar ID tersimpan saat ini dari sessionStorage
  const stored = readStoredIdList(HANDLED_EXIT_EVENTS_KEY);
  // Menambahkan setiap ID baru ke cadangan in-memory Set maupun daftar sessionStorage
  validIds.forEach((id) => {
    memoryHandledExitIds.add(id);
    if (!stored.includes(id)) {
      stored.push(id);
    }
  });
  // Menyimpan kembali daftar ID terbaru ke sessionStorage
  writeStoredIdList(HANDLED_EXIT_EVENTS_KEY, stored);
}

// Fungsi publik isExitEventHandled untuk memeriksa apakah salah satu ID event keluar sudah pernah ditangani
export function isExitEventHandled(...ids) {
  // Normalisasi seluruh kandidat ID yang akan diperiksa
  const validIds = normalizeIds(ids);
  // Jika tidak ada ID valid, anggap belum pernah ditangani
  if (validIds.length === 0) return false;

  // Cek cepat pada cadangan in-memory Set terlebih dahulu
  if (validIds.some((id) => memoryHandledExitIds.has(id))) {
    return true;
  }

  // Periksa daftar tersimpan di sessionStorage agar tetap kebal terhadap reload halaman (F5)
  const stored = readStoredIdList(HANDLED_EXIT_EVENTS_KEY);
  const found = validIds.some((id) => stored.includes(id));
  // Sinkronkan kembali ID yang ditemukan ke in-memory Set agar pengecekan berikutnya lebih cepat
  if (found) {
    validIds.forEach((id) => {
      if (stored.includes(id)) memoryHandledExitIds.add(id);
    });
  }
  return found;
}

// Fungsi publik markExitScanErrorHandled untuk menandai ID event error scan gerbang keluar sudah ditampilkan
export function markExitScanErrorHandled(eventId) {
  // Normalisasi ID error pemindaian menjadi string valid
  const validIds = normalizeIds([eventId]);
  // Hentikan jika ID kosong
  if (validIds.length === 0) return;

  // Simpan ID ke in-memory Set dan sessionStorage khusus error pemindaian
  const id = validIds[0];
  memoryHandledScanErrorIds.add(id);
  const stored = readStoredIdList(HANDLED_EXIT_SCAN_ERRORS_KEY);
  if (!stored.includes(id)) {
    stored.push(id);
    writeStoredIdList(HANDLED_EXIT_SCAN_ERRORS_KEY, stored);
  }
}

// Fungsi publik isExitScanErrorHandled untuk memeriksa apakah error pemindaian keluar sudah pernah ditampilkan
export function isExitScanErrorHandled(eventId) {
  // Normalisasi ID error pemindaian yang diperiksa
  const validIds = normalizeIds([eventId]);
  if (validIds.length === 0) return false;
  const id = validIds[0];

  // Cek cepat di in-memory Set
  if (memoryHandledScanErrorIds.has(id)) return true;

  // Cek pada sessionStorage bila halaman sebelumnya sempat di-refresh
  const stored = readStoredIdList(HANDLED_EXIT_SCAN_ERRORS_KEY);
  if (stored.includes(id)) {
    memoryHandledScanErrorIds.add(id);
    return true;
  }
  return false;
}

// Fungsi publik isGraceEventStale untuk mendeteksi sinyal Grace Period lama dari backend saat tab baru dibuka
export function isGraceEventStale(graceExitData, maxAgeMs = DEFAULT_STALE_GRACE_MS) {
  // Membaca stempel waktu konfirmasi keluar dari payload graceExitData
  const rawTimestamp = graceExitData?.confirmedAt || graceExitData?.waktuKeluar || null;
  // Jika stempel waktu tidak tersedia, tidak dianggap kedaluwarsa secara sepihak
  if (!rawTimestamp) return false;

  // Mengurai string stempel waktu ISO menjadi milidetik epoch
  const parsedMs = new Date(rawTimestamp).getTime();
  // Jika format tanggal tidak valid, kembalikan false agar event baru tidak terlewat
  if (Number.isNaN(parsedMs)) return false;

  // Mengembalikan true hanya bila selisih waktu sekarang terhadap waktu konfirmasi melampaui batas usia aman
  return Date.now() - parsedMs > maxAgeMs;
}
