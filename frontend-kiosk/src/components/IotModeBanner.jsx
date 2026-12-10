// Import hook useEffect, useRef, dan useState dari React untuk polling status IoT berkala
import { useEffect, useRef, useState } from 'react';
// Import ikon vektor SVG modern untuk status mode aplikasi dan mikrokontroler IoT
import { BanIcon, CpuIcon, MonitorIcon } from './KioskIcons';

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

  // Jika sistem berada pada mode simulasi aplikasi penuh (FULL_APP), tampilkan badge halus agar layout konsisten
  if (!isDioramaMode) {
    return (
      <div
        className="kiosk-pill h-9 inline-flex items-center gap-2 px-3 rounded-lg text-xs font-medium text-slate-300"
        title="Mode Simulasi Aplikasi Penuh (tanpa ketergantungan perangkat fisik ESP32)"
      >
        <span className="w-1.5 h-1.5 rounded-full bg-sky-400" aria-hidden="true" />
        <MonitorIcon className="w-3.5 h-3.5 text-sky-400 shrink-0" />
        <span className="font-mono text-[11px] tracking-wide uppercase font-medium text-slate-200">
          Simulasi Aplikasi
        </span>
      </div>
    );
  }

  // Mengembalikan elemen badge konsisten (h-9 rounded-lg) untuk mode IOT_DIORAMA & status broker MQTT
  return (
    <div className="inline-flex items-center gap-2 flex-wrap">
      <div
        className="kiosk-pill h-9 inline-flex items-center gap-2 px-3 rounded-lg text-[11px] font-semibold border border-emerald-500/30 bg-emerald-500/[0.08] text-emerald-200"
        title={
          iotStatus.mqttConnected
            ? `Terhubung ke broker MQTT ${iotStatus.brokerUrl || 'lokal'}`
            : 'Broker MQTT terputus — periksa layanan Mosquitto dan ESP32'
        }
      >
        <CpuIcon className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
        <span className="tracking-wider uppercase font-semibold text-white">Diorama IoT</span>
        <span className="w-px h-3.5 bg-white/15" />
        <span className="inline-flex items-center gap-1.5">
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              iotStatus.mqttConnected ? 'bg-emerald-400' : 'bg-rose-500'
            }`}
          />
          <span
            className={`font-mono text-[10px] tracking-wider uppercase font-semibold ${
              iotStatus.mqttConnected ? 'text-emerald-300' : 'text-rose-300'
            }`}
          >
            {iotStatus.mqttConnected ? 'MQTT OK' : 'MQTT OFFLINE'}
          </span>
        </span>
      </div>

      {/* Lencana peringatan parkir penuh inline bila diaktifkan dan kapasitas kategori kendaraan telah mencapai 2/2 */}
      {showFullInline && isCategoryFull && (
        <div className="h-9 inline-flex items-center gap-1.5 px-3 rounded-lg bg-rose-500/15 border border-rose-500/40 text-rose-200 text-[11px] font-semibold tracking-wide uppercase">
          <BanIcon className="w-3.5 h-3.5 text-rose-400 shrink-0" />
          <span>Parkir Penuh (0/2)</span>
        </div>
      )}
    </div>
  );
}
