// Import hook useEffect, useRef, dan useState dari React untuk polling status IoT berkala
import { useEffect, useRef, useState } from 'react';

// Konstanta status bawaan saat backend IoT belum merespons atau masih pada mode simulasi aplikasi penuh
const DEFAULT_IOT_STATUS = {
  mode: 'FULL_APP', // Mode default adalah simulasi aplikasi penuh tanpa hardware ESP32
  mqttConnected: false, // Status koneksi broker MQTT lokal
  brokerUrl: '', // Alamat URL broker MQTT dari backend
  ultrasonicThresholdCm: 12.0, // Ambang batas jarak sensor ultrasonik HC-SR04 (cm)
  fullMobil: false, // Status penuh kategori mobil pada diorama (2/2 slot fisik terisi)
  fullMotor: false, // Status penuh kategori motor pada diorama (2/2 slot fisik terisi)
  slots: [], // Daftar ringkasan telemetri 4 slot fisik diorama
  gates: [], // Daftar status 4 gerbang fisik diorama
  loaded: false, // Penanda apakah status pernah berhasil dibaca dari backend
};

// Deklarasi fungsi komponen publik IotModeBanner untuk menampilkan indikator mode FULL_APP / IOT_DIORAMA dan status MQTT
export default function IotModeBanner({
  jenis = 'MOBIL', // Kategori kendaraan gerbang aktif ('MOBIL' atau 'MOTOR')
  onStatusChange, // Callback opsional untuk meneruskan objek status IoT terbaru ke halaman induk
  showFullInline = false, // Opsi menampilkan lencana peringatan penuh langsung di sebelah badge mode
}) {
  // Inisialisasi state iotStatus untuk menyimpan respons terakhir dari endpoint GET /api/iot/status
  const [iotStatus, setIotStatus] = useState(DEFAULT_IOT_STATUS);
  // Menyimpan referensi callback onStatusChange agar perubahan fungsi parent tidak me-restart interval polling
  const onStatusChangeRef = useRef(onStatusChange);

  // Memperbarui referensi callback setiap kali prop onStatusChange berubah
  useEffect(() => {
    onStatusChangeRef.current = onStatusChange;
  }, [onStatusChange]);

  // Hook useEffect untuk melakukan polling ke GET /api/iot/status setiap 5 detik (5000 ms)
  useEffect(() => {
    // Penanda siklus hidup komponen untuk mencegah pembaruan state setelah unmount
    let isMounted = true;

    // Fungsi asinkron mengambil status mode simulasi dan koneksi MQTT dari backend Spring Boot
    const fetchIotStatus = async () => {
      try {
        // Mengirimkan permintaan HTTP GET tanpa cache agar perubahan mode langsung terbaca
        const response = await fetch('/api/iot/status', { cache: 'no-store' });
        // Jika endpoint belum tersedia atau merespons gagal, gunakan fallback mode FULL_APP
        if (!response.ok) {
          if (isMounted) {
            const fallbackStatus = { ...DEFAULT_IOT_STATUS, loaded: true };
            setIotStatus(fallbackStatus);
            if (onStatusChangeRef.current) onStatusChangeRef.current(fallbackStatus);
          }
          return;
        }

        // Mengurai payload JSON status IoT dari backend
        const data = await response.json();
        // Menyusun objek status ternormalisasi agar properti yang dibutuhkan halaman induk selalu tersedia
        const normalizedStatus = {
          mode: data?.mode === 'IOT_DIORAMA' ? 'IOT_DIORAMA' : 'FULL_APP',
          mqttConnected: Boolean(data?.mqttConnected),
          brokerUrl: data?.brokerUrl || '',
          ultrasonicThresholdCm: data?.ultrasonicThresholdCm ?? 12.0,
          fullMobil: Boolean(data?.fullMobil),
          fullMotor: Boolean(data?.fullMotor),
          slots: Array.isArray(data?.slots) ? data.slots : [],
          gates: Array.isArray(data?.gates) ? data.gates : [],
          lastTelemetryAt: data?.lastTelemetryAt || null,
          loaded: true,
        };

        // Memperbarui state lokal dan memanggil callback halaman induk bila komponen masih aktif
        if (isMounted) {
          setIotStatus(normalizedStatus);
          if (onStatusChangeRef.current) {
            onStatusChangeRef.current(normalizedStatus);
          }
        }
      } catch {
        // Jika backend sedang tidak dapat dijangkau, pertahankan fallback aman mode FULL_APP
        if (isMounted) {
          const offlineFallback = { ...DEFAULT_IOT_STATUS, loaded: true };
          setIotStatus(offlineFallback);
          if (onStatusChangeRef.current) {
            onStatusChangeRef.current(offlineFallback);
          }
        }
      }
    };

    // Panggil pengambilan status awal segera saat komponen dimuat
    fetchIotStatus();
    // Jadwalkan polling periodik setiap 5 detik sesuai kontrak integrasi Peran 3
    const intervalId = setInterval(fetchIotStatus, 5000);

    // Membersihkan interval dan menandai unmount saat komponen dilepas
    return () => {
      isMounted = false;
      clearInterval(intervalId);
    };
  }, []);

  // Mengevaluasi apakah sistem saat ini berjalan pada mode perangkat fisik Diorama IoT
  const isDioramaMode = iotStatus.mode === 'IOT_DIORAMA';
  // Mengevaluasi apakah gerbang aktif saat ini untuk kategori kendaraan motor
  const isMotor = String(jenis).toUpperCase() === 'MOTOR';
  // Menentukan status kapasitas penuh khusus kategori kendaraan gerbang aktif
  const isCategoryFull = isDioramaMode && (isMotor ? iotStatus.fullMotor : iotStatus.fullMobil);

  // Jika sistem berada pada mode simulasi aplikasi penuh (FULL_APP), tampilkan badge halus agar layout tetap bersih
  if (!isDioramaMode) {
    return (
      <div
        className="kiosk-pill inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-[11px] font-medium text-slate-300 border border-white/10"
        title="Mode Simulasi Aplikasi Penuh (tanpa ketergantungan perangkat fisik ESP32)"
      >
        {/* Titik indikator warna biru langit menandakan mode simulasi software */}
        <span className="w-2 h-2 rounded-full bg-sky-400/80" />
        {/* Ikon tampilan aplikasi */}
        <span className="material-symbols-outlined text-[15px] text-sky-400">desktop_windows</span>
        {/* Label teks mode simulasi aplikasi */}
        <span className="tracking-wider uppercase font-semibold text-slate-200">MODE SIMULASI APLIKASI</span>
      </div>
    );
  }

  // Mengembalikan elemen badge glassmorphism untuk mode IOT_DIORAMA beserta status koneksi MQTT dan peringatan penuh
  return (
    <div className="inline-flex items-center gap-2 flex-wrap">
      {/* Lencana utama penanda mode Diorama IoT + status koneksi broker MQTT */}
      <div
        className="kiosk-pill inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-[11px] font-semibold border border-emerald-400/35 bg-emerald-500/10 text-emerald-200 shadow-[0_0_20px_rgba(16,185,129,0.18)]"
        title={
          iotStatus.mqttConnected
            ? `Terhubung ke broker MQTT ${iotStatus.brokerUrl || 'lokal'}`
            : 'Broker MQTT terputus — periksa layanan Mosquitto dan ESP32'
        }
      >
        {/* Ikon mikrokontroler ESP32 / perangkat IoT */}
        <span className="material-symbols-outlined text-[16px] text-emerald-300">memory</span>
        {/* Label penanda mode diorama fisik */}
        <span className="tracking-wider uppercase font-bold text-white">MODE DIORAMA IOT</span>
        {/* Garis pemisah vertikal tipis */}
        <span className="w-px h-3.5 bg-white/15" />
        {/* Indikator status koneksi broker MQTT (hijau terhubung / merah terputus) */}
        <span className="inline-flex items-center gap-1.5">
          <span
            className={`w-2 h-2 rounded-full ${
              iotStatus.mqttConnected
                ? 'bg-emerald-400 shadow-[0_0_8px_#34d399] animate-pulse'
                : 'bg-rose-500 shadow-[0_0_8px_#f43f5e]'
            }`}
          />
          <span
            className={`font-mono text-[10px] tracking-wider uppercase font-bold ${
              iotStatus.mqttConnected ? 'text-emerald-300' : 'text-rose-300'
            }`}
          >
            {iotStatus.mqttConnected ? 'MQTT TERHUBUNG' : 'MQTT TERPUTUS'}
          </span>
        </span>
      </div>

      {/* Lencana peringatan parkir penuh inline bila diaktifkan dan kapasitas kategori kendaraan telah mencapai 2/2 */}
      {showFullInline && isCategoryFull && (
        <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-rose-500/20 border border-rose-400/50 text-rose-200 text-[11px] font-bold tracking-wider uppercase animate-pulse shadow-[0_0_18px_rgba(244,63,94,0.3)]">
          {/* Ikon peringatan penuh */}
          <span className="material-symbols-outlined text-[15px] text-rose-300">block</span>
          {/* Teks kapasitas penuh 0/2 slot */}
          <span>PARKIR PENUH (0/2 SLOT TERSEDIA)</span>
        </div>
      )}
    </div>
  );
}
