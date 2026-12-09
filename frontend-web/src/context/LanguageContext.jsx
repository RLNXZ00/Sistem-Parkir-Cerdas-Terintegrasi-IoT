// Import hook createContext, useContext, useState, useEffect, dan useCallback dari pustaka react
import { createContext, useContext, useState, useEffect, useCallback } from 'react';
// Import kamus terjemahan translations dari modul i18n
import { translations } from '../i18n/translations';
// Import utilitas preferensi bahasa per akun agar pilihan bahasa antar akun juga terisolasi
import {
  EVENT_LANGUAGE_CHANGE,
  EVENT_USER_CHANGE,
  getCurrentUserLanguage,
  getLanguageStorageKey,
  setCurrentUserLanguage,
} from '../utils/userPreferences';

// Membuat objek context LanguageContext untuk mendistribusikan preferensi bahasa ke seluruh pohon komponen
const LanguageContext = createContext();

// Konstanta kunci penyimpanan lokal peramban (localStorage) untuk preferensi bahasa sistem
export const STORAGE_KEY_LANG = 'spct_language';

// Fungsi pembantu untuk menyisipkan parameter dinamis berpola {namaParam} ke dalam teks terjemahan
const interpolateParams = (text, params) => {
  // Jika tidak ada teks string atau tidak ada parameter, kembalikan teks asli
  if (typeof text !== 'string' || !params) return text;
  // Ganti setiap token {key} dengan nilai dari objek params jika tersedia
  return text.replace(/\{(\w+)\}/g, (match, token) =>
    params[token] !== undefined ? String(params[token]) : match
  );
};

// Deklarasi fungsi komponen publik LanguageProvider untuk membungkus komponen turunan dengan context bahasa
export function LanguageProvider({ children }) {
  // Inisialisasi state lang bertipe string dengan nilai awal milik akun aktif atau default 'id'
  const [lang, setLangState] = useState(() => getCurrentUserLanguage());

  // Menyinkronkan atribut lang pada elemen root HTML agar peramban mengenali bahasa aktif
  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = lang;
    }
  }, [lang]);

  // Deklarasi fungsi callback setLanguage untuk mengubah bahasa aktif ('id' atau 'en') khusus bagi akun yang sedang login
  const setLanguage = useCallback((newLang) => {
    // Validasi apakah kode bahasa yang dimasukkan adalah 'id' atau 'en'
    if (newLang !== 'id' && newLang !== 'en') return;
    // Memperbarui nilai state lang
    setLangState(newLang);
    // Menyimpan preferensi bahasa khusus untuk akun aktif dan memancarkan event pembaruan
    setCurrentUserLanguage(newLang);
  }, []);

  // Hook useEffect untuk mendengarkan perubahan preferensi bahasa akun yang sama dan pergantian sesi login/logout
  useEffect(() => {
    // Fungsi penanganan perubahan storage lintas tab hanya jika kunci bahasa akun yang sama berubah
    const handleStorageChange = (e) => {
      if (e.key === getLanguageStorageKey() && (e.newValue === 'id' || e.newValue === 'en')) {
        setLangState(e.newValue);
      }
    };
    // Fungsi penanganan event kustom perubahan bahasa atau pergantian sesi akun dalam tab yang sama
    const handleSyncLanguage = () => {
      setLangState(getCurrentUserLanguage());
    };

    // Mendaftarkan event listener pada objek window peramban
    window.addEventListener('storage', handleStorageChange);
    window.addEventListener(EVENT_LANGUAGE_CHANGE, handleSyncLanguage);
    window.addEventListener(EVENT_USER_CHANGE, handleSyncLanguage);
    // Membersihkan event listener saat komponen LanguageProvider di-unmount
    return () => {
      window.removeEventListener('storage', handleStorageChange);
      window.removeEventListener(EVENT_LANGUAGE_CHANGE, handleSyncLanguage);
      window.removeEventListener(EVENT_USER_CHANGE, handleSyncLanguage);
    };
  }, []);

  // Deklarasi fungsi pembantu penerjemahan teks t dengan dukungan interpolasi parameter opsional
  const t = useCallback((key, fallback, params) => {
    // Mengambil kamus aktif sesuai bahasa terpilih atau fallback ke bahasa Indonesia
    const currentDict = translations[lang] || translations.id;
    // Jika kata kunci ditemukan pada kamus aktif, kembalikan terjemahannya
    if (currentDict && currentDict[key] !== undefined) {
      return interpolateParams(currentDict[key], params);
    }
    // Jika tidak ditemukan, periksa kamus default bahasa Indonesia
    const defaultDict = translations.id;
    if (defaultDict && defaultDict[key] !== undefined) {
      return interpolateParams(defaultDict[key], params);
    }
    // Jika tetap tidak ditemukan, kembalikan teks fallback atau nama key itu sendiri
    const baseText = fallback !== undefined ? fallback : key;
    return interpolateParams(baseText, params);
  }, [lang]);

  // Mengembalikan penyedia context LanguageContext dengan nilai bahasa, fungsi pengubah, dan helper terjemahan
  return (
    <LanguageContext.Provider value={{ lang, setLanguage, t }}>
      {children}
    </LanguageContext.Provider>
  );
}

// Deklarasi kustom hook useLanguage untuk mempermudah akses ke LanguageContext di seluruh komponen
export function useLanguage() {
  // Mengambil konteks LanguageContext menggunakan hook useContext
  const context = useContext(LanguageContext);
  // Jika hook dipanggil di luar cakupan LanguageProvider, sediakan fallback yang aman
  if (!context) {
    // Mengambil bahasa fallback milik akun aktif atau 'id'
    const fallbackLang = getCurrentUserLanguage();
    // Mengembalikan objek dummy dengan helper penerjemahan mandiri
    return {
      lang: fallbackLang,
      setLanguage: () => {},
      t: (key, fallback, params) => {
        const dict = translations[fallbackLang] || translations.id;
        const raw = dict?.[key] ?? (fallback ?? key);
        return interpolateParams(raw, params);
      }
    };
  }
  // Mengembalikan konteks bahasa aktif
  return context;
}
