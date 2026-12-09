// Import hook React untuk pengelolaan state, efek polling berkala, dan memoize callback
import { useState, useEffect, useCallback } from 'react';
// Import komponen AppLayout sebagai kerangka navigasi utama Dashboard Web Petugas
import AppLayout from '../components/AppLayout';

// Konstanta warna visual dan label deskriptif untuk 4 status LED MKH pada diorama fisik
const LED_META = {
  OFF: {
    label: 'OFF (Kosong)',
    dot: 'bg-slate-500/60',
    badge: 'bg-slate-500/15 text-slate-300 border-slate-500/30',
  },
  KUNING: {
    label: 'KUNING (Dipesan)',
    dot: 'bg-amber-400 shadow-[0_0_12px_rgba(251,191,36,0.9)]',
    badge: 'bg-amber-500/15 text-amber-300 border-amber-400/40',
  },
  HIJAU: {
    label: 'HIJAU (Terisi Valid)',
    dot: 'bg-emerald-400 shadow-[0_0_12px_rgba(52,211,153,0.9)]',
    badge: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/40',
  },
  MERAH_KEDIP: {
    label: 'MERAH KEDIP (Anomali)',
    dot: 'bg-rose-500 animate-ping shadow-[0_0_12px_rgba(244,63,94,0.95)]',
    badge: 'bg-rose-500/15 text-rose-300 border-rose-400/40',
  },
};

// Konstanta skala maksimum bar jarak visual sensor HC-SR04 dalam sentimeter
const MAX_BAR_CM = 20;

// Deklarasi komponen halaman publik IotDioramaPage untuk pemantauan jarak 4 sensor ultrasonik, LED MKH, dan kontrol servo diorama
export default function IotDioramaPage() {
  // State utama snapshot status IoT dari endpoint GET /api/iot/status
  const [iotData, setIotData] = useState(null);
  // State penanda loading awal saat halaman pertama kali dibuka
  const [isLoading, setIsLoading] = useState(true);
  // State pesan galat apabila koneksi ke backend gagal
  const [errorMsg, setErrorMsg] = useState(null);
  // State notifikasi aksi singkat (switch mode, reset, uji LED/servo, simpan threshold)
  const [toastMsg, setToastMsg] = useState(null);
  // State input nilai threshold jarak HC-SR04 dalam cm
  const [thresholdInput, setThresholdInput] = useState('6.0');
  // State penanda apakah input threshold sedang diedit pengguna agar tidak tertimpa polling
  const [isEditingThreshold, setIsEditingThreshold] = useState(false);
  // State penanda proses aksi sedang berjalan agar tidak terjadi klik ganda
  const [busyAction, setBusyAction] = useState(null);

  // Fungsi helper untuk menampilkan toast sementara selama 3,5 detik
  const tampilkanToast = useCallback((text, isError = false) => {
    setToastMsg({ text, isError });
    window.clearTimeout(window.__spctIotToastTimer);
    window.__spctIotToastTimer = window.setTimeout(() => setToastMsg(null), 3500);
  }, []);

  // Fungsi memoize fetchIotStatus untuk memanggil GET /api/iot/status melalui proxy Vite HTTPS
  const fetchIotStatus = useCallback(async () => {
    try {
      // Gunakan path relatif /api/iot/status agar bebas blokir Mixed Content pada HTTPS LAN
      const res = await fetch('/api/iot/status', { cache: 'no-store' });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = await res.json();
      setIotData(data);
      setErrorMsg(null);
      if (!isEditingThreshold && data?.ultrasonicThresholdCm !== undefined) {
        setThresholdInput(String(data.ultrasonicThresholdCm));
      }
    } catch (err) {
      setErrorMsg(`Gagal mengambil telemetri IoT dari backend (${err.message}). Pastikan Spring Boot port 8081 aktif.`);
    } finally {
      setIsLoading(false);
    }
  }, [isEditingThreshold]);

  // Hook useEffect untuk polling telemetri jarak 4 sensor ultrasonik secara real-time tiap 1 detik
  useEffect(() => {
    fetchIotStatus();
    const timer = setInterval(fetchIotStatus, 1000);
    return () => clearInterval(timer);
  }, [fetchIotStatus]);

  // Fungsi asinkron handleSwitchMode untuk berpindah antara FULL_APP dan IOT_DIORAMA (serta opsional mengubah threshold)
  const handleSwitchMode = async (targetMode, customThreshold = null) => {
    setBusyAction(`mode-${targetMode}`);
    try {
      const payload = { mode: targetMode };
      if (customThreshold !== null && Number.isFinite(customThreshold) && customThreshold > 0) {
        payload.ultrasonicThresholdCm = customThreshold;
      }
      const res = await fetch('/api/iot/mode', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.pesan || `HTTP ${res.status}`);
      setIsEditingThreshold(false);
      tampilkanToast(data?.pesan || `Mode diubah ke ${targetMode}.`);
      await fetchIotStatus();
    } catch (err) {
      tampilkanToast(`Gagal mengubah mode/threshold: ${err.message}`, true);
    } finally {
      setBusyAction(null);
    }
  };

  // Fungsi asinkron handleSaveThreshold untuk menyimpan batas jarak deteksi HC-SR04 (cm)
  const handleSaveThreshold = async (valOverride = null) => {
    const parsed = Number(valOverride !== null ? valOverride : thresholdInput);
    if (!Number.isFinite(parsed) || parsed <= 0 || parsed > 200) {
      tampilkanToast('Nilai threshold jarak harus antara 1 sampai 200 cm.', true);
      return;
    }
    setThresholdInput(String(parsed));
    await handleSwitchMode(iotData?.mode || 'IOT_DIORAMA', parsed);
  };

  // Fungsi asinkron handleResetDiorama untuk mengosongkan 4 slot fisik, slot filler, dan mematikan semua LED
  const handleResetDiorama = async () => {
    setBusyAction('reset');
    try {
      const res = await fetch('/api/iot/reset-diorama', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.pesan || `HTTP ${res.status}`);
      tampilkanToast(data?.pesan || 'Diorama berhasil di-reset bersih.');
      await fetchIotStatus();
    } catch (err) {
      tampilkanToast(`Gagal mereset diorama: ${err.message}`, true);
    } finally {
      setBusyAction(null);
    }
  };

  // Fungsi asinkron handleTestLed untuk menguji nyala warna LED MKH langsung pada slot fisik 1..4
  const handleTestLed = async (slotIndex, warna) => {
    setBusyAction(`led-${slotIndex}-${warna}`);
    try {
      const res = await fetch('/api/iot/test/led', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slot: slotIndex, led: warna }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.pesan || `HTTP ${res.status}`);
      tampilkanToast(data?.pesan || `Perintah LED Slot ${slotIndex} (${warna}) terkirim.`);
      await fetchIotStatus();
    } catch (err) {
      tampilkanToast(`Gagal uji LED Slot ${slotIndex}: ${err.message}`, true);
    } finally {
      setBusyAction(null);
    }
  };

  // Fungsi asinkron handleTestServo untuk menguji buka/tutup palang servo gerbang 1..4
  const handleTestServo = async (gateIndex, action) => {
    setBusyAction(`servo-${gateIndex}-${action}`);
    try {
      const payload = {
        servo: gateIndex,
        action,
        autoCloseMs: action === 'BUKA' ? 5000 : 0,
      };
      const res = await fetch('/api/iot/test/servo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.pesan || `HTTP ${res.status}`);
      tampilkanToast(data?.pesan || `Perintah Servo Gate ${gateIndex} (${action}) terkirim.`);
      await fetchIotStatus();
    } catch (err) {
      tampilkanToast(`Gagal uji Servo Gate ${gateIndex}: ${err.message}`, true);
    } finally {
      setBusyAction(null);
    }
  };

  // Ekstraksi variabel ringkas dari snapshot IoT
  const isIotMode = iotData?.mode === 'IOT_DIORAMA';
  const thresholdCm = Number(iotData?.ultrasonicThresholdCm ?? 6.0);
  const thresholdPct = Math.min(100, Math.max(0, (thresholdCm / MAX_BAR_CM) * 100));
  const slots = Array.isArray(iotData?.slots) ? iotData.slots : [];
  const gates = Array.isArray(iotData?.gates) ? iotData.gates : [];
  const lastTelemetryFormatted = iotData?.lastTelemetryAt
    ? new Date(iotData.lastTelemetryAt).toLocaleTimeString('id-ID')
    : 'Belum ada data';

  return (
    <AppLayout breadcrumb="Telemetri Ultrasonik & Diorama IoT">
      <div className="p-6 bg-background min-h-full flex flex-col gap-6">
        {/* Header halaman dan tombol switch mode cepat */}
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold text-on-surface tracking-tight flex items-center gap-3">
              <span className="material-symbols-outlined text-3xl text-emerald-400">sensors</span>
              <span>Monitor Ultrasonik &amp; Kontrol Diorama IoT</span>
            </h1>
            <p className="text-text-muted font-mono text-xs mt-1">
              LIVE TELEMETRY HC-SR04 (1s POLL) // SHIFT REGISTER 74HC595N LED MKH // 4 SERVO GERBANG
            </p>
          </div>

          {/* Kontrol Switch Mode FULL_APP <-> IOT_DIORAMA dan tombol Reset Diorama */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex rounded-xl p-1 bg-surface border border-surface-variant">
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => handleSwitchMode('FULL_APP')}
                className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  !isIotMode
                    ? 'bg-sky-500 text-white shadow'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                Mode Aplikasi (FULL_APP)
              </button>
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => handleSwitchMode('IOT_DIORAMA')}
                className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  isIotMode
                    ? 'bg-emerald-500 text-white shadow'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                Mode Diorama (IOT_DIORAMA)
              </button>
            </div>

            <button
              type="button"
              disabled={busyAction !== null}
              onClick={handleResetDiorama}
              className="px-4 py-2.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/40 text-rose-300 text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-50"
            >
              <span className="material-symbols-outlined text-[16px]">restart_alt</span>
              <span>{busyAction === 'reset' ? 'Mereset...' : 'Reset Bersih Diorama'}</span>
            </button>
          </div>
        </div>

        {/* Banner notifikasi toast aksi */}
        {toastMsg && (
          <div
            className={`px-4 py-3 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
              toastMsg.isError
                ? 'bg-rose-500/15 border-rose-400/40 text-rose-200'
                : 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200'
            }`}
          >
            <span className="material-symbols-outlined text-[18px]">
              {toastMsg.isError ? 'error' : 'check_circle'}
            </span>
            <span>{toastMsg.text}</span>
          </div>
        )}

        {/* Banner galat koneksi backend */}
        {errorMsg && (
          <div className="px-4 py-3 rounded-xl bg-rose-500/15 border border-rose-400/40 text-rose-200 text-xs font-medium flex items-center gap-2">
            <span className="material-symbols-outlined text-[18px]">wifi_off</span>
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Baris Status Ringkas: MQTT, Telemetri Terakhir, Auto-Full, & Pengatur Threshold HC-SR04 */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Kartu Status Koneksi MQTT & Telemetri */}
          <div className="lg:col-span-5 bg-surface border border-surface-variant rounded-2xl p-4 flex flex-col justify-between gap-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-mono uppercase tracking-wider text-on-surface-variant">
                Koneksi Broker MQTT &amp; ESP32
              </span>
              <span
                className={`px-2.5 py-1 rounded-full text-[11px] font-bold border flex items-center gap-1.5 ${
                  iotData?.mqttConnected
                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-400/40'
                    : 'bg-rose-500/15 text-rose-300 border-rose-400/40'
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    iotData?.mqttConnected ? 'bg-emerald-400 animate-pulse' : 'bg-rose-400'
                  }`}
                />
                {iotData?.mqttConnected ? 'MQTT TERHUBUNG' : 'MQTT TERPUTUS'}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs font-mono">
              <div className="bg-background/60 rounded-xl p-2.5 border border-surface-variant/60">
                <div className="text-[10px] text-on-surface-variant uppercase">Broker URL</div>
                <div className="text-on-surface font-semibold truncate mt-0.5">
                  {iotData?.brokerUrl || '-'}
                </div>
              </div>
              <div className="bg-background/60 rounded-xl p-2.5 border border-surface-variant/60">
                <div className="text-[10px] text-on-surface-variant uppercase">Telemetri Terakhir</div>
                <div className="text-emerald-400 font-semibold mt-0.5">{lastTelemetryFormatted}</div>
              </div>
            </div>

            <div className="flex items-center gap-2 text-[11px] font-mono">
              <span
                className={`px-2.5 py-1 rounded-lg border ${
                  iotData?.fullMobil
                    ? 'bg-rose-500/15 border-rose-400/40 text-rose-300 font-bold'
                    : 'bg-background/60 border-surface-variant text-on-surface-variant'
                }`}
              >
                Auto-Full Mobil: {iotData?.fullMobil ? 'PENUH' : 'TERSEDIA'}
              </span>
              <span
                className={`px-2.5 py-1 rounded-lg border ${
                  iotData?.fullMotor
                    ? 'bg-rose-500/15 border-rose-400/40 text-rose-300 font-bold'
                    : 'bg-background/60 border-surface-variant text-on-surface-variant'
                }`}
              >
                Auto-Full Motor: {iotData?.fullMotor ? 'PENUH' : 'TERSEDIA'}
              </span>
            </div>
          </div>

          {/* Kartu Kalibrasi Threshold Jarak Sensor HC-SR04 */}
          <div className="lg:col-span-7 bg-surface border border-surface-variant rounded-2xl p-4 flex flex-col justify-between gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="text-xs font-mono uppercase tracking-wider text-on-surface-variant">
                  Kalibrasi Batas Deteksi Ultrasonik (Threshold)
                </span>
                <p className="text-xs text-on-surface-variant mt-0.5">
                  Objek dianggap <strong className="text-emerald-400">TERISI</strong> bila jarak sensor{' '}
                  <span className="font-mono font-bold text-on-surface">&le; {thresholdCm.toFixed(1)} cm</span>{' '}
                  stabil selama 2 siklus (~1 detik).
                </p>
              </div>
              <span className="px-3 py-1 rounded-xl bg-amber-500/15 border border-amber-400/40 text-amber-300 font-mono text-sm font-bold">
                {thresholdCm.toFixed(1)} cm
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                type="number"
                step="0.5"
                min="1"
                max="100"
                value={thresholdInput}
                onFocus={() => setIsEditingThreshold(true)}
                onChange={(e) => {
                  setIsEditingThreshold(true);
                  setThresholdInput(e.target.value);
                }}
                className="w-28 px-3 py-2 rounded-xl bg-background border border-surface-variant text-on-surface font-mono text-sm font-bold focus:outline-none focus:border-emerald-400"
              />
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => handleSaveThreshold()}
                className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-bold transition-all cursor-pointer disabled:opacity-50"
              >
                Simpan Threshold
              </button>

              <div className="flex flex-wrap items-center gap-1.5 ml-auto">
                <span className="text-[10px] font-mono uppercase text-on-surface-variant mr-1">Preset:</span>
                {[4.5, 5.5, 6.0, 8.0, 12.0].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => handleSaveThreshold(preset)}
                    className={`px-2.5 py-1.5 rounded-lg font-mono text-[11px] font-bold border transition-all cursor-pointer ${
                      Math.abs(thresholdCm - preset) < 0.05
                        ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                        : 'bg-background border-surface-variant text-on-surface-variant hover:text-on-surface'
                    }`}
                  >
                    {preset} cm
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Bagian Utama: 4 Kartu Jarak Real-Time Sensor HC-SR04 + Uji LED MKH */}
        <div>
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-lg font-bold text-on-surface flex items-center gap-2">
              <span className="material-symbols-outlined text-emerald-400">straighten</span>
              <span>Jarak Real-Time 4 Sensor HC-SR04 &amp; Status LED MKH</span>
            </h2>
            <span className="text-xs font-mono text-on-surface-variant">
              Garis kuning pada bar = batas threshold ({thresholdCm.toFixed(1)} cm)
            </span>
          </div>

          {isLoading ? (
            <div className="bg-surface border border-surface-variant rounded-2xl p-8 text-center text-sm text-on-surface-variant">
              Memuat data telemetri sensor HC-SR04...
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {slots.map((slot) => {
                const jarak = Number(slot.jarakCm ?? -1);
                const validDist = slot.usStatus === 'OK' && jarak > 0;
                const terdeteksi = validDist && jarak <= thresholdCm;
                const barPct = validDist ? Math.min(100, Math.max(2, (jarak / MAX_BAR_CM) * 100)) : 100;
                const targetLed = slot.led || 'OFF';
                const hwLed = slot.ledHardware || targetLed;
                const ledMismatch = targetLed !== hwLed;
                const ledMeta = LED_META[targetLed] || LED_META.OFF;
                const isMotor = slot.jenis === 'MOTOR';

                return (
                  <div
                    key={slot.idSlot}
                    className={`bg-surface rounded-2xl p-5 border transition-all flex flex-col gap-4 ${
                      slot.anomali
                        ? 'border-rose-500/70 shadow-[0_0_24px_rgba(244,63,94,0.15)]'
                        : terdeteksi
                          ? 'border-emerald-500/50'
                          : 'border-surface-variant'
                    }`}
                  >
                    {/* Baris atas: identitas sensor fisik, kode slot DB, dan jenis kendaraan */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div
                          className={`w-11 h-11 rounded-xl flex items-center justify-center border ${
                            isMotor
                              ? 'bg-sky-500/15 border-sky-400/30 text-sky-300'
                              : 'bg-emerald-500/15 border-emerald-400/30 text-emerald-300'
                          }`}
                        >
                          <span className="material-symbols-outlined text-[24px]">
                            {isMotor ? 'two_wheeler' : 'directions_car'}
                          </span>
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-lg font-extrabold text-on-surface font-mono">
                              {slot.idSlot}
                            </span>
                            <span className="px-2 py-0.5 rounded-md bg-background border border-surface-variant text-[10px] font-mono font-bold text-on-surface-variant">
                              US{slot.index} / LED{slot.index}
                            </span>
                          </div>
                          <div className="text-xs text-on-surface-variant">
                            Slot {isMotor ? 'Motor' : 'Mobil'} • DB:{' '}
                            <strong className="text-on-surface">{slot.statusSlot}</strong>
                          </div>
                        </div>
                      </div>

                      {/* Badge deteksi objek real-time berdasarkan jarak vs threshold */}
                      <span
                        className={`px-2.5 py-1 rounded-full text-[11px] font-mono font-bold border ${
                          terdeteksi
                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-400/40'
                            : 'bg-background text-on-surface-variant border-surface-variant'
                        }`}
                      >
                        {terdeteksi ? 'OBJEK TERDETEKSI' : 'SLOT KOSONG'}
                      </span>
                    </div>

                    {/* Angka jarak besar & progress bar dengan penanda garis threshold */}
                    <div className="bg-background/70 rounded-xl p-4 border border-surface-variant/70 flex flex-col gap-2.5">
                      <div className="flex items-baseline justify-between">
                        <div className="flex items-baseline gap-1.5">
                          <span
                            className={`text-4xl font-extrabold font-mono tracking-tight ${
                              terdeteksi ? 'text-emerald-400' : 'text-on-surface'
                            }`}
                          >
                            {validDist ? jarak.toFixed(1) : '--'}
                          </span>
                          <span className="text-sm font-mono text-on-surface-variant">cm</span>
                        </div>
                        <span className="text-[11px] font-mono text-on-surface-variant">
                          Status Sensor: <strong className="text-on-surface">{slot.usStatus || '-'}</strong>
                        </span>
                      </div>

                      {/* Bar visual jarak 0..20 cm + garis vertikal threshold kuning */}
                      <div className="relative h-4 w-full rounded-full bg-slate-800/90 overflow-hidden border border-white/10">
                        <div
                          className={`h-full transition-all duration-300 ${
                            terdeteksi
                              ? 'bg-gradient-to-r from-emerald-500 to-teal-400'
                              : 'bg-gradient-to-r from-slate-500 to-slate-400'
                          }`}
                          style={{ width: `${barPct}%` }}
                        />
                        {/* Garis vertikal penanda threshold */}
                        <div
                          className="absolute top-0 bottom-0 w-[3px] bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,1)] z-10"
                          style={{ left: `${thresholdPct}%` }}
                          title={`Threshold ${thresholdCm} cm`}
                        />
                      </div>

                      <div className="flex justify-between text-[10px] font-mono text-on-surface-variant">
                        <span>0 cm (Dekat / Terisi)</span>
                        <span className="text-amber-400 font-bold">Batas: {thresholdCm.toFixed(1)} cm</span>
                        <span>{MAX_BAR_CM}+ cm (Kosong)</span>
                      </div>
                    </div>

                    {/* Indikator Status LED Target DB vs Aktual Hardware ESP32 */}
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className={`px-3 py-1.5 rounded-xl border flex items-center gap-2 font-mono font-bold ${ledMeta.badge}`}>
                        <span className={`w-2.5 h-2.5 rounded-full ${ledMeta.dot}`} />
                        <span>Target DB: {ledMeta.label}</span>
                      </div>

                      <div
                        className={`px-2.5 py-1.5 rounded-xl border font-mono text-[11px] ${
                          ledMismatch
                            ? 'bg-amber-500/15 border-amber-400/40 text-amber-300 font-bold'
                            : 'bg-background border-surface-variant text-on-surface-variant'
                        }`}
                      >
                        ESP32 Aktual: <strong>{hwLed}</strong>
                      </div>
                    </div>

                    {/* Tombol Uji Langsung 4 Warna LED MKH (langsung kirim MQTT ke 74HC595N) */}
                    <div className="pt-2 border-t border-surface-variant/60 flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] font-mono uppercase text-on-surface-variant mr-1">
                        Tes Lampu Fisik:
                      </span>
                      {[
                        { key: 'OFF', label: 'OFF', cls: 'hover:bg-slate-600/30 text-slate-300 border-slate-500/40' },
                        { key: 'KUNING', label: 'Kuning', cls: 'hover:bg-amber-500/25 text-amber-300 border-amber-400/40' },
                        { key: 'HIJAU', label: 'Hijau', cls: 'hover:bg-emerald-500/25 text-emerald-300 border-emerald-400/40' },
                        { key: 'MERAH_KEDIP', label: 'Merah Kedip', cls: 'hover:bg-rose-500/25 text-rose-300 border-rose-400/40' },
                      ].map((btn) => (
                        <button
                          key={btn.key}
                          type="button"
                          disabled={busyAction !== null}
                          onClick={() => handleTestLed(slot.index, btn.key)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-bold border bg-background/60 transition-all cursor-pointer disabled:opacity-50 ${btn.cls}`}
                        >
                          {btn.label}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Bagian Bawah: Status & Kontrol Uji 4 Gerbang Servo + OLED */}
        <div>
          <h2 className="text-lg font-bold text-on-surface flex items-center gap-2 mb-3">
            <span className="material-symbols-outlined text-sky-400">door_sliding</span>
            <span>Status &amp; Uji 4 Servo Gerbang + Layar OLED</span>
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            {gates.map((gate) => (
              <div
                key={gate.index}
                className="bg-surface border border-surface-variant rounded-2xl p-4 flex flex-col justify-between gap-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-bold text-on-surface font-mono">
                      Gate {gate.index} • {gate.idKamera}
                    </div>
                    <div className="text-[11px] text-on-surface-variant">
                      {gate.arah} {gate.jenis} • Sudut: <strong className="font-mono">{gate.servoDeg}°</strong>
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold border ${
                      gate.terbuka
                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-400/40'
                        : 'bg-background text-on-surface-variant border-surface-variant'
                    }`}
                  >
                    {gate.terbuka ? 'TERBUKA' : 'TERTUTUP'}
                  </span>
                </div>

                {/* Pratinjau teks OLED gerbang */}
                <div className="bg-slate-950 border border-slate-700/80 rounded-xl p-2.5 font-mono text-[11px] text-cyan-300 leading-relaxed min-h-[54px] flex flex-col justify-center">
                  {(gate.oledText || 'STANDBY').split('|').map((line, idx) => (
                    <div key={idx} className="truncate">
                      {line}
                    </div>
                  ))}
                </div>

                {/* Tombol uji buka/tutup servo */}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => handleTestServo(gate.index, 'BUKA')}
                    className="py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/40 text-emerald-300 text-xs font-bold cursor-pointer transition-all disabled:opacity-50"
                  >
                    Buka (5s)
                  </button>
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => handleTestServo(gate.index, 'TUTUP')}
                    className="py-1.5 rounded-lg bg-background hover:bg-surface-variant border border-surface-variant text-on-surface-variant hover:text-on-surface text-xs font-bold cursor-pointer transition-all disabled:opacity-50"
                  >
                    Tutup
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </AppLayout>
  );
}
