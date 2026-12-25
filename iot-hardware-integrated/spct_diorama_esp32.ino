/*
 * =========================================================================
 * FIRMWARE FIKS ESP32 DIORAMA 4 SLOT — ARSITEKTUR PUB/SUB MQTT (SPCT AIOT)
 * =========================================================================
 * Integrasi Penuh Sistem Parkir Cerdas Terintegrasi AIoT (SPCT AIoT)
 *
 * Arsitektur Publish / Subscribe (MQTT):
 *   1. PUBLISH  -> esp32/parkir/proyek4/event     (Instan, QoS 1)
 *      - {"event":"BTN_PRESS","gate":1..4}  : Trigger ALPR Kiosk Masuk/Keluar
 *      - {"event":"ESP_ONLINE","ip":"..."}  : Minta sinkronisasi LED & OLED
 *   2. PUBLISH  -> esp32/parkir/proyek4/telemetry (Periodik tiap 500 ms)
 *      - Jarak 4x HC-SR04 (deteksi objek & anomali < 6.0 cm di backend),
 *        status 4 LED MKH, sudut 4 servo, dan status 4 push button.
 *   3. SUBSCRIBE <- esp32/parkir/proyek4/cmd      (Perintah dari Spring Boot)
 *      - Buka/tutup cepat servo gerbang terkait + auto-close 5 detik
 *      - Update warna LED MKH (OFF / KUNING / HIJAU / MERAH_KEDIP)
 *      - Update teks 3 baris dinamis pada 4 layar OLED SSD1306
 *
 * Pemetaan 4 Slot Fisik Terkalibrasi (Mode IOT_DIORAMA):
 *   - Slot 1 (us1, LED 1) -> M1-02 (MOTOR 2) [Auto-Full M1-03..M3-16]
 *   - Slot 2 (us2, LED 2) -> M1-01 (MOTOR 1)
 *   - Slot 3 (us3, LED 3) -> B1-02 (MOBIL 2) [Auto-Full B1-03..B3-16]
 *   - Slot 4 (us4, LED 4) -> B1-01 (MOBIL 1)
 *
 * Pemetaan 4 Gerbang Fisik (Push Button + Servo + OLED Kanal 0..3):
 *   - Gate 1 -> PG-IN-MOB  (Masuk Mobil)  : BTN GPIO 2,  SERVO GPIO 25, OLED Ch 0
 *   - Gate 2 -> PG-IN-MOT  (Masuk Motor)  : BTN GPIO 16, SERVO GPIO 13, OLED Ch 1
 *   - Gate 3 -> PG-OUT-MOB (Keluar Mobil) : BTN GPIO 32, SERVO GPIO 27, OLED Ch 2
 *   - Gate 4 -> PG-OUT-MOT (Keluar Motor) : BTN GPIO 4,  SERVO GPIO 14, OLED Ch 3
 *
 * Konvensi LED MKH (Selaras Monitoring Slot Aplikasi):
 *   - OFF         : Slot KOSONG (jarak >= 6 cm, belum dipesan & belum terisi)
 *   - KUNING      : Slot DIPESAN (alokasi masuk berhasil, menunggu kendaraan tiba)
 *   - HIJAU       : Slot TERISI valid (kendaraan tiba < 6 cm di slot pesanan)
 *   - MERAH_KEDIP : ANOMALI parkir (jarak < 6 cm di slot KOSONG / gangguan sensor)
 * =========================================================================
 */

#include <WiFi.h>              // Pustaka koneksi Wi-Fi untuk modul ESP32
#include <PubSubClient.h>      // Pustaka klien MQTT untuk publikasi dan langganan topik
#include <ESP32Servo.h>        // Pustaka kontrol motor servo PWM khusus ESP32
#include <Wire.h>              // Pustaka komunikasi bus I2C untuk TCA9548A dan OLED
#include <Adafruit_GFX.h>      // Pustaka grafis dasar untuk layar OLED
#include <Adafruit_SSD1306.h>  // Pustaka driver layar OLED SSD1306 128x64

// =========================================================================
// 1. KONFIGURASI WIFI & BROKER MQTT LOKAL (SESUAIKAN DENGAN JARINGAN AKTIF)
// =========================================================================
const char* WIFI_SSID   = "Kost Pandawa";        // Nama jaringan Wi-Fi lokal diorama
const char* WIFI_PASS   = "KostPandawa4";        // Kata sandi jaringan Wi-Fi lokal

const char* MQTT_BROKER = "192.168.100.17";      // Alamat IP Wi-Fi PC broker Mosquitto lokal
const int   MQTT_PORT   = 1883;                  // Port standar protokol MQTT
const char* BASE_TOPIC  = "esp32/parkir/proyek4"; // Prefix topik dasar MQTT diorama

// Topik komunikasi dua arah antara ESP32 dan Backend Spring Boot
String topicTelemetry = String(BASE_TOPIC) + "/telemetry"; // Publish data sensor tiap 500ms
String topicEvent     = String(BASE_TOPIC) + "/event";     // Publish event tombol instan ke backend
String topicCmd       = String(BASE_TOPIC) + "/cmd";       // Subscribe perintah servo/LED/OLED dari backend

WiFiClient espClient;       // Klien soket TCP Wi-Fi
PubSubClient mqtt(espClient); // Objek klien MQTT berbasis WiFiClient

// =========================================================================
// 2. PIN 4 SENSOR HC-SR04 (TRIG & ECHO TERPISAH PENUH)
// =========================================================================
const int TRIG_PIN[4] = {5, 19, 26, 33};  // Pin Trigger HC-SR04 untuk Slot 1..4
const int ECHO_PIN[4] = {18, 21, 34, 35}; // Pin Echo HC-SR04 untuk Slot 1..4

// Struktur data hasil pembacaan jarak satu sensor ultrasonik
struct HasilSensor {
  long durasiUs;      // Durasi pulsa pantulan gema dalam mikrodetik
  float jarakCm;      // Jarak objek terhitung dalam sentimeter
  const char* status; // Status pembacaan ("OK", "TIMEOUT", "DI LUAR JANGKAUAN", "INIT")
};

HasilSensor dataUS[4];                      // Array hasil pengukuran 4 sensor HC-SR04
int indeksSensorGiliran = 0;                // Indeks sensor yang dipindai bergiliran agar bebas interferensi
unsigned long waktuSebelumnyaSensor = 0;    // Timestamp pembacaan sensor terakhir (ms)
const unsigned long INTERVAL_SCAN_MS = 100; // Interval jeda antar sensor (100ms)

// =========================================================================
// 3. PIN 4 SERVO 180° (SUDUT FIKS) & 4 PUSH BUTTON (INPUT_PULLUP)
// =========================================================================
const int PIN_SERVO[4] = {25, 13, 27, 14}; // Pin servo: Masuk Mobil, Masuk Motor, Keluar Mobil, Keluar Motor
const int PIN_BTN[4]   = {2, 16, 32, 4};   // Pin tombol INPUT_PULLUP: 2, 16 (RX2), 32, 4

// Konfigurasi sudut fiks palang servo untuk ke-4 gerbang (dikalibrasi sesuai posisi fisik mekanik diorama)
const int SUDUT_TURUN[4] = {180, 180, 0,  0};  // Posisi palang TERTUTUP (mendatar)
const int SUDUT_NAIK[4]  = {90,  90,  90, 90}; // Posisi palang TERBUKA (ke atas)

// Gerak servo ultra-responsif (~54 ms untuk 90 derajat, menyerupai palang parkir otomatis sungguhan)
const unsigned long INTERVAL_GERAK_SERVO_MS = 6;  // Jeda per langkah gerak servo (6 ms)
const int LANGKAH_DERAJAT = 10;                   // Besar kenaikan/penurunan sudut per langkah (10 derajat)

// Label tampilan gerbang untuk ke-4 layar OLED dan log Serial
const char* NAMA_GERBANG[4] = {
  "MASUK MOBIL",  // Gate 1 -> PG-IN-MOB
  "MASUK MOTOR",  // Gate 2 -> PG-IN-MOT
  "KELUAR MOBIL", // Gate 3 -> PG-OUT-MOB
  "KELUAR MOTOR"  // Gate 4 -> PG-OUT-MOT
};

Servo servos[4];                                    // Array 4 objek penggerak servo
bool gerbangTerbuka[4]            = {false, false, false, false}; // Status buka/tutup tiap palang
bool servoMenungguResetOled[4]    = {false, false, false, false}; // Penanda reset OLED ke tampilan awal begitu palang selesai menutup
int sudutSekarang[4]              = {180, 180, 0, 0};             // Posisi sudut aktual servo saat ini
int sudutTarget[4]                = {180, 180, 0, 0};             // Posisi sudut target yang dituju servo
unsigned long waktuGerakServo     = 0;                            // Timestamp langkah gerak servo terakhir
unsigned long waktuTutupOtomatis[4] = {0, 0, 0, 0};               // Jadwal auto-close non-blocking per gerbang

bool statusBtn[4]                 = {false, false, false, false}; // Status tombol terkonfirmasi (setelah debounce)
bool lastRawBtn[4]                = {HIGH, HIGH, HIGH, HIGH};     // Pembacaan mentah tombol pada iterasi sebelumnya
unsigned long lastDebounceMs[4]   = {0, 0, 0, 0};                 // Timestamp perubahan bacaan tombol terakhir
unsigned long lastBtnEventMs[4]   = {0, 0, 0, 0};                 // Timestamp pengiriman event BTN_PRESS terakhir (anti double-trigger)
unsigned long waktuMulaiTekan[4]  = {0, 0, 0, 0};                 // Timestamp saat tombol mulai ditekan (deteksi long-press)
bool overrideTerkirim[4]          = {false, false, false, false}; // Flag agar long-press darurat hanya terpicu sekali
const unsigned long DEBOUNCE_DELAY = 50;                          // Waktu debounce tombol (50 ms)
const unsigned long COOLDOWN_BTN_MQTT_MS = 1500;                  // Jeda minimal antar trigger ALPR per gerbang (1,5 detik)
const unsigned long LONG_PRESS_OVERRIDE_MS = 3000;                // Tahan tombol >= 3 detik untuk override manual darurat

// =========================================================================
// 4. MULTIPLEXER I2C TCA9548A (0x70) + 4 LAYAR OLED SSD1306 (0x3C)
// =========================================================================
#define I2C_SDA_PIN    23   // Pin 23 ESP32 -> SDA TCA9548A
#define I2C_SCL_PIN    22   // Pin 22 ESP32 -> SCL TCA9548A
#define TCA9548A_ADDR  0x70 // Alamat I2C Multiplexer TCA9548A
#define OLED_ADDR      0x3C // Alamat I2C Layar OLED SSD1306
#define SCREEN_WIDTH   128  // Lebar resolusi layar OLED dalam piksel
#define SCREEN_HEIGHT  64   // Tinggi resolusi layar OLED dalam piksel

Adafruit_SSD1306 oled(SCREEN_WIDTH, SCREEN_HEIGHT, &Wire, -1); // Objek layar OLED bersama via multiplexer
bool oledSiap[4]           = {false, false, false, false};     // Status kesiapan inisialisasi masing-masing OLED
bool oledPerluUpdate[4]    = {true, true, true, true};         // Flag penanda layar OLED perlu digambar ulang
bool oledPakaiKustom[4]    = {false, false, false, false};     // Flag apakah OLED menampilkan pesan dinamis dari MQTT
bool oledModeQr[4]         = {false, false, false, false};     // Flag apakah OLED sedang menampilkan QR Code QRIS pembayaran
int  oledQrSize[4]         = {0, 0, 0, 0};                     // Ukuran sisi matriks QR Code (misal 25 atau 29 modul)
String oledQrHex[4]        = {"", "", "", ""};                 // Data bit-packed heksadesimal matriks QR Code dari backend
String oledLine1[4]        = {"", "", "", ""};                 // Teks baris 1 dinamis (plat / PARKIR PENUH / status)
String oledLine2[4]        = {"", "", "", ""};                 // Teks baris 2 dinamis (slot tujuan / tarif)
String oledLine3[4]        = {"", "", "", ""};                 // Teks baris 3 dinamis (instruksi singkat)

// =========================================================================
// 5. 2x IC SHIFT REGISTER SN74HC595N (SERI) UNTUK 12 LED MKH
// =========================================================================
const int PIN_SR_DATA  = 15; // Pin 15       -> DS (Pin 14 IC #1)
const int PIN_SR_CLOCK = 17; // Pin 17 (TX2) -> SHCP (Pin 11 IC #1 & IC #2)
const int PIN_SR_LATCH = 12; // Pin 12       -> STCP (Pin 12 IC #1 & IC #2) - CABUT SAAT UPLOAD!

// Pemetaan bit output (0..7 = IC #1 Q0..Q7, 8..11 = IC #2 Q0..Q3) — identik dengan kode iot.txt
const uint8_t BIT_MERAH[4]  = {9,  6, 3, 0}; // Bit LED Merah untuk Slot 1..4
const uint8_t BIT_KUNING[4] = {10, 7, 4, 1}; // Bit LED Kuning untuk Slot 1..4
const uint8_t BIT_HIJAU[4]  = {11, 8, 5, 2}; // Bit LED Hijau untuk Slot 1..4

// Status awal semua 4 slot adalah OFF (KOSONG / belum dipesan & belum terisi)
String statusMkhSlot[4] = {"OFF", "OFF", "OFF", "OFF"};
int jumlahSlotKosong = 4; // Counter jumlah slot kosong pada diorama (0..4)

unsigned long waktuKedipMerah = 0;  // Timestamp kedipan LED merah anomali
bool stateKedipMerah = false;       // Status nyala/mati saat ini untuk mode MERAH_KEDIP
uint16_t lastShiftMask = 0xFFFF;    // Cache bitmask terakhir agar hanya mengirim saat ada perubahan

unsigned long waktuSebelumnyaMqtt = 0;    // Timestamp publikasi telemetri MQTT terakhir
const unsigned long INTERVAL_MQTT = 500;  // Interval kirim telemetri MQTT (500 ms)
unsigned long waktuCekKoneksi = 0;        // Timestamp pemeriksaan ulang koneksi Wi-Fi/MQTT
bool wifiSudahTersambung = false;         // Flag status keterhubungan Wi-Fi
bool mqttSebelumnyaTersambung = false;    // Flag perubahan status MQTT untuk refresh indikator OLED

// =========================================================================
// FUNGSI HELPER PARSING JSON RINGAN (TAHAN SPASI SETELAH TITIK DUA)
// =========================================================================

// Method ekstrakJsonString untuk mengambil nilai string dari pasangan "key":"value" pada payload JSON
String ekstrakJsonString(const String& json, const String& key) {
  String pola = "\"" + key + "\"";
  int idxKey = json.indexOf(pola);
  if (idxKey < 0) return "";

  int idxColon = json.indexOf(':', idxKey + pola.length());
  if (idxColon < 0) return "";

  // Lewati spasi opsional di antara ':' dan tanda kutip pembuka
  int pos = idxColon + 1;
  while (pos < (int)json.length() && (json.charAt(pos) == ' ' || json.charAt(pos) == '\t')) {
    pos++;
  }
  if (pos >= (int)json.length() || json.charAt(pos) != '"') return "";

  int q1 = pos;
  int q2 = json.indexOf('"', q1 + 1);
  if (q2 <= q1) return "";

  return json.substring(q1 + 1, q2);
}

// Method ekstrakJsonInt untuk mengambil nilai bilangan bulat dari pasangan "key":123 pada payload JSON
int ekstrakJsonInt(const String& json, const String& key, int nilaiDefault) {
  String pola = "\"" + key + "\"";
  int idxKey = json.indexOf(pola);
  if (idxKey < 0) return nilaiDefault;

  int idxColon = json.indexOf(':', idxKey + pola.length());
  if (idxColon < 0) return nilaiDefault;

  // Lewati spasi opsional sebelum angka
  int pos = idxColon + 1;
  while (pos < (int)json.length() && (json.charAt(pos) == ' ' || json.charAt(pos) == '\t')) {
    pos++;
  }
  if (pos >= (int)json.length()) return nilaiDefault;

  // Pastikan karakter awal adalah tanda minus atau digit angka
  char c = json.charAt(pos);
  if (c != '-' && (c < '0' || c > '9')) return nilaiDefault;

  return json.substring(pos).toInt();
}

// Method punyaJsonKey untuk mengecek keberadaan suatu kunci JSON secara aman
bool punyaJsonKey(const String& json, const String& key) {
  return json.indexOf("\"" + key + "\"") >= 0;
}

// =========================================================================
// FUNGSI MULTIPLEXER TCA9548A & TAMPILAN 4 OLED DINAMIS
// =========================================================================

// Method pilihKanalOLED untuk memilih kanal I2C (0..3) pada multiplexer TCA9548A
void pilihKanalOLED(uint8_t kanal) {
  if (kanal > 7) return;
  Wire.beginTransmission(TCA9548A_ADDR);
  Wire.write(1 << kanal);
  Wire.endTransmission();
}

// Method hexNibble untuk mengonversi satu karakter heksadesimal (0-9, A-F) menjadi nilai 4-bit (0..15)
uint8_t hexNibble(char c) {
  if (c >= '0' && c <= '9') return (uint8_t)(c - '0');
  if (c >= 'A' && c <= 'F') return (uint8_t)(c - 'A' + 10);
  if (c >= 'a' && c <= 'f') return (uint8_t)(c - 'a' + 10);
  return 0;
}

// Method setPesanOled untuk menetapkan teks dinamis 3 baris pada layar OLED gerbang tertentu
void setPesanOled(int idx, const String& l1, const String& l2, const String& l3) {
  if (idx < 0 || idx > 3) return;

  // Keluar dari mode QRIS setiap kali pesan teks standar dikirim
  oledModeQr[idx] = false;
  oledQrSize[idx] = 0;
  oledQrHex[idx]  = "";

  // Jika seluruh baris dikosongkan, kembalikan layar ke tampilan default status palang
  if (l1.length() == 0 && l2.length() == 0 && l3.length() == 0) {
    oledPakaiKustom[idx] = false;
    oledLine1[idx] = "";
    oledLine2[idx] = "";
    oledLine3[idx] = "";
  } else {
    oledPakaiKustom[idx] = true;
    oledLine1[idx] = l1;
    oledLine2[idx] = l2;
    oledLine3[idx] = l3;
  }
  oledPerluUpdate[idx] = true;
}

// Method setQrOled untuk menampilkan QR Code QRIS pembayaran beserta info plat & nominal pada layar OLED gerbang keluar
void setQrOled(int idx, int qrSize, const String& qrHex, const String& l1, const String& l2, const String& l3) {
  if (idx < 0 || idx > 3) return;
  if (qrSize < 21 || qrSize > 58 || qrHex.length() == 0) {
    setPesanOled(idx, l1, l2, l3);
    return;
  }

  oledModeQr[idx]      = true;
  oledPakaiKustom[idx] = true;
  oledQrSize[idx]      = qrSize;
  oledQrHex[idx]       = qrHex;
  oledLine1[idx]       = l1;
  oledLine2[idx]       = l2;
  oledLine3[idx]       = l3;
  oledPerluUpdate[idx] = true;
}

// Method setOledTampilanAwal untuk mengembalikan layar OLED ke tampilan standby awal setelah palang tertutup
void setOledTampilanAwal(int idx) {
  if (idx < 0 || idx > 3) return;
  if (idx == 2 || idx == 3) {
    setPesanOled(idx, "Sampai Jumpa", "Hati-hati dijalan", "SPCT AIoT");
  } else {
    setPesanOled(idx, "Selamat Datang", "SPCT AIoT", "SIAP DIGUNAKAN");
  }
}

// Method renderOledGerbang untuk menggambar tampilan status atau QR Code QRIS pada salah satu layar OLED SSD1306
void renderOledGerbang(int idx) {
  if (idx < 0 || idx > 3 || !oledSiap[idx]) return;

  pilihKanalOLED(idx);
  bool terbuka = gerbangTerbuka[idx];

  oled.clearDisplay();
  oled.setTextColor(SSD1306_WHITE);

  // Mode khusus Payment Gateway QRIS: sisi kiri QR Code berlatar putih (quiet zone), sisi kanan info plat & tarif
  if (oledModeQr[idx] && oledQrSize[idx] > 0 && oledQrHex[idx].length() > 0) {
    int qrSize = oledQrSize[idx];
    // Gunakan skala 2x2 piksel per modul untuk QR <= 29x29 agar sangat tajam & mudah dipindai kamera HP
    int scale = (qrSize <= 29) ? 2 : 1;
    int qrPx = qrSize * scale;
    int quiet = (qrPx + 6 <= SCREEN_HEIGHT) ? 3 : ((qrPx + 4 <= SCREEN_HEIGHT) ? 2 : 1);
    int boxSize = min(SCREEN_HEIGHT, qrPx + (quiet * 2));
    int boxX = 0;
    int boxY = max(0, (SCREEN_HEIGHT - boxSize) / 2);

    // Menggambar latar putih (quiet zone) untuk kontras tinggi pembacaan QR Code
    oled.fillRect(boxX, boxY, boxSize, boxSize, SSD1306_WHITE);

    // Menggambar tiap modul gelap QR Code dari data heksadesimal bit-packed row-major
    const String& hex = oledQrHex[idx];
    int hexLen = hex.length();
    for (int y = 0; y < qrSize; y++) {
      for (int x = 0; x < qrSize; x++) {
        int bitIdx = (y * qrSize) + x;
        int byteIdx = bitIdx >> 3;
        int hexPos = byteIdx << 1;
        if (hexPos + 1 >= hexLen) continue;
        uint8_t b = (hexNibble(hex.charAt(hexPos)) << 4) | hexNibble(hex.charAt(hexPos + 1));
        int bitPos = 7 - (bitIdx & 7);
        if ((b >> bitPos) & 1) {
          oled.fillRect(boxX + quiet + (x * scale), boxY + quiet + (y * scale), scale, scale, SSD1306_BLACK);
        }
      }
    }

    // Panel informasi transaksi pada sisi kanan layar OLED (mulai dari kanan bingkai QR hingga piksel 127)
    int infoX = boxX + boxSize + 4;
    if (infoX < 120) {
      int maxChars = max(1, (SCREEN_WIDTH - infoX) / 6);
      oled.setTextSize(1);
      oled.setCursor(infoX, 1);
      oled.print("QRIS");
      oled.setCursor(121, 1);
      oled.print(mqtt.connected() ? "M" : "X");
      oled.drawLine(infoX, 11, 127, 11, SSD1306_WHITE);

      // Baris 1: Nomor plat kendaraan
      oled.setCursor(infoX, 16);
      oled.print(oledLine1[idx].substring(0, maxChars));

      // Baris 2: Nominal tarif parkir
      oled.setCursor(infoX, 32);
      oled.print(oledLine2[idx].substring(0, maxChars));

      // Baris 3: Instruksi singkat pemindaian QRIS
      oled.setCursor(infoX, 48);
      oled.print(oledLine3[idx].substring(0, maxChars));
    }

    oled.display();
    return;
  }

  // Header baris atas: nama gerbang + indikator singkat status MQTT ("M" = Online, "X" = Offline)
  oled.setTextSize(1);
  oled.setCursor(0, 0);
  oled.print(NAMA_GERBANG[idx]);
  oled.setCursor(116, 0);
  oled.print(mqtt.connected() ? "M" : "X");
  oled.drawLine(0, 11, 127, 11, SSD1306_WHITE);

  if (oledPakaiKustom[idx]) {
    // Gunakan ukuran font 2 jika line1 pendek (<= 10 huruf), atau ukuran 1 agar muat penuh 128px
    if (oledLine1[idx].length() <= 10) {
      oled.setTextSize(2);
      oled.setCursor(0, 16);
      oled.println(oledLine1[idx]);
    } else {
      oled.setTextSize(1);
      oled.setCursor(0, 18);
      oled.println(oledLine1[idx]);
    }

    // Baris 2: informasi slot tujuan / nominal tarif / kapasitas
    oled.setTextSize(1);
    oled.setCursor(0, 38);
    oled.println(oledLine2[idx]);

    // Baris 3: instruksi tambahan atau status palang
    oled.setCursor(0, 52);
    oled.println(oledLine3[idx]);
  } else {
    // Tampilan bawaan ketika tidak ada pesan kustom aktif dari server
    oled.setTextSize(2);
    oled.setCursor(0, 18);
    oled.println(terbuka ? "TERBUKA" : "TERTUTUP");

    oled.setTextSize(1);
    oled.setCursor(0, 42);
    oled.print("Slot Kosong: ");
    oled.print(jumlahSlotKosong);
    oled.println(" / 4");

    oled.setCursor(0, 54);
    oled.print("Sudut Servo: ");
    oled.print(sudutTarget[idx]);
    oled.print(" deg");
  }

  oled.display();
}

// =========================================================================
// FUNGSI 2x IC SN74HC595N (12 LED MKH) — SESUAI KONVENSI TIM SPCT AIOT
// =========================================================================

// Method kirimKe74HC595 untuk menggeser bitmask 16-bit ke 2 buah IC SN74HC595N seri
void kirimKe74HC595(uint16_t mask16) {
  if (mask16 == lastShiftMask) return;
  lastShiftMask = mask16;

  digitalWrite(PIN_SR_LATCH, LOW);
  shiftOut(PIN_SR_DATA, PIN_SR_CLOCK, MSBFIRST, (mask16 >> 8) & 0xFF); // IC #2 (Q0..Q3)
  shiftOut(PIN_SR_DATA, PIN_SR_CLOCK, MSBFIRST, mask16 & 0xFF);        // IC #1 (Q0..Q7)
  digitalWrite(PIN_SR_LATCH, HIGH);
}

// Method updateOutputMkhDariDashboard untuk memetakan status 4 slot ke bitmask 12 LED MKH
void updateOutputMkhDariDashboard() {
  unsigned long sekarang = millis();
  // Interval kedip cepat 200ms untuk indikator ANOMALI (MERAH_KEDIP)
  if (sekarang - waktuKedipMerah >= 200) {
    waktuKedipMerah = sekarang;
    stateKedipMerah = !stateKedipMerah;
  }

  uint16_t mask = 0;
  int hitungKosong = 0;

  // Pemetaan mutlak: OFF=Kosong, KUNING=Dipesan, HIJAU=Terisi valid, MERAH_KEDIP=Anomali
  for (int slot = 0; slot < 4; slot++) {
    uint8_t bitMerah  = BIT_MERAH[slot];
    uint8_t bitKuning = BIT_KUNING[slot];
    uint8_t bitHijau  = BIT_HIJAU[slot];

    if (statusMkhSlot[slot] == "ALL_HIGH") {
      mask |= (1 << bitMerah) | (1 << bitKuning) | (1 << bitHijau);
    } else if (statusMkhSlot[slot] == "MERAH") {
      mask |= (1 << bitMerah);
    } else if (statusMkhSlot[slot] == "MERAH_KEDIP") {
      if (stateKedipMerah) mask |= (1 << bitMerah);
    } else if (statusMkhSlot[slot] == "HIJAU") {
      mask |= (1 << bitHijau);
    } else if (statusMkhSlot[slot] == "KUNING") {
      mask |= (1 << bitKuning);
    } else {
      // Status "OFF" atau tidak dikenali: seluruh 3 LED pada slot tersebut mati (KOSONG)
      hitungKosong++;
    }
  }

  // Jika jumlah slot kosong berubah, jadwalkan pembaruan tampilan 4 layar OLED
  if (hitungKosong != jumlahSlotKosong) {
    jumlahSlotKosong = hitungKosong;
    for (int i = 0; i < 4; i++) {
      if (!oledPakaiKustom[i]) oledPerluUpdate[i] = true;
    }
  }

  kirimKe74HC595(mask);
}

// =========================================================================
// FUNGSI KONTROL 4 SERVO 180° (SUDUT FIKS + AUTO-CLOSE) & 4 PUSH BUTTON
// =========================================================================

// Method setStatusGerbang untuk membuka atau menutup palang servo dengan dukungan auto-close non-blocking
void setStatusGerbang(int idx, bool buka, unsigned long autoCloseMs = 0) {
  if (idx < 0 || idx > 3) return;

  // constrain() memastikan nilai -90 pada SUDUT_NAIK otomatis dikonversi menjadi 0 deg
  int targetBaru = constrain(buka ? SUDUT_NAIK[idx] : SUDUT_TURUN[idx], 0, 180);
  bool sebelumnyaTerbuka = gerbangTerbuka[idx];

  // Atur jadwal penutupan otomatis jika gerbang dibuka dengan parameter autoCloseMs > 0
  if (buka && autoCloseMs > 0) {
    waktuTutupOtomatis[idx] = millis() + autoCloseMs;
    servoMenungguResetOled[idx] = false;
  } else if (buka) {
    servoMenungguResetOled[idx] = false;
  } else {
    waktuTutupOtomatis[idx] = 0;
    // Tandai agar OLED kembali ke tampilan awal begitu palang selesai menutup penuh
    if (sebelumnyaTerbuka) {
      servoMenungguResetOled[idx] = true;
    }
  }

  if (gerbangTerbuka[idx] == buka && sudutTarget[idx] == targetBaru) return;

  gerbangTerbuka[idx]  = buka;
  sudutTarget[idx]     = targetBaru;
  oledPerluUpdate[idx] = true;

  // Langsung dorong langkah pertama seketika agar respon palang terasa instan saat perintah MQTT tiba
  if (sudutSekarang[idx] < sudutTarget[idx]) {
    sudutSekarang[idx] = min(sudutSekarang[idx] + LANGKAH_DERAJAT, sudutTarget[idx]);
    servos[idx].write(sudutSekarang[idx]);
  } else if (sudutSekarang[idx] > sudutTarget[idx]) {
    sudutSekarang[idx] = max(sudutSekarang[idx] - LANGKAH_DERAJAT, sudutTarget[idx]);
    servos[idx].write(sudutSekarang[idx]);
  }
}

// Method publikasikanEventGerbangTertutup untuk memberitahu backend bahwa palang servo telah tertutup penuh
void publikasikanEventGerbangTertutup(int gateIndex1Based) {
  char eventJson[96];
  snprintf(eventJson, sizeof(eventJson), "{\"event\":\"GATE_CLOSED\",\"gate\":%d}", gateIndex1Based);
  mqtt.publish(topicEvent.c_str(), eventJson);
  Serial.printf("[MQTT EVENT] Publish %s -> %s\n", topicEvent.c_str(), eventJson);
}

// Method updateAutoCloseServo untuk menutup palang otomatis saat durasi buka telah terlewati
void updateAutoCloseServo() {
  unsigned long sekarang = millis();
  for (int i = 0; i < 4; i++) {
    if (gerbangTerbuka[i] && waktuTutupOtomatis[i] > 0 && (long)(sekarang - waktuTutupOtomatis[i]) >= 0) {
      Serial.printf("[SERVO AUTO-CLOSE] Menutup %s otomatis.\n", NAMA_GERBANG[i]);
      setStatusGerbang(i, false, 0);
    }
  }
}

// Method updateGerakServo untuk menggerakkan 4 servo secara halus bertahap tanpa memblokir loop
void updateGerakServo() {
  unsigned long sekarang = millis();
  if (sekarang - waktuGerakServo < INTERVAL_GERAK_SERVO_MS) return;
  waktuGerakServo = sekarang;

  for (int i = 0; i < 4; i++) {
    if (sudutSekarang[i] < sudutTarget[i]) {
      sudutSekarang[i] = min(sudutSekarang[i] + LANGKAH_DERAJAT, sudutTarget[i]);
      servos[i].write(sudutSekarang[i]);
    } else if (sudutSekarang[i] > sudutTarget[i]) {
      sudutSekarang[i] = max(sudutSekarang[i] - LANGKAH_DERAJAT, sudutTarget[i]);
      servos[i].write(sudutSekarang[i]);
    }

    // Setelah palang selesai mencapai posisi tertutup, kembalikan layar OLED ke tampilan awal & lapor ke backend
    if (servoMenungguResetOled[i] && !gerbangTerbuka[i] && sudutSekarang[i] == sudutTarget[i]) {
      servoMenungguResetOled[i] = false;
      setOledTampilanAwal(i);
      if (mqtt.connected()) {
        publikasikanEventGerbangTertutup(i + 1);
      }
      Serial.printf("[GATE CLOSED] %s tertutup penuh -> OLED kembali ke tampilan awal.\n", NAMA_GERBANG[i]);
    }
  }
}

// Method publikasikanEventTombol untuk mengirim event MQTT saat tombol gerbang ditekan
void publikasikanEventTombol(int gateIndex1Based) {
  char eventJson[96];
  snprintf(eventJson, sizeof(eventJson), "{\"event\":\"BTN_PRESS\",\"gate\":%d}", gateIndex1Based);
  mqtt.publish(topicEvent.c_str(), eventJson);
  Serial.printf("[MQTT EVENT] Publish %s -> %s\n", topicEvent.c_str(), eventJson);
}

// Method bacaPushButtons untuk membaca 4 tombol dengan debounce, kirim event MQTT, dan long-press darurat
void bacaPushButtons() {
  unsigned long sekarang = millis();

  for (int i = 0; i < 4; i++) {
    bool bacaan = digitalRead(PIN_BTN[i]); // Active LOW saat tombol ditekan

    if (bacaan != lastRawBtn[i]) {
      lastDebounceMs[i] = sekarang;
      lastRawBtn[i] = bacaan;
    }

    if ((sekarang - lastDebounceMs[i]) >= DEBOUNCE_DELAY) {
      bool ditekanSekarang = (bacaan == LOW);

      // Deteksi tepi tekan baru (falling edge)
      if (ditekanSekarang && !statusBtn[i]) {
        statusBtn[i] = true;
        waktuMulaiTekan[i] = sekarang;
        overrideTerkirim[i] = false;

        if (mqtt.connected()) {
          // Cegah double-click tidak sengaja dalam 1,5 detik pada gerbang yang sama
          if (sekarang - lastBtnEventMs[i] >= COOLDOWN_BTN_MQTT_MS) {
            lastBtnEventMs[i] = sekarang;
            // Mode terintegrasi: kirim event ke backend untuk menjalankan ALPR + validasi DB (servo tidak langsung buka!)
            publikasikanEventTombol(i + 1);
            setPesanOled(i, "MEMINDAI...", "PLAT NOMOR", "MOHON TUNGGU");
            Serial.printf("[BTN %d - Pin %d] %s -> Event dikirim ke Backend ALPR\n",
                          i + 1, PIN_BTN[i], NAMA_GERBANG[i]);
          } else {
            Serial.printf("[BTN %d - Pin %d] Diabaikan (cooldown anti double-trigger aktif)\n",
                          i + 1, PIN_BTN[i]);
          }
        } else {
          // Mode offline fallback (broker terputus): izinkan buka/tutup servo lokal untuk pengujian darurat
          bool bukaBaru = !gerbangTerbuka[i];
          setPesanOled(i, "", "", "");
          setStatusGerbang(i, bukaBaru, 0);
          Serial.printf("[BTN %d OFFLINE - Pin %d] %s -> %s (%d deg)\n",
                        i + 1, PIN_BTN[i], NAMA_GERBANG[i],
                        bukaBaru ? "TERBUKA" : "TERTUTUP", sudutTarget[i]);
        }
      }
      // Deteksi tahan tombol >= 3 detik untuk override manual darurat saat demonstrasi
      else if (ditekanSekarang && statusBtn[i] && !overrideTerkirim[i]
               && (sekarang - waktuMulaiTekan[i]) >= LONG_PRESS_OVERRIDE_MS) {
        overrideTerkirim[i] = true;
        bool bukaBaru = !gerbangTerbuka[i];
        setStatusGerbang(i, bukaBaru, 0);
        setPesanOled(i, bukaBaru ? "TERBUKA" : "TERTUTUP", "OVERRIDE MANUAL", "TEKAN 3s TUTUP");
        Serial.printf("[BTN %d OVERRIDE DARURAT] %s -> %s\n",
                      i + 1, NAMA_GERBANG[i], bukaBaru ? "TERBUKA" : "TERTUTUP");
      }
      // Reset status saat tombol dilepas
      else if (!ditekanSekarang) {
        statusBtn[i] = false;
        overrideTerkirim[i] = false;
      }
    }
  }
}

// =========================================================================
// FUNGSI PEMBACAAN 4 SENSOR HC-SR04
// =========================================================================

// Method cekUltrasonik untuk mengukur jarak objek menggunakan sensor HC-SR04
HasilSensor cekUltrasonik(int trigPin, int echoPin) {
  HasilSensor hasil;

  digitalWrite(trigPin, LOW);
  delayMicroseconds(5);
  digitalWrite(trigPin, HIGH);
  delayMicroseconds(10);
  digitalWrite(trigPin, LOW);

  // Timeout 6.000 us (~100 cm maks) agar sensor diorama bebas blocking & mqtt.loop() selalu instan
  hasil.durasiUs = pulseIn(echoPin, HIGH, 6000);

  if (hasil.durasiUs == 0) {
    hasil.jarakCm = -1.0;
    hasil.status = "TIMEOUT";
  } else {
    hasil.jarakCm = (hasil.durasiUs * 0.0343) / 2.0;
    hasil.status = (hasil.jarakCm > 400.0) ? "DI LUAR JANGKAUAN" : "OK";
  }
  return hasil;
}

// =========================================================================
// CALLBACK PERINTAH MQTT DARI BACKEND SPRING BOOT (<baseTopic>/cmd)
// =========================================================================

// Method onMqttMessage untuk memproses perintah LED, OLED, dan Servo dari topik cmd
void onMqttMessage(char* topic, byte* payload, unsigned int length) {
  String pesan = "";
  pesan.reserve(length + 1);
  for (unsigned int i = 0; i < length; i++) {
    pesan += (char)payload[i];
  }
  Serial.printf("[MQTT CMD] %s\n", pesan.c_str());

  // 1. Perintah batch 4 LED MKH: {"leds":["OFF","KUNING","HIJAU","MERAH_KEDIP"]}
  int idxLedsKey = pesan.indexOf("\"leds\"");
  if (idxLedsKey >= 0) {
    int idxBracket = pesan.indexOf('[', idxLedsKey);
    if (idxBracket >= 0) {
      int pos = idxBracket + 1;
      for (int s = 0; s < 4; s++) {
        int q1 = pesan.indexOf('"', pos);
        int q2 = pesan.indexOf('"', q1 + 1);
        if (q1 >= 0 && q2 > q1) {
          statusMkhSlot[s] = pesan.substring(q1 + 1, q2);
          pos = q2 + 1;
        }
      }
    }
  }

  // 2. Perintah LED MKH per slot: {"slot":1,"led":"HIJAU"}
  if (punyaJsonKey(pesan, "slot") && punyaJsonKey(pesan, "led")) {
    int nomorSlot = ekstrakJsonInt(pesan, "slot", 0) - 1;
    String warnaLed = ekstrakJsonString(pesan, "led");
    if (nomorSlot >= 0 && nomorSlot <= 3 && warnaLed.length() > 0) {
      statusMkhSlot[nomorSlot] = warnaLed;
    }
  }

  // Segera terapkan perubahan LED MKH ke shift register 74HC595 tanpa menunggu iterasi loop berikutnya
  if (idxLedsKey >= 0 || (punyaJsonKey(pesan, "slot") && punyaJsonKey(pesan, "led"))) {
    updateOutputMkhDariDashboard();
  }

  // 3. Perintah OLED dinamis per gerbang: mode TEXT (3 baris) atau mode QRIS (bitmap QR Code + info transaksi)
  if (punyaJsonKey(pesan, "oled")) {
    int nomorOled = ekstrakJsonInt(pesan, "oled", 0) - 1;
    String modeOled = ekstrakJsonString(pesan, "mode");
    modeOled.toUpperCase();
    String l1 = ekstrakJsonString(pesan, "line1");
    String l2 = ekstrakJsonString(pesan, "line2");
    String l3 = ekstrakJsonString(pesan, "line3");
    if (nomorOled >= 0 && nomorOled <= 3) {
      if (modeOled == "QRIS" && punyaJsonKey(pesan, "qrHex")) {
        int qrSize = ekstrakJsonInt(pesan, "qrSize", 25);
        String qrHex = ekstrakJsonString(pesan, "qrHex");
        setQrOled(nomorOled, qrSize, qrHex, l1, l2, l3);
      } else {
        setPesanOled(nomorOled, l1, l2, l3);
      }
    }
  }

  // 4. Perintah Servo: {"servo":1,"action":"BUKA","autoCloseMs":5000} / "TUTUP" / "NAIK" / "TURUN" / "angle"
  String aksiServo = ekstrakJsonString(pesan, "action");
  aksiServo.toUpperCase();

  bool cmdNaik  = (aksiServo == "BUKA" || aksiServo == "NAIK" || pesan.indexOf("\"NAIK\"") >= 0);
  bool cmdTurun = (aksiServo == "TUTUP" || aksiServo == "TURUN" || pesan.indexOf("\"TURUN\"") >= 0);
  bool adaAngle = punyaJsonKey(pesan, "angle");

  bool perintahBuka = false;
  bool adaPerintahServo = false;

  if (cmdNaik) {
    perintahBuka = true;
    adaPerintahServo = true;
  } else if (cmdTurun) {
    perintahBuka = false;
    adaPerintahServo = true;
  } else if (adaAngle) {
    int valAngle = ekstrakJsonInt(pesan, "angle", 180);
    // Posisi terbuka berada di sekitar 90 deg, sedangkan tertutup di 180 deg (masuk) atau 0 deg (keluar)
    perintahBuka = (valAngle >= 60 && valAngle <= 120);
    adaPerintahServo = true;
  }

  if (adaPerintahServo) {
    int autoCloseMs = ekstrakJsonInt(pesan, "autoCloseMs", 0);
    if (autoCloseMs < 0) autoCloseMs = 0;

    if (punyaJsonKey(pesan, "servo")) {
      int nomorServo = ekstrakJsonInt(pesan, "servo", 0) - 1;
      setStatusGerbang(nomorServo, perintahBuka, (unsigned long)autoCloseMs);
    } else {
      for (int i = 0; i < 4; i++) {
        setStatusGerbang(i, perintahBuka, (unsigned long)autoCloseMs);
      }
    }
  }
}

// =========================================================================
// MANAJEMEN KONEKSI WIFI & BROKER MQTT NON-BLOCKING
// =========================================================================

// Method kelolaKoneksiNonBlocking untuk memantau dan menyambung ulang Wi-Fi/MQTT secara berkala
void kelolaKoneksiNonBlocking() {
  unsigned long sekarang = millis();
  if (sekarang - waktuCekKoneksi < 2500) return;
  waktuCekKoneksi = sekarang;

  if (WiFi.status() != WL_CONNECTED) {
    wifiSudahTersambung = false;
    if (mqttSebelumnyaTersambung) {
      mqttSebelumnyaTersambung = false;
      for (int i = 0; i < 4; i++) oledPerluUpdate[i] = true;
    }
    return;
  }

  if (!wifiSudahTersambung) {
    wifiSudahTersambung = true;
    Serial.print("[WiFi] Terhubung! IP ESP32: ");
    Serial.println(WiFi.localIP());
  }

  if (!mqtt.connected()) {
    if (mqttSebelumnyaTersambung) {
      mqttSebelumnyaTersambung = false;
      for (int i = 0; i < 4; i++) oledPerluUpdate[i] = true;
    }
    String clientId = "ESP32-ParkirFinal-" + String((uint32_t)ESP.getEfuseMac(), HEX);
    if (mqtt.connect(clientId.c_str())) {
      mqttSebelumnyaTersambung = true;
      Serial.println("[MQTT] Terhubung ke Broker!");
      mqtt.subscribe(topicCmd.c_str());
      // Kirim sinyal ESP_ONLINE agar backend langsung mendorong sinkronisasi 4 LED MKH & 4 OLED terbaru
      char onlineJson[96];
      snprintf(onlineJson, sizeof(onlineJson), "{\"event\":\"ESP_ONLINE\",\"ip\":\"%s\"}", WiFi.localIP().toString().c_str());
      mqtt.publish(topicEvent.c_str(), onlineJson);
      for (int i = 0; i < 4; i++) oledPerluUpdate[i] = true;
    }
  }
}

// =========================================================================
// SETUP & LOOP UTAMA ESP32
// =========================================================================

void setup() {
  Serial.begin(115200);
  delay(300);
  Serial.println("\n=== SPCT AIOT DIORAMA 4 SLOT (ESP32 + MQTT INTEGRATED) ===");

  // Inisialisasi 4 pasang pin Trigger dan Echo HC-SR04
  for (int i = 0; i < 4; i++) {
    pinMode(TRIG_PIN[i], OUTPUT);
    pinMode(ECHO_PIN[i], INPUT);
    digitalWrite(TRIG_PIN[i], LOW);
    dataUS[i] = {0, -1.0, "INIT"};
  }

  // Inisialisasi 4 tombol gerbang dengan internal pull-up
  for (int i = 0; i < 4; i++) {
    pinMode(PIN_BTN[i], INPUT_PULLUP);
  }

  // Inisialisasi 3 pin kontrol Shift Register 74HC595N dan matikan seluruh LED awal
  pinMode(PIN_SR_DATA, OUTPUT);
  pinMode(PIN_SR_CLOCK, OUTPUT);
  pinMode(PIN_SR_LATCH, OUTPUT);
  kirimKe74HC595(0x0000);

  // Alokasi 4 timer PWM perangkat keras untuk 4 servo 180°
  ESP32PWM::allocateTimer(0);
  ESP32PWM::allocateTimer(1);
  ESP32PWM::allocateTimer(2);
  ESP32PWM::allocateTimer(3);

  // Pasang 4 servo pada posisi awal tertutup (90 deg)
  for (int i = 0; i < 4; i++) {
    int awal = constrain(SUDUT_TURUN[i], 0, 180);
    gerbangTerbuka[i] = false;
    sudutSekarang[i]  = awal;
    sudutTarget[i]    = awal;

    servos[i].setPeriodHertz(50);
    servos[i].attach(PIN_SERVO[i], 500, 2400);
    servos[i].write(awal);
  }

  // Inisialisasi bus I2C (SDA 23, SCL 22) dan 4 layar OLED SSD1306 via multiplexer TCA9548A (100 kHz stabil)
  Wire.begin(I2C_SDA_PIN, I2C_SCL_PIN);
  Wire.setClock(100000);
  for (int ch = 0; ch < 4; ch++) {
    pilihKanalOLED(ch);
    delay(20);
    if (oled.begin(SSD1306_SWITCHCAPVCC, OLED_ADDR)) {
      oledSiap[ch] = true;
      renderOledGerbang(ch);
    }
  }

  // Memulai koneksi Wi-Fi non-blocking dan menyiapkan klien MQTT
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASS);

  mqtt.setServer(MQTT_BROKER, MQTT_PORT);
  mqtt.setCallback(onMqttMessage);
  mqtt.setKeepAlive(30);    // Deteksi putus jaringan lebih cepat agar auto-reconnect responsif
  mqtt.setBufferSize(1536); // Kapasitas buffer 1536 byte agar payload QRIS bitmap OLED & telemetri aman
}

void loop() {
  // 1. Kelola koneksi Wi-Fi & MQTT secara non-blocking
  kelolaKoneksiNonBlocking();
  if (mqtt.connected()) {
    mqtt.loop();
  }

  // 2. Baca 4 tombol gerbang, kelola auto-close, dan gerakkan 4 servo secara halus
  bacaPushButtons();
  updateAutoCloseServo();
  updateGerakServo();

  unsigned long sekarang = millis();

  // 3. Pindai 4 sensor HC-SR04 secara bergiliran setiap 100 ms
  if (sekarang - waktuSebelumnyaSensor >= INTERVAL_SCAN_MS) {
    waktuSebelumnyaSensor = sekarang;
    dataUS[indeksSensorGiliran] = cekUltrasonik(
      TRIG_PIN[indeksSensorGiliran],
      ECHO_PIN[indeksSensorGiliran]
    );
    indeksSensorGiliran = (indeksSensorGiliran + 1) % 4;
  }

  // 4. Perbarui keluaran 12 LED MKH pada 2x SN74HC595N
  updateOutputMkhDariDashboard();

  // 5. Render ulang layar OLED hanya jika ada perubahan status/pesan
  for (int i = 0; i < 4; i++) {
    if (oledPerluUpdate[i]) {
      oledPerluUpdate[i] = false;
      renderOledGerbang(i);
    }
  }

  // 6. Publikasikan telemetri gabungan ke topik esp32/parkir/proyek4/telemetry setiap 500 ms
  if (sekarang - waktuSebelumnyaMqtt >= INTERVAL_MQTT) {
    waktuSebelumnyaMqtt = sekarang;

    char jsonBuffer[768];
    snprintf(
      jsonBuffer,
      sizeof(jsonBuffer),
      "{\"us1_cm\":%.1f,\"us1_us\":%ld,\"us1_status\":\"%s\","
      "\"us2_cm\":%.1f,\"us2_us\":%ld,\"us2_status\":\"%s\","
      "\"us3_cm\":%.1f,\"us3_us\":%ld,\"us3_status\":\"%s\","
      "\"us4_cm\":%.1f,\"us4_us\":%ld,\"us4_status\":\"%s\","
      "\"led1\":\"%s\",\"led2\":\"%s\",\"led3\":\"%s\",\"led4\":\"%s\","
      "\"s1_deg\":%d,\"s2_deg\":%d,\"s3_deg\":%d,\"s4_deg\":%d,"
      "\"btn\":[%d,%d,%d,%d],\"slot_kosong\":%d,\"uptime_s\":%lu}",
      dataUS[0].jarakCm, dataUS[0].durasiUs, dataUS[0].status,
      dataUS[1].jarakCm, dataUS[1].durasiUs, dataUS[1].status,
      dataUS[2].jarakCm, dataUS[2].durasiUs, dataUS[2].status,
      dataUS[3].jarakCm, dataUS[3].durasiUs, dataUS[3].status,
      statusMkhSlot[0].c_str(), statusMkhSlot[1].c_str(),
      statusMkhSlot[2].c_str(), statusMkhSlot[3].c_str(),
      sudutSekarang[0], sudutSekarang[1], sudutSekarang[2], sudutSekarang[3],
      statusBtn[0] ? 1 : 0, statusBtn[1] ? 1 : 0, statusBtn[2] ? 1 : 0, statusBtn[3] ? 1 : 0,
      jumlahSlotKosong,
      sekarang / 1000
    );

    if (mqtt.connected()) {
      mqtt.publish(topicTelemetry.c_str(), jsonBuffer);
    }
  }
}
