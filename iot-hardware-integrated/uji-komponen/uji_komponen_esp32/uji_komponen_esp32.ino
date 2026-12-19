/*
 * =========================================================================
 * FIRMWARE UJI MANDIRI SELURUH KOMPONEN IOT — ESP32 (DI LUAR SISTEM SPCT)
 * =========================================================================
 * Tujuan:
 *   Menguji dan menyalakan seluruh komponen perangkat keras diorama secara
 *   mandiri tanpa backend Spring Boot dan tanpa broker MQTT.
 *   Monitoring serta kontrol dilakukan langsung dari halaman HTML biasa
 *   (monitor_uji_komponen.html) melalui HTTP REST API lokal pada ESP32.
 *
 * Komponen yang Diuji (Pinout 100% identik dengan spct_diorama_esp32.ino):
 *   1. 4x Sensor Ultrasonik HC-SR04  -> TRIG {5, 19, 26, 33}, ECHO {18, 21, 34, 35}
 *   2. 4x Motor Servo Gerbang 180°   -> PIN  {25, 13, 27, 14}
 *   3. 4x Push Button (INPUT_PULLUP) -> PIN  {2, 16, 32, 4}
 *   4. 4x Layar OLED SSD1306 (0x3C)  -> via TCA9548A (0x70), SDA=23, SCL=22
 *   5. 12x LED MKH (4 Slot x 3 LED)  -> 2x SN74HC595N (DATA=15, CLK=17, LATCH=12)
 *
 * Catatan Upload Firmware:
 *   - Cabut kabel GPIO 12 (PIN_SR_LATCH) sementara saat menekan tombol Upload
 *     di Arduino IDE karena GPIO 12 adalah strapping pin boot ESP32.
 *   - Setelah selesai upload, pasang kembali kabel GPIO 12 lalu tekan EN/Reset.
 * =========================================================================
 */

#include <WiFi.h>              // Pustaka koneksi Wi-Fi STA dan Access Point ESP32
#include <WebServer.h>         // Pustaka server HTTP bawaan core ESP32 (port 80)
#include <ESP32Servo.h>        // Pustaka kendali PWM 4 motor servo khusus ESP32
#include <Wire.h>              // Pustaka komunikasi bus I2C untuk TCA9548A dan OLED
#include <Adafruit_GFX.h>      // Pustaka grafis dasar untuk layar OLED
#include <Adafruit_SSD1306.h>  // Pustaka driver layar OLED SSD1306 128x64

// =========================================================================
// 1. KONFIGURASI WI-FI UTAMA & ACCESS POINT CADANGAN (FALLBACK OTOMATIS)
// =========================================================================
const char* WIFI_SSID   = "Kost Pandawa";   // Ubah sesuai SSID Wi-Fi yang digunakan
const char* WIFI_PASS   = "KostPandawa4";   // Ubah sesuai kata sandi Wi-Fi

const char* AP_SSID     = "ESP32-UJI-IOT";  // SSID cadangan jika router Wi-Fi tidak terjangkau
const char* AP_PASS     = "12345678";       // Kata sandi hotspot cadangan (IP: 192.168.4.1)

WebServer server(80);        // Objek HTTP WebServer mendengarkan di port 80
bool modeAccessPoint = false; // Penanda apakah ESP32 berjalan pada mode AP cadangan
String ipAktif = "0.0.0.0";   // Alamat IP aktif ESP32 untuk ditampilkan di OLED & Serial

// =========================================================================
// 2. KONFIGURASI PIN 4 SENSOR ULTRASONIK HC-SR04
// =========================================================================
const int TRIG_PIN[4] = {5, 19, 26, 33};   // Pin Trigger HC-SR04 Slot 1..4
const int ECHO_PIN[4] = {18, 21, 34, 35};  // Pin Echo HC-SR04 Slot 1..4

// Struktur penampung hasil pengukuran tiap sensor ultrasonik
struct HasilUltrasonik {
  long durasiUs;       // Durasi pulsa gema pantulan dalam mikrodetik
  float jarakCm;       // Hasil konversi jarak objek dalam sentimeter
  const char* status;  // Status pembacaan: "OK", "TIMEOUT", "DI LUAR JANGKAUAN", "INIT"
};

HasilUltrasonik dataUS[4];                    // Array hasil 4 sensor HC-SR04
int indeksSensorGiliran = 0;                  // Indeks sensor bergiliran agar tidak saling interferensi
unsigned long waktuScanSensorTerakhir = 0;    // Timestamp pemindaian sensor terakhir (ms)
const unsigned long INTERVAL_SCAN_US_MS = 80; // Jeda baca antar sensor (80 ms)

// =========================================================================
// 3. KONFIGURASI PIN 4 SERVO GERBANG & 4 PUSH BUTTON
// =========================================================================
const int PIN_SERVO[4] = {25, 13, 27, 14}; // Pin PWM 4 servo gerbang
const int PIN_BTN[4]   = {2, 16, 32, 4};   // Pin 4 push button aktif-LOW (INPUT_PULLUP)

// Sudut kalibrasi mekanik diorama (pertahankan sesuai spct_diorama_esp32.ino)
const int SUDUT_TURUN[4] = {180, 180, 0,  0};  // Sudut posisi palang TERTUTUP
const int SUDUT_NAIK[4]  = {90,  90,  90, 90}; // Sudut posisi palang TERBUKA

const char* NAMA_GERBANG[4] = {
  "GATE 1 (IN-MOB)",
  "GATE 2 (IN-MOT)",
  "GATE 3 (OUT-MOB)",
  "GATE 4 (OUT-MOT)"
};

const char* NAMA_SLOT[4] = {
  "SLOT 1 (US1/LED1)",
  "SLOT 2 (US2/LED2)",
  "SLOT 3 (US3/LED3)",
  "SLOT 4 (US4/LED4)"
};

Servo servos[4];                                    // Array 4 objek servo
bool gerbangTerbuka[4]     = {false, false, false, false}; // Status terbuka/tertutup gerbang
int sudutSekarang[4]       = {180, 180, 0, 0};             // Sudut aktual servo saat ini
int sudutTarget[4]         = {180, 180, 0, 0};             // Sudut tujuan gerak halus servo
unsigned long waktuGerakServo = 0;                         // Timestamp langkah terakhir servo
const unsigned long INTERVAL_GERAK_SERVO_MS = 15;          // Jeda antar langkah sudut (ms)
const int LANGKAH_DERAJAT = 3;                             // Perubahan derajat tiap langkah

bool statusBtn[4]          = {false, false, false, false}; // Status tombol stabil pasca-debounce
bool lastRawBtn[4]         = {HIGH, HIGH, HIGH, HIGH};     // Bacaan mentah iterasi sebelumnya
unsigned long lastDebMs[4] = {0, 0, 0, 0};                 // Timestamp debounce tiap tombol
unsigned long jumlahTekanBtn[4] = {0, 0, 0, 0};            // Counter total penekanan tiap tombol
const unsigned long DEBOUNCE_DELAY_MS = 50;                // Durasi debounce tombol (50 ms)

// =========================================================================
// 4. KONFIGURASI MULTIPLEXER I2C TCA9548A (0x70) + 4 OLED SSD1306 (0x3C)
// =========================================================================
#define I2C_SDA_PIN    23   // Pin SDA I2C ESP32 -> TCA9548A
#define I2C_SCL_PIN    22   // Pin SCL I2C ESP32 -> TCA9548A
#define TCA9548A_ADDR  0x70 // Alamat I2C Multiplexer TCA9548A
#define OLED_ADDR      0x3C // Alamat I2C Layar OLED SSD1306
#define SCREEN_WIDTH   128  // Lebar piksel OLED
#define SCREEN_HEIGHT  64   // Tinggi piksel OLED

Adafruit_SSD1306 oled(SCREEN_WIDTH, SCREEN_HEIGHT, &Wire, -1); // Objek OLED bersama via MUX
bool oledSiap[4]        = {false, false, false, false};        // Status inisialisasi tiap OLED
bool oledPerluUpdate[4] = {true, true, true, true};            // Penanda OLED perlu digambar ulang
String oledMode[4]      = {"DEFAULT", "DEFAULT", "DEFAULT", "DEFAULT"}; // DEFAULT | CUSTOM | PATTERN
String oledLine1[4]     = {"", "", "", ""};                    // Teks kustom baris 1
String oledLine2[4]     = {"", "", "", ""};                    // Teks kustom baris 2
String oledLine3[4]     = {"", "", "", ""};                    // Teks kustom baris 3

// =========================================================================
// 5. KONFIGURASI 2x IC SHIFT REGISTER SN74HC595N (12 LED MKH)
// =========================================================================
const int PIN_SR_DATA  = 15; // Pin 15 -> DS (Data IC #1)
const int PIN_SR_CLOCK = 17; // Pin 17 -> SHCP (Clock IC #1 & #2)
const int PIN_SR_LATCH = 12; // Pin 12 -> STCP (Latch IC #1 & #2) - CABUT SAAT UPLOAD!

const uint8_t BIT_MERAH[4]  = {9,  6, 3, 0}; // Pemetaan bit LED Merah Slot 1..4
const uint8_t BIT_KUNING[4] = {10, 7, 4, 1}; // Pemetaan bit LED Kuning Slot 1..4
const uint8_t BIT_HIJAU[4]  = {11, 8, 5, 2}; // Pemetaan bit LED Hijau Slot 1..4

String statusLedSlot[4] = {"OFF", "OFF", "OFF", "OFF"}; // Status LED tiap slot
unsigned long waktuKedipMerah = 0;                      // Timer kedip LED merah (250 ms)
bool stateKedipMerah = false;                           // Status nyala/mati fase kedip
uint16_t lastShiftMask = 0xFFFF;                        // Cache bitmask shift register terakhir
uint16_t maskAktifSaatIni = 0;                          // Bitmask 12-bit aktif untuk ditampilkan di web

// =========================================================================
// 6. STATE AUTO-TEST SIKLUS (RUNNING TEST SELURUH KOMPONEN)
// =========================================================================
bool autoTestAktif = false;              // Flag mode uji siklus otomatis
int langkahAutoTest = 0;                 // Indeks langkah siklus (0..5)
unsigned long waktuLangkahAutoTest = 0;  // Timestamp perpindahan langkah siklus terakhir
const unsigned long INTERVAL_AUTOTEST_MS = 1800; // Durasi per tahap auto-test (1,8 detik)

// =========================================================================
// FUNGSI UTILITAS JSON & HEADER CORS HTTP
// =========================================================================

// Method escapeJson agar karakter kutip ganda/backslash tidak merusak format JSON
String escapeJson(const String& teks) {
  String hasil = "";
  hasil.reserve(teks.length() + 8);
  for (size_t i = 0; i < teks.length(); i++) {
    char c = teks.charAt(i);
    if (c == '\"') hasil += "\\\"";
    else if (c == '\\') hasil += "\\\\";
    else if (c == '\n') hasil += " ";
    else if (c == '\r') continue;
    else hasil += c;
  }
  return hasil;
}

// Method kirimHeaderCors agar berkas HTML lokal (file://) bebas blokir CORS browser
void kirimHeaderCors() {
  server.sendHeader("Access-Control-Allow-Origin", "*");
  server.sendHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  server.sendHeader("Access-Control-Allow-Headers", "Content-Type");
  server.sendHeader("Cache-Control", "no-store");
}

// =========================================================================
// FUNGSI MULTIPLEXER TCA9548A & RENDER 4 LAYAR OLED SSD1306
// =========================================================================

// Method pilihKanalOLED mengaktifkan salah satu kanal I2C (0..3) pada TCA9548A
void pilihKanalOLED(uint8_t kanal) {
  if (kanal > 7) return;
  Wire.beginTransmission(TCA9548A_ADDR);
  Wire.write(1 << kanal);
  Wire.endTransmission();
}

// Method renderOled menggambar tampilan ke salah satu OLED sesuai mode aktif
void renderOled(int idx) {
  if (idx < 0 || idx > 3 || !oledSiap[idx]) return;

  pilihKanalOLED(idx);
  oled.clearDisplay();
  oled.setTextColor(SSD1306_WHITE);

  if (oledMode[idx] == "PATTERN") {
    // Mode pola uji visual: bingkai penuh + kotak silang untuk mengecek piksel OLED
    oled.drawRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT, SSD1306_WHITE);
    oled.drawRect(3, 3, SCREEN_WIDTH - 6, SCREEN_HEIGHT - 6, SSD1306_WHITE);
    oled.setTextSize(2);
    oled.setCursor(16, 12);
    oled.print("OLED #");
    oled.println(idx + 1);
    oled.setTextSize(1);
    oled.setCursor(16, 36);
    oled.print("TEST PIXEL OK!");
    oled.setCursor(16, 48);
    oled.print(ipAktif);
  } else if (oledMode[idx] == "CUSTOM") {
    // Mode teks kustom 3 baris dari tombol kontrol halaman HTML
    oled.setTextSize(1);
    oled.setCursor(0, 0);
    oled.print(NAMA_GERBANG[idx]);
    oled.drawLine(0, 10, 127, 10, SSD1306_WHITE);

    if (oledLine1[idx].length() <= 10) {
      oled.setTextSize(2);
      oled.setCursor(0, 15);
      oled.println(oledLine1[idx]);
    } else {
      oled.setTextSize(1);
      oled.setCursor(0, 17);
      oled.println(oledLine1[idx]);
    }

    oled.setTextSize(1);
    oled.setCursor(0, 38);
    oled.println(oledLine2[idx]);
    oled.setCursor(0, 52);
    oled.println(oledLine3[idx]);
  } else {
    // Mode DEFAULT: menampilkan nama gerbang, status servo, LED, dan alamat IP ESP32
    oled.setTextSize(1);
    oled.setCursor(0, 0);
    oled.print(NAMA_GERBANG[idx]);
    oled.drawLine(0, 10, 127, 10, SSD1306_WHITE);

    oled.setTextSize(2);
    oled.setCursor(0, 15);
    oled.println(gerbangTerbuka[idx] ? "TERBUKA" : "TERTUTUP");

    oled.setTextSize(1);
    oled.setCursor(0, 38);
    oled.print("Servo: ");
    oled.print(sudutTarget[idx]);
    oled.print("d | LED: ");
    oled.println(statusLedSlot[idx]);

    oled.setCursor(0, 52);
    oled.print("IP: ");
    oled.print(ipAktif);
  }

  oled.display();
}

// =========================================================================
// FUNGSI 2x IC SHIFT REGISTER SN74HC595N (12 LED MKH)
// =========================================================================

// Method kirimKe74HC595 menggeser 16-bit mask ke 2 IC SN74HC595N terhubung seri
void kirimKe74HC595(uint16_t mask16) {
  maskAktifSaatIni = mask16;
  if (mask16 == lastShiftMask) return;
  lastShiftMask = mask16;

  digitalWrite(PIN_SR_LATCH, LOW);
  shiftOut(PIN_SR_DATA, PIN_SR_CLOCK, MSBFIRST, (mask16 >> 8) & 0xFF); // IC #2 (Q0..Q3)
  shiftOut(PIN_SR_DATA, PIN_SR_CLOCK, MSBFIRST, mask16 & 0xFF);        // IC #1 (Q0..Q7)
  digitalWrite(PIN_SR_LATCH, HIGH);
}

// Method updateLedMkh menghitung bitmask 12 LED berdasarkan mode tiap slot
void updateLedMkh() {
  unsigned long sekarang = millis();
  if (sekarang - waktuKedipMerah >= 250) {
    waktuKedipMerah = sekarang;
    stateKedipMerah = !stateKedipMerah;
  }

  uint16_t mask = 0;
  for (int s = 0; s < 4; s++) {
    if (statusLedSlot[s] == "ALL_HIGH") {
      mask |= (1 << BIT_MERAH[s]) | (1 << BIT_KUNING[s]) | (1 << BIT_HIJAU[s]);
    } else if (statusLedSlot[s] == "MERAH") {
      mask |= (1 << BIT_MERAH[s]);
    } else if (statusLedSlot[s] == "KUNING") {
      mask |= (1 << BIT_KUNING[s]);
    } else if (statusLedSlot[s] == "HIJAU") {
      mask |= (1 << BIT_HIJAU[s]);
    } else if (statusLedSlot[s] == "MERAH_KEDIP") {
      if (stateKedipMerah) mask |= (1 << BIT_MERAH[s]);
    }
  }

  kirimKe74HC595(mask);
}

// =========================================================================
// FUNGSI KONTROL 4 MOTOR SERVO & PEMBACAAN 4 PUSH BUTTON
// =========================================================================

// Method setGerbang membuka/menutup servo sesuai sudut kalibrasi fisik
void setGerbang(int idx, bool buka) {
  if (idx < 0 || idx > 3) return;
  gerbangTerbuka[idx] = buka;
  sudutTarget[idx] = constrain(buka ? SUDUT_NAIK[idx] : SUDUT_TURUN[idx], 0, 180);
  if (oledMode[idx] == "DEFAULT") oledPerluUpdate[idx] = true;
}

// Method setSudutServoManual menggerakkan servo ke sudut kustom 0..180 derajat
void setSudutServoManual(int idx, int sudut) {
  if (idx < 0 || idx > 3) return;
  sudutTarget[idx] = constrain(sudut, 0, 180);
  gerbangTerbuka[idx] = (abs(sudutTarget[idx] - SUDUT_NAIK[idx]) < abs(sudutTarget[idx] - SUDUT_TURUN[idx]));
  if (oledMode[idx] == "DEFAULT") oledPerluUpdate[idx] = true;
}

// Method updateGerakServo menggerakkan ke-4 servo secara halus bertahap (non-blocking)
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
  }
}

// Method bacaPushButtons membaca 4 tombol fisik dengan debounce & toggle servo otomatis
void bacaPushButtons() {
  unsigned long sekarang = millis();
  for (int i = 0; i < 4; i++) {
    bool raw = digitalRead(PIN_BTN[i]); // LOW berarti tombol sedang ditekan
    if (raw != lastRawBtn[i]) {
      lastDebMs[i] = sekarang;
      lastRawBtn[i] = raw;
    }

    if ((sekarang - lastDebMs[i]) >= DEBOUNCE_DELAY_MS) {
      bool ditekan = (raw == LOW);
      if (ditekan && !statusBtn[i]) {
        statusBtn[i] = true;
        jumlahTekanBtn[i]++;
        // Saat tombol fisik ditekan, langsung uji toggle buka/tutup gerbang pasangannya
        if (!autoTestAktif) {
          setGerbang(i, !gerbangTerbuka[i]);
        }
        Serial.printf("[BTN %d - GPIO %d] Ditekan (Total: %lu) -> Servo %d = %s (%d deg)\n",
                      i + 1, PIN_BTN[i], jumlahTekanBtn[i], i + 1,
                      gerbangTerbuka[i] ? "TERBUKA" : "TERTUTUP", sudutTarget[i]);
      } else if (!ditekan && statusBtn[i]) {
        statusBtn[i] = false;
      }
    }
  }
}

// =========================================================================
// FUNGSI PEMBACAAN 4 SENSOR ULTRASONIK HC-SR04 (BERGILIRAN)
// =========================================================================

// Method bacaSatuSensorUS memicu 1 sensor HC-SR04 dan mengembalikan jarak (cm)
HasilUltrasonik bacaSatuSensorUS(int idx) {
  HasilUltrasonik hasil;

  digitalWrite(TRIG_PIN[idx], LOW);
  delayMicroseconds(2);
  digitalWrite(TRIG_PIN[idx], HIGH);
  delayMicroseconds(10);
  digitalWrite(TRIG_PIN[idx], LOW);

  // Timeout 25 ms (~425 cm maks) agar tidak menahan respons HTTP WebServer
  hasil.durasiUs = pulseIn(ECHO_PIN[idx], HIGH, 25000UL);

  if (hasil.durasiUs == 0) {
    hasil.jarakCm = -1.0;
    hasil.status = "TIMEOUT";
  } else {
    hasil.jarakCm = (hasil.durasiUs * 0.0343f) / 2.0f;
    if (hasil.jarakCm < 2.0f || hasil.jarakCm > 400.0f) {
      hasil.status = "DI LUAR JANGKAUAN";
    } else {
      hasil.status = "OK";
    }
  }
  return hasil;
}

// Method updateSensorUltrasonik memindai ke-4 sensor bergiliran setiap 80 ms
void updateSensorUltrasonik() {
  unsigned long sekarang = millis();
  if (sekarang - waktuScanSensorTerakhir < INTERVAL_SCAN_US_MS) return;
  waktuScanSensorTerakhir = sekarang;

  dataUS[indeksSensorGiliran] = bacaSatuSensorUS(indeksSensorGiliran);
  indeksSensorGiliran = (indeksSensorGiliran + 1) % 4;
}

// =========================================================================
// FUNGSI MASTER TEST: ALL ON, ALL OFF, DAN AUTO-TEST SIKLUS
// =========================================================================

// Method nyalakanSemuaKomponen menyalakan seluruh 12 LED, 4 servo, dan 4 OLED sekaligus
void nyalakanSemuaKomponen() {
  autoTestAktif = false;
  for (int i = 0; i < 4; i++) {
    statusLedSlot[i] = "ALL_HIGH";
    setGerbang(i, true);
    oledMode[i] = "CUSTOM";
    oledLine1[i] = "ALL ACTIVE";
    oledLine2[i] = "12 LED + 4 SERVO ON";
    oledLine3[i] = "IP: " + ipAktif;
    oledPerluUpdate[i] = true;
  }
  Serial.println("[MASTER TEST] NYALAKAN SEMUA KOMPONEN (ALL ON)");
}

// Method matikanSemuaKomponen mengembalikan seluruh komponen ke kondisi awal (OFF/Tertutup)
void matikanSemuaKomponen() {
  autoTestAktif = false;
  for (int i = 0; i < 4; i++) {
    statusLedSlot[i] = "OFF";
    setGerbang(i, false);
    oledMode[i] = "DEFAULT";
    oledLine1[i] = "";
    oledLine2[i] = "";
    oledLine3[i] = "";
    oledPerluUpdate[i] = true;
  }
  Serial.println("[MASTER TEST] MATIKAN / RESET SEMUA KOMPONEN (ALL OFF)");
}

// Method updateAutoTest menjalankan uji siklus otomatis non-blocking seluruh komponen
void updateAutoTest() {
  if (!autoTestAktif) return;

  unsigned long sekarang = millis();
  if (sekarang - waktuLangkahAutoTest < INTERVAL_AUTOTEST_MS) return;
  waktuLangkahAutoTest = sekarang;

  const char* labelTahap = "";
  switch (langkahAutoTest) {
    case 0:
      labelTahap = "1/6 LED MERAH";
      for (int i = 0; i < 4; i++) {
        statusLedSlot[i] = "MERAH";
        setGerbang(i, i < 2);
      }
      break;
    case 1:
      labelTahap = "2/6 LED KUNING";
      for (int i = 0; i < 4; i++) {
        statusLedSlot[i] = "KUNING";
        setGerbang(i, i >= 2);
      }
      break;
    case 2:
      labelTahap = "3/6 LED HIJAU";
      for (int i = 0; i < 4; i++) {
        statusLedSlot[i] = "HIJAU";
        setGerbang(i, true);
      }
      break;
    case 3:
      labelTahap = "4/6 MERAH KEDIP";
      for (int i = 0; i < 4; i++) {
        statusLedSlot[i] = "MERAH_KEDIP";
        setGerbang(i, false);
      }
      break;
    case 4:
      labelTahap = "5/6 SEMUA NYALA";
      for (int i = 0; i < 4; i++) {
        statusLedSlot[i] = "ALL_HIGH";
        setGerbang(i, true);
      }
      break;
    default:
      labelTahap = "6/6 POLA OLED";
      for (int i = 0; i < 4; i++) {
        statusLedSlot[i] = "OFF";
        setGerbang(i, false);
        oledMode[i] = "PATTERN";
        oledPerluUpdate[i] = true;
      }
      langkahAutoTest = (langkahAutoTest + 1) % 6;
      Serial.printf("[AUTO-TEST] Tahap: %s\n", labelTahap);
      return;
  }

  for (int i = 0; i < 4; i++) {
    oledMode[i] = "CUSTOM";
    oledLine1[i] = "AUTO TEST";
    oledLine2[i] = String(labelTahap);
    oledLine3[i] = "Servo:" + String(sudutTarget[i]) + "d | " + statusLedSlot[i];
    oledPerluUpdate[i] = true;
  }

  Serial.printf("[AUTO-TEST] Tahap: %s\n", labelTahap);
  langkahAutoTest = (langkahAutoTest + 1) % 6;
}

// =========================================================================
// ENDPOINT HTTP REST API UNTUK WEBSITE HTML MONITORING
// =========================================================================

// Handler GET /api/status: mengembalikan JSON kondisi real-time seluruh komponen IoT
void handleApiStatus() {
  kirimHeaderCors();

  String json = "{";
  json += "\"device\":\"ESP32-DIORAMA-TEST\",";
  json += "\"ip\":\"" + ipAktif + "\",";
  json += "\"modeWifi\":\"" + String(modeAccessPoint ? "AP" : "STA") + "\",";
  json += "\"ssid\":\"" + String(modeAccessPoint ? AP_SSID : WIFI_SSID) + "\",";
  json += "\"rssi\":" + String(modeAccessPoint ? 0 : WiFi.RSSI()) + ",";
  json += "\"uptimeSec\":" + String(millis() / 1000UL) + ",";
  json += "\"autoTest\":" + String(autoTestAktif ? "true" : "false") + ",";
  json += "\"autoTestStep\":" + String(langkahAutoTest) + ",";
  json += "\"shiftMask\":" + String(maskAktifSaatIni) + ",";

  // 1. Array 4 sensor ultrasonik HC-SR04
  json += "\"ultrasonik\":[";
  for (int i = 0; i < 4; i++) {
    if (i > 0) json += ",";
    json += "{";
    json += "\"id\":" + String(i + 1) + ",";
    json += "\"label\":\"" + String(NAMA_SLOT[i]) + "\",";
    json += "\"trig\":" + String(TRIG_PIN[i]) + ",";
    json += "\"echo\":" + String(ECHO_PIN[i]) + ",";
    json += "\"jarakCm\":" + String(dataUS[i].jarakCm, 2) + ",";
    json += "\"durasiUs\":" + String(dataUS[i].durasiUs) + ",";
    json += "\"status\":\"" + String(dataUS[i].status) + "\"";
    json += "}";
  }
  json += "],";

  // 2. Array 4 kelompok LED MKH (total 12 LED via 2x 74HC595)
  json += "\"leds\":[";
  for (int i = 0; i < 4; i++) {
    if (i > 0) json += ",";
    json += "{";
    json += "\"slot\":" + String(i + 1) + ",";
    json += "\"label\":\"" + String(NAMA_SLOT[i]) + "\",";
    json += "\"mode\":\"" + statusLedSlot[i] + "\",";
    json += "\"merahOn\":" + String((maskAktifSaatIni & (1 << BIT_MERAH[i])) ? "true" : "false") + ",";
    json += "\"kuningOn\":" + String((maskAktifSaatIni & (1 << BIT_KUNING[i])) ? "true" : "false") + ",";
    json += "\"hijauOn\":" + String((maskAktifSaatIni & (1 << BIT_HIJAU[i])) ? "true" : "false");
    json += "}";
  }
  json += "],";

  // 3. Array 4 motor servo gerbang + 4 push button
  json += "\"gerbang\":[";
  for (int i = 0; i < 4; i++) {
    if (i > 0) json += ",";
    json += "{";
    json += "\"gate\":" + String(i + 1) + ",";
    json += "\"nama\":\"" + String(NAMA_GERBANG[i]) + "\",";
    json += "\"pinServo\":" + String(PIN_SERVO[i]) + ",";
    json += "\"pinBtn\":" + String(PIN_BTN[i]) + ",";
    json += "\"terbuka\":" + String(gerbangTerbuka[i] ? "true" : "false") + ",";
    json += "\"sudutSekarang\":" + String(sudutSekarang[i]) + ",";
    json += "\"sudutTarget\":" + String(sudutTarget[i]) + ",";
    json += "\"sudutTutup\":" + String(SUDUT_TURUN[i]) + ",";
    json += "\"sudutBuka\":" + String(SUDUT_NAIK[i]) + ",";
    json += "\"btnDitekan\":" + String(statusBtn[i] ? "true" : "false") + ",";
    json += "\"btnCount\":" + String(jumlahTekanBtn[i]);
    json += "}";
  }
  json += "],";

  // 4. Array 4 layar OLED SSD1306 (kanal MUX 0..3)
  json += "\"oleds\":[";
  for (int i = 0; i < 4; i++) {
    if (i > 0) json += ",";
    json += "{";
    json += "\"kanal\":" + String(i) + ",";
    json += "\"nama\":\"" + String(NAMA_GERBANG[i]) + "\",";
    json += "\"siap\":" + String(oledSiap[i] ? "true" : "false") + ",";
    json += "\"mode\":\"" + oledMode[i] + "\",";
    json += "\"line1\":\"" + escapeJson(oledLine1[i]) + "\",";
    json += "\"line2\":\"" + escapeJson(oledLine2[i]) + "\",";
    json += "\"line3\":\"" + escapeJson(oledLine3[i]) + "\"";
    json += "}";
  }
  json += "]";

  json += "}";
  server.send(200, "application/json", json);
}

// Handler GET /api/led?slot=1..4|all&mode=OFF|MERAH|KUNING|HIJAU|MERAH_KEDIP|ALL_HIGH
void handleApiLed() {
  kirimHeaderCors();
  autoTestAktif = false;

  String slotArg = server.hasArg("slot") ? server.arg("slot") : "all";
  String modeArg = server.hasArg("mode") ? server.arg("mode") : "OFF";
  modeArg.toUpperCase();

  if (slotArg == "all") {
    for (int i = 0; i < 4; i++) {
      statusLedSlot[i] = modeArg;
      if (oledMode[i] == "DEFAULT") oledPerluUpdate[i] = true;
    }
  } else {
    int idx = slotArg.toInt() - 1;
    if (idx >= 0 && idx <= 3) {
      statusLedSlot[idx] = modeArg;
      if (oledMode[idx] == "DEFAULT") oledPerluUpdate[idx] = true;
    }
  }

  updateLedMkh();
  server.send(200, "application/json", "{\"ok\":true,\"slot\":\"" + slotArg + "\",\"mode\":\"" + modeArg + "\"}");
}

// Handler GET /api/servo?gate=1..4|all&aksi=buka|tutup|toggle atau &sudut=0..180
void handleApiServo() {
  kirimHeaderCors();
  autoTestAktif = false;

  String gateArg = server.hasArg("gate") ? server.arg("gate") : "all";
  String aksiArg = server.hasArg("aksi") ? server.arg("aksi") : "";
  aksiArg.toLowerCase();
  bool pakaiSudut = server.hasArg("sudut");
  int sudutArg = pakaiSudut ? server.arg("sudut").toInt() : 90;

  auto terapkanGate = [&](int idx) {
    if (pakaiSudut) {
      setSudutServoManual(idx, sudutArg);
    } else if (aksiArg == "buka") {
      setGerbang(idx, true);
    } else if (aksiArg == "tutup") {
      setGerbang(idx, false);
    } else if (aksiArg == "toggle") {
      setGerbang(idx, !gerbangTerbuka[idx]);
    }
  };

  if (gateArg == "all") {
    for (int i = 0; i < 4; i++) terapkanGate(i);
  } else {
    int idx = gateArg.toInt() - 1;
    if (idx >= 0 && idx <= 3) terapkanGate(idx);
  }

  server.send(200, "application/json", "{\"ok\":true,\"gate\":\"" + gateArg + "\"}");
}

// Handler GET /api/oled?gate=1..4|all&aksi=default|pattern atau &l1=...&l2=...&l3=...
void handleApiOled() {
  kirimHeaderCors();
  autoTestAktif = false;

  String gateArg = server.hasArg("gate") ? server.arg("gate") : "all";
  String aksiArg = server.hasArg("aksi") ? server.arg("aksi") : "";
  aksiArg.toLowerCase();

  auto terapkanOled = [&](int idx) {
    if (aksiArg == "default") {
      oledMode[idx] = "DEFAULT";
      oledLine1[idx] = "";
      oledLine2[idx] = "";
      oledLine3[idx] = "";
    } else if (aksiArg == "pattern") {
      oledMode[idx] = "PATTERN";
    } else {
      oledMode[idx] = "CUSTOM";
      oledLine1[idx] = server.hasArg("l1") ? server.arg("l1") : "UJI OLED";
      oledLine2[idx] = server.hasArg("l2") ? server.arg("l2") : NAMA_GERBANG[idx];
      oledLine3[idx] = server.hasArg("l3") ? server.arg("l3") : "OK";
    }
    oledPerluUpdate[idx] = true;
  };

  if (gateArg == "all") {
    for (int i = 0; i < 4; i++) terapkanOled(i);
  } else {
    int idx = gateArg.toInt() - 1;
    if (idx >= 0 && idx <= 3) terapkanOled(idx);
  }

  server.send(200, "application/json", "{\"ok\":true,\"gate\":\"" + gateArg + "\"}");
}

// Handler GET /api/selftest?aksi=all_on|all_off|cycle|stop
void handleApiSelfTest() {
  kirimHeaderCors();
  String aksi = server.hasArg("aksi") ? server.arg("aksi") : "all_on";
  aksi.toLowerCase();

  if (aksi == "all_on") {
    nyalakanSemuaKomponen();
  } else if (aksi == "all_off") {
    matikanSemuaKomponen();
  } else if (aksi == "cycle") {
    autoTestAktif = true;
    langkahAutoTest = 0;
    waktuLangkahAutoTest = 0; // Langsung eksekusi tahap pertama
    Serial.println("[AUTO-TEST] Siklus uji otomatis dimulai.");
  } else if (aksi == "stop") {
    autoTestAktif = false;
    Serial.println("[AUTO-TEST] Siklus uji otomatis dihentikan.");
  }

  server.send(200, "application/json", "{\"ok\":true,\"aksi\":\"" + aksi + "\",\"autoTest\":" + String(autoTestAktif ? "true" : "false") + "}");
}

// Handler GET /api/reset-btn untuk mengenolkan penghitung tombol fisik
void handleApiResetBtn() {
  kirimHeaderCors();
  for (int i = 0; i < 4; i++) jumlahTekanBtn[i] = 0;
  server.send(200, "application/json", "{\"ok\":true}");
}

// Handler OPTIONS untuk preflight CORS browser modern
void handleOptions() {
  kirimHeaderCors();
  server.send(204);
}

// Handler GET / halaman informasi singkat jika diakses langsung via browser
void handleRoot() {
  kirimHeaderCors();
  String html = "<!DOCTYPE html><html><head><meta charset='utf-8'><title>ESP32 Uji IoT</title></head>"
                "<body style='font-family:sans-serif;background:#0f172a;color:#e2e8f0;padding:24px;'>"
                "<h2>ESP32 Hardware Test Server Aktif</h2>"
                "<p>IP Aktif: <b>" + ipAktif + "</b></p>"
                "<p>Buka file <code>monitor_uji_komponen.html</code> di browser lalu masukkan IP di atas.</p>"
                "<p>Endpoint JSON: <a style='color:#38bdf8' href='/api/status'>/api/status</a></p>"
                "</body></html>";
  server.send(200, "text/html", html);
}

// =========================================================================
// INISIALISASI KONEKSI WI-FI (STA DENGAN FALLBACK ACCESS POINT)
// =========================================================================
void inisialisasiWifi() {
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASS);
  Serial.printf("[Wi-Fi] Menghubungkan ke '%s'", WIFI_SSID);

  unsigned long mulai = millis();
  while (WiFi.status() != WL_CONNECTED && (millis() - mulai) < 10000UL) {
    delay(300);
    Serial.print(".");
  }

  if (WiFi.status() == WL_CONNECTED) {
    modeAccessPoint = false;
    ipAktif = WiFi.localIP().toString();
    Serial.printf("\n[Wi-Fi] TERHUBUNG! IP ESP32 = http://%s\n", ipAktif.c_str());
  } else {
    // Jika router Wi-Fi tidak tersedia, aktifkan hotspot mandiri pada ESP32
    modeAccessPoint = true;
    WiFi.mode(WIFI_AP);
    WiFi.softAP(AP_SSID, AP_PASS);
    ipAktif = WiFi.softAPIP().toString();
    Serial.printf("\n[Wi-Fi] Gagal ke router -> Mode AP Aktif! SSID='%s' PASS='%s' IP=http://%s\n",
                  AP_SSID, AP_PASS, ipAktif.c_str());
  }
}

// =========================================================================
// SETUP — INISIALISASI SELURUH KOMPONEN PERANGKAT KERAS
// =========================================================================
void setup() {
  Serial.begin(115200);
  delay(200);
  Serial.println("\n=======================================================");
  Serial.println("  ESP32 UJI MANDIRI SELURUH KOMPONEN IOT (NON-SPCT)    ");
  Serial.println("=======================================================");

  // 1. Inisialisasi 2x IC Shift Register SN74HC595N (12 LED MKH)
  pinMode(PIN_SR_DATA, OUTPUT);
  pinMode(PIN_SR_CLOCK, OUTPUT);
  pinMode(PIN_SR_LATCH, OUTPUT);
  // Uji nyala sekilas semua 12 LED saat boot selama 400ms agar mudah dicek secara visual
  kirimKe74HC595(0x0FFF);
  delay(400);
  kirimKe74HC595(0x0000);
  Serial.println("[LED MKH] 2x SN74HC595N siap (uji kedip boot selesai).");

  // 2. Inisialisasi 4 Sensor Ultrasonik HC-SR04
  for (int i = 0; i < 4; i++) {
    pinMode(TRIG_PIN[i], OUTPUT);
    digitalWrite(TRIG_PIN[i], LOW);
    pinMode(ECHO_PIN[i], INPUT);
    dataUS[i] = {0, -1.0, "INIT"};
  }
  Serial.println("[HC-SR04] 4 sensor ultrasonik siap.");

  // 3. Inisialisasi 4 Push Button (INPUT_PULLUP)
  for (int i = 0; i < 4; i++) {
    pinMode(PIN_BTN[i], INPUT_PULLUP);
  }
  Serial.println("[BUTTON] 4 push button siap.");

  // 4. Inisialisasi 4 Motor Servo Gerbang (posisi awal tertutup)
  ESP32PWM::allocateTimer(0);
  ESP32PWM::allocateTimer(1);
  ESP32PWM::allocateTimer(2);
  ESP32PWM::allocateTimer(3);
  for (int i = 0; i < 4; i++) {
    servos[i].setPeriodHertz(50);
    servos[i].attach(PIN_SERVO[i], 500, 2400);
    sudutSekarang[i] = SUDUT_TURUN[i];
    sudutTarget[i]   = SUDUT_TURUN[i];
    servos[i].write(sudutSekarang[i]);
  }
  Serial.println("[SERVO] 4 motor servo siap pada sudut tertutup.");

  // 5. Inisialisasi Bus I2C + 4 Layar OLED SSD1306 via TCA9548A
  Wire.begin(I2C_SDA_PIN, I2C_SCL_PIN);
  Wire.setClock(100000);
  for (int i = 0; i < 4; i++) {
    pilihKanalOLED(i);
    delay(20);
    if (oled.begin(SSD1306_SWITCHCAPVCC, OLED_ADDR)) {
      oledSiap[i] = true;
      Serial.printf("[OLED %d] Kanal %d SIAP.\n", i + 1, i);
    } else {
      oledSiap[i] = false;
      Serial.printf("[OLED %d] Kanal %d GAGAL terdeteksi!\n", i + 1, i);
    }
  }

  // 6. Hubungkan Wi-Fi (atau aktifkan AP fallback) dan tampilkan IP di semua OLED
  inisialisasiWifi();
  for (int i = 0; i < 4; i++) {
    oledPerluUpdate[i] = true;
    renderOled(i);
  }

  // 7. Daftarkan seluruh rute HTTP REST API
  server.on("/", HTTP_GET, handleRoot);
  server.on("/api/status", HTTP_GET, handleApiStatus);
  server.on("/api/led", HTTP_GET, handleApiLed);
  server.on("/api/servo", HTTP_GET, handleApiServo);
  server.on("/api/oled", HTTP_GET, handleApiOled);
  server.on("/api/selftest", HTTP_GET, handleApiSelfTest);
  server.on("/api/reset-btn", HTTP_GET, handleApiResetBtn);

  // Preflight CORS untuk semua endpoint
  server.on("/api/status", HTTP_OPTIONS, handleOptions);
  server.on("/api/led", HTTP_OPTIONS, handleOptions);
  server.on("/api/servo", HTTP_OPTIONS, handleOptions);
  server.on("/api/oled", HTTP_OPTIONS, handleOptions);
  server.on("/api/selftest", HTTP_OPTIONS, handleOptions);
  server.on("/api/reset-btn", HTTP_OPTIONS, handleOptions);

  server.begin();
  Serial.println("[HTTP] WebServer port 80 siap menerima koneksi dari monitor_uji_komponen.html.");
}

// =========================================================================
// LOOP UTAMA — NON-BLOCKING
// =========================================================================
void loop() {
  // Layani permintaan HTTP dari browser HTML monitor
  server.handleClient();

  // Jalankan pembacaan sensor ultrasonik bergiliran
  updateSensorUltrasonik();

  // Jalankan pembacaan 4 tombol fisik
  bacaPushButtons();

  // Jalankan langkah uji siklus otomatis jika sedang aktif
  updateAutoTest();

  // Perbarui gerakan halus 4 servo
  updateGerakServo();

  // Perbarui 12 LED MKH melalui 2x SN74HC595N
  updateLedMkh();

  // Gambar ulang OLED yang berubah
  for (int i = 0; i < 4; i++) {
    if (oledPerluUpdate[i]) {
      renderOled(i);
      oledPerluUpdate[i] = false;
    }
  }
}
