// Import modul StrictMode dari pustaka React untuk memeriksa praktik terbaik dan potensi masalah dalam aplikasi
import { StrictMode } from 'react'
// Import method createRoot dari react-dom/client untuk merender komponen root ke DOM
import { createRoot } from 'react-dom/client'
// Import stylesheet global index.css yang memuat konfigurasi Tailwind CSS dan variabel tema
import './index.css'
// Import komponen utama App dari file App.jsx
import App from './App.jsx'
// Import utilitas preferensi tema per akun agar mode terang/gelap terisolasi antar akun
import { syncCurrentUserTheme } from './utils/userPreferences'

// Menerapkan tema awal sesuai akun yang sedang aktif di sesi tab saat ini (atau bawaan 'dark' jika belum masuk)
syncCurrentUserTheme();

// Inisialisasi root React pada elemen HTML dengan id 'root' dan render komponen aplikasi di dalamnya
createRoot(document.getElementById('root')).render(
  // Membungkus aplikasi ke dalam StrictMode untuk pemeriksaan kualitas kode saat tahap pengembangan
  <StrictMode>
    {/* Komponen utama aplikasi SPCT */}
    <App />
  </StrictMode>,
)
