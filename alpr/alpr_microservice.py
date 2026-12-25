"""
=============================================================================
MODUL EDGE AI MICROSERVICE — AUTOMATIC LICENSE PLATE RECOGNITION (ALPR)
SISTEM PARKIR CERDAS TERINTEGRASI AIOT (SPCT AIOT)
=============================================================================
Peran Komponen:
  - Berjalan sebagai Microservice mandiri pada perangkat Edge (Laptop Gerbang)
  - Melayani REST API HTTP pada port 5001 (menggunakan ThreadingHTTPServer standar)
  - Mengelola siklus hidup kamera (Hot Standby -> Active Scan -> Auto-Off 3 Detik)
  - Pipeline Deteksi 2-Stage:
      Stage 1 : YOLOv11s Bounding Box Detector (yolo_plate_exp_c_best.pt)
      Stage 2 : Image Cropping & OpenCV Padding Enhancement
      Stage 3 : TrOCR Indonesian Character Recognition (VisionEncoderDecoder)
      Stage 4 : Post-Processing Regex TNKB & Ambiguity Disambiguation
  - Terintegrasi dengan Central Server (Spring Boot PC port 8081)

Endpoints REST API:
  - GET  /health               : Status kesiapan layanan, kamera aktif & model AI
  - GET  /api/alpr/status      : Status lengkap microservice ALPR & kamera aktif
  - GET  /api/alpr/video_feed  : Siaran langsung MJPEG dari kamera gerbang untuk Dashboard Web
  - GET  /api/alpr/frame       : Cuplikan gambar JPEG terbaru dari kamera gerbang
  - POST /api/alpr/scan        : Pemicu on-demand pemindaian plat (Masuk / Keluar)
  - POST /api/alpr/stop        : Pembatalan paksa proses pemindaian aktif
=============================================================================
"""

import sys
import os
import subprocess
import time
import json
import re
import threading
import contextlib
from pathlib import Path
from datetime import datetime
from http.server import HTTPServer, BaseHTTPRequestHandler
from socketserver import ThreadingMixIn
import urllib.request
import urllib.parse

# Memastikan standar encoding output konsol Windows adalah UTF-8
if hasattr(sys.stdout, 'reconfigure'):
    try:
        sys.stdout.reconfigure(encoding='utf-8', errors='replace')
        sys.stderr.reconfigure(encoding='utf-8', errors='replace')
    except Exception:
        pass

# ─── 0. PENGALIHAN OTOMATIS KE ENVIRONMENT PYTHON GPU CUDA ─────────────────────
def _ensure_cuda_python_env():
    """Mengalihkan eksekusi otomatis ke environment Conda 'pytorch' (CUDA GPU) bila dijalankan dari Python CPU-only."""
    if os.environ.get("SPCT_CUDA_REEXEC") == "1":
        return

    try:
        import torch as _probe_torch
        if _probe_torch.cuda.is_available():
            return
    except Exception:
        pass

    # Daftar kandidat path interpreter Python yang memiliki PyTorch CUDA GPU
    env_name = os.environ.get("SPCT_CUDA_ENV", "pytorch")
    user_home = Path.home()
    candidates = [
        user_home / "miniconda3" / "envs" / env_name / "python.exe",
        user_home / "anaconda3" / "envs" / env_name / "python.exe",
        Path("C:/ProgramData/miniconda3/envs") / env_name / "python.exe",
        Path("C:/miniconda3/envs") / env_name / "python.exe",
    ]

    current_exe = Path(sys.executable).resolve()
    for candidate in candidates:
        if candidate.exists() and candidate.resolve() != current_exe:
            print(f"[ALPR GPU] Python aktif ({current_exe}) belum mendukung CUDA GPU.")
            print(f"[ALPR GPU] Mengalihkan otomatis ke Python GPU CUDA: {candidate}")
            child_env = os.environ.copy()
            child_env["SPCT_CUDA_REEXEC"] = "1"
            exit_code = subprocess.call([str(candidate), str(Path(__file__).resolve()), *sys.argv[1:]], env=child_env)
            sys.exit(exit_code)

_ensure_cuda_python_env()

# Import OpenCV dan NumPy untuk manipulasi citra
import cv2
import numpy as np

# ─── 1. PEMERIKSAAN DEPENDENSI DEEP LEARNING (TORCH, ULTRALYTICS, TROCR) ──────
TORCH_AVAILABLE = False
TROCR_AVAILABLE = False
YOLO_AVAILABLE = False

try:
    import torch
    from PIL import Image
    TORCH_AVAILABLE = True
except ImportError:
    pass

try:
    from ultralytics import YOLO
    YOLO_AVAILABLE = True
except ImportError:
    pass

try:
    from transformers import TrOCRProcessor, VisionEncoderDecoderModel
    TROCR_AVAILABLE = True
except ImportError:
    pass

# Batasi jumlah thread PyTorch agar CPU laptop tidak tersedot 100%
if TORCH_AVAILABLE:
    torch.set_num_threads(max(1, (os.cpu_count() or 4) // 2))

# ─── 2. KONFIGURASI DIREKTORI & FILE ──────────────────────────────────────────
BASE_DIR = Path(__file__).resolve().parent
CONFIG_PATH = BASE_DIR / "alpr_config.json"
YOLO_WEIGHT_PATH = BASE_DIR / "Plate Detector Weight" / "yolo_plate_exp_c_best.pt"
TROCR_DIR_PATH = BASE_DIR / "OCR Extraction Text Weight EXP 2"
SCREENSHOTS_DIR = BASE_DIR / "hasil_tangkapan_kamera"
SCREENSHOTS_DIR.mkdir(exist_ok=True)
LOG_CSV_PATH = BASE_DIR / "riwayat_deteksi.csv"

# Fallback ke bobot Exp-B jika Exp-C tidak ada
if not YOLO_WEIGHT_PATH.exists():
    fallback_b = BASE_DIR / "Plate Detector Weight" / "yolo_plate_exp_b_best.pt"
    if fallback_b.exists():
        YOLO_WEIGHT_PATH = fallback_b

# ─── 3. PEMBACAAN FILE KONFIGURASI ─────────────────────────────────────────────
DEFAULT_CONFIG = {
    # Alamat host default server REST API penerima request HTTP milik ALPR (0.0.0.0 = seluruh interface jaringan)
    "server_host": "0.0.0.0",
    "server_port": 5001,
    "spring_boot_url": "http://localhost:8081",
    "camera_index": 0,
    "scan_timeout_sec": 15,
    "auto_off_delay_sec": 3.0,
    "yolo_conf_threshold": 0.45,
    "yolo_imgsz": 384,
    "default_flip_mode": None,
    "show_opencv_window": False,
    "show_hud_overlay": False
}

def load_config():
    """Membaca konfigurasi dari alpr_config.json dengan nilai default cadangan."""
    if CONFIG_PATH.exists():
        try:
            with open(CONFIG_PATH, "r", encoding="utf-8") as f:
                loaded = json.load(f)
                return {**DEFAULT_CONFIG, **loaded}
        except Exception as e:
            print(f"[CONFIG] Gagal memuat file konfigurasi: {e}. Menggunakan konfigurasi default.")
    return DEFAULT_CONFIG

APP_CONFIG = load_config()

# Pola Regex TNKB Indonesia dan Peta Disambiguasi Karakter
DIGIT_TO_CHAR = {'0': 'O', '1': 'I', '2': 'Z', '4': 'A', '5': 'S', '6': 'G', '8': 'B'}
CHAR_TO_DIGIT = {'O': '0', 'I': '1', 'Z': '2', 'A': '4', 'S': '5', 'G': '6', 'B': '8', 'Q': '0'}
TNKB_PATTERN = re.compile(r'^([A-Z]{1,2})\s*([0-9]{1,4})\s*([A-Z]{1,3})$')

# ─── 4. ALGORITMA POST-PROCESSING TNKB INDONESIA ──────────────────────────────
def _try_segment(chars, p_end, n_end):
    """Mencoba segmentasi prefix huruf, angka nomor, dan suffix huruf TNKB."""
    n = len(chars)
    if not (1 <= p_end + 1 <= 2):
        return None, 0
    if not (1 <= n_end - p_end <= 4):
        return None, 0
    if not (1 <= n - n_end - 1 <= 3):
        return None, 0

    result = list(chars)
    changes = 0

    # Prefix: Harus huruf alfabet
    for i in range(0, p_end + 1):
        c = result[i]
        if c.isdigit():
            new = DIGIT_TO_CHAR.get(c, c)
            result[i] = new
            if new != c:
                changes += 1

    # Nomor Polisi: Harus digit angka
    for i in range(p_end + 1, n_end + 1):
        c = result[i]
        if c.isalpha():
            new = CHAR_TO_DIGIT.get(c, c)
            result[i] = new
            if new != c:
                changes += 1

    # Suffix: Harus huruf alfabet
    for i in range(n_end + 1, n):
        c = result[i]
        if c.isdigit():
            new = DIGIT_TO_CHAR.get(c, c)
            result[i] = new
            if new != c:
                changes += 1

    return ''.join(result), changes


def correct_char_ambiguity(text_raw):
    """Memperbaiki karakter ambigu berdasarkan aturan plat nomor kepolisian Indonesia."""
    clean = re.sub(r'[^A-Z0-9]', '', text_raw.upper())
    n = len(clean)
    if n < 4 or n > 9:
        return clean

    max_changes = 1 if n >= 8 else 2
    chars = list(clean)
    best_candidate = None
    best_changes = float('inf')

    for p_end in range(0, 2):
        for n_end in range(p_end + 1, p_end + 5):
            if n_end >= n:
                continue
            cand, chg = _try_segment(chars, p_end, n_end)
            if cand is not None and TNKB_PATTERN.match(cand) and chg < best_changes and chg <= max_changes:
                best_changes = chg
                best_candidate = cand

    return best_candidate if best_candidate is not None else clean


def validate_tnkb(text):
    """Memvalidasi apakah string memenuhi standar plat nomor Indonesia."""
    clean = re.sub(r'[^A-Z0-9]', '', text.upper())
    m = TNKB_PATTERN.match(clean)
    return (True, m.groups()) if m else (False, None)


def postprocess_plate(raw_text):
    """Menghasilkan teks plat akhir yang bersih, terformat [Daerah] [Nomor] [Seri], dan valid."""
    cleaned = re.sub(r'[^A-Z0-9]', '', raw_text.upper())
    corrected = correct_char_ambiguity(cleaned)
    is_valid, groups = validate_tnkb(corrected)
    # Standarisasi pemisahan spasi TNKB resmi: [Kode Daerah] [Nomor Polisi] [Seri Wilayah]
    formatted = f"{groups[0]} {groups[1]} {groups[2]}" if groups else corrected
    return {
        'raw': raw_text,
        'final': formatted,
        'formatted': formatted,
        'valid': is_valid,
        'groups': groups
    }


def crop_plate(frame_bgr, xyxy, pad_x_pct=0.04, pad_y_pct=0.04):
    """Memotong area plat nomor dari frame kamera dengan padding ketat agar tidak menangkap emblem/bemper."""
    h, w = frame_bgr.shape[:2]
    x1, y1, x2, y2 = xyxy
    bw = x2 - x1
    bh = y2 - y1

    pad_x = int(bw * pad_x_pct)
    pad_y = int(bh * pad_y_pct)

    x1 = max(0, x1 - pad_x)
    y1 = max(0, y1 - pad_y)
    x2 = min(w, x2 + pad_x)
    y2 = min(h, y2 + pad_y)

    crop_bgr = frame_bgr[y1:y2, x1:x2]
    crop_rgb = cv2.cvtColor(crop_bgr, cv2.COLOR_BGR2RGB)
    return crop_rgb, (x1, y1, x2, y2)


# ─── 5. KELAS MESIN AI ALPR EDGE ──────────────────────────────────────────────
class AlprMicroserviceEngine:
    """Kelas pengelola model AI YOLO & TrOCR serta status operasional kamera dengan prioritas GPU CUDA."""
    def __init__(self):
        self.gpu_name = None
        if TORCH_AVAILABLE and torch.cuda.is_available():
            # Mengikat eksekusi inferensi secara eksplisit ke GPU NVIDIA utama (cuda:0)
            torch.cuda.set_device(0)
            torch.backends.cudnn.benchmark = True
            self.device = "cuda:0"
            self.yolo_device = 0
            try:
                self.gpu_name = torch.cuda.get_device_name(0)
                vram_gb = torch.cuda.get_device_properties(0).total_memory / (1024**3)
                print(f"[ALPR GPU] ✅ Akselerasi GPU Aktif: {self.gpu_name} ({vram_gb:.1f} GB VRAM) — CUDA {torch.version.cuda}")
            except Exception as e_gpu:
                print(f"[ALPR GPU] ✅ Akselerasi GPU CUDA Aktif: {e_gpu}")
        else:
            self.device = "cpu"
            self.yolo_device = "cpu"
            print("[ALPR CPU] ⚠️ Peringatan: CUDA GPU tidak terdeteksi pada Python ini, jatuh kembali ke mode CPU.")

        self.yolo_model = None
        self.trocr_processor = None
        self.trocr_model = None
        self.is_simulation_mode = not (YOLO_AVAILABLE and TROCR_AVAILABLE)

        # Inisialisasi model deep learning jika dependensi tersedia
        if not self.is_simulation_mode and YOLO_WEIGHT_PATH.exists() and TROCR_DIR_PATH.exists():
            try:
                print(f"[ALPR] Memuat bobot YOLOv11s: {YOLO_WEIGHT_PATH.name} ({self.device.upper()})...")
                self.yolo_model = YOLO(str(YOLO_WEIGHT_PATH))
                if self.device.startswith("cuda"):
                    try:
                        self.yolo_model.to(self.device)
                        # Fusi layer Conv+BN untuk mempercepat inferensi GPU tanpa mengurangi akurasi
                        self.yolo_model.fuse()
                        # Pemanasan (warmup) kernel CUDA pada GPU agar pemindaian pertama langsung responsif
                        dummy_frame = np.zeros((384, 384, 3), dtype=np.uint8)
                        self.yolo_model(dummy_frame, imgsz=384, verbose=False, device=self.yolo_device)
                    except Exception as e_warm:
                        print(f"[ALPR GPU WARNING] Warmup YOLO GPU dilewati: {e_warm}")
                print(f"[ALPR] Memuat bobot TrOCR: {TROCR_DIR_PATH.name} ({self.device.upper()})...")
                self.trocr_processor = TrOCRProcessor.from_pretrained(str(TROCR_DIR_PATH))
                self.trocr_model = VisionEncoderDecoderModel.from_pretrained(str(TROCR_DIR_PATH)).to(self.device)
                self.trocr_model.eval()
                print(f"[ALPR] Model AI YOLO & TrOCR berhasil dimuat penuh pada {self.gpu_name or self.device.upper()}!")
            except Exception as e:
                print(f"[ALPR WARNING] Gagal menginisialisasi model deep learning: {e}")
                self.is_simulation_mode = True
        else:
            print("[ALPR INFO] Mode simulasi diaktifkan (dependensi atau bobot model deep learning belum lengkap).")

        # Status Operasional Microservice
        self.state_lock = threading.Lock()
        self.current_state = "STANDBY"  # "STANDBY", "SCANNING", "SUCCESS", "TIMEOUT"
        self.active_gate = "MASUK"
        self.active_vehicle_type = "MOBIL"
        self.scan_start_time = 0
        self.scan_timeout_sec = APP_CONFIG.get("scan_timeout_sec", 15)
        self.last_detection_result = None
        self.scan_event = threading.Event()
        self.trigger_wake_event = threading.Event()
        self.camera_active = False
        # Status koneksi fisik kamera dan buffer frame JPEG untuk streaming ke Dashboard Web
        self.camera_open = False
        self.frame_lock = threading.Lock()
        self.latest_jpeg_bytes = None
        self.latest_frame_time = 0.0

    def get_active_camera_id(self):
        """Memetakan posisi gerbang dan jenis kendaraan aktif ke ID kamera ANPR (misal PG-IN-MOB)."""
        arah_kode = "OUT" if str(self.active_gate).upper() == "KELUAR" else "IN"
        jenis_kode = "MOT" if str(self.active_vehicle_type).upper() == "MOTOR" else "MOB"
        return f"PG-{arah_kode}-{jenis_kode}"

    def update_stream_frame(self, frame_bgr, quality=62):
        """Mengodekan frame OpenCV terbaru ke format JPEG terkompresi ringan (~640px) agar mulus melintasi Wi-Fi LAN."""
        try:
            # Perkecil dimensi frame stream maksimal lebar 640px dengan INTER_LINEAR (hemat ~70% bandwidth Wi-Fi, AI tetap pakai frame penuh)
            h, w = frame_bgr.shape[:2]
            if w > 640:
                scale = 640.0 / float(w)
                stream_frame = cv2.resize(frame_bgr, (640, int(h * scale)), interpolation=cv2.INTER_LINEAR)
            else:
                stream_frame = frame_bgr

            # Encode citra BGR menjadi byte JPEG
            ok, encoded = cv2.imencode('.jpg', stream_frame, [int(cv2.IMWRITE_JPEG_QUALITY), quality])
            if ok:
                with self.frame_lock:
                    self.latest_jpeg_bytes = encoded.tobytes()
                    self.latest_frame_time = time.time()
        except Exception:
            pass

    def get_latest_jpeg(self):
        """Mengambil salinan aman byte JPEG frame terakhir beserta timestamp pembaruannya."""
        with self.frame_lock:
            return self.latest_jpeg_bytes, self.latest_frame_time

    def get_status_payload(self):
        """Menyusun payload JSON status operasional microservice ALPR dan kamera aktif."""
        with self.state_lock:
            last_det = None
            if self.last_detection_result is not None:
                last_det = {
                    "platNomor": self.last_detection_result.get("platNomor"),
                    "formatted": self.last_detection_result.get("formatted"),
                    "confidence": self.last_detection_result.get("confidence"),
                    "timestamp": self.last_detection_result.get("timestamp")
                }
            return {
                "status": "ONLINE",
                "service": "SPCT AIoT - Edge ALPR Microservice",
                "state": self.current_state,
                "cameraOpen": self.camera_open,
                "activeGate": self.active_gate,
                "activeVehicleType": self.active_vehicle_type,
                "activeCameraId": self.get_active_camera_id(),
                "device": self.device.upper(),
                "gpuName": self.gpu_name,
                "simulationMode": self.is_simulation_mode,
                "lastDetection": last_det,
                "timestamp": datetime.now().isoformat()
            }

    def is_ready(self):
        """Memeriksa kesiapan operasional mesin AI."""
        return True

    def recognize_crop(self, crop_rgb):
        """Membaca teks dari gambar crop plat menggunakan TrOCR."""
        if self.is_simulation_mode or self.trocr_model is None:
            # Fallback simulasi plat realistis
            dummy_numbers = f"{int(time.time() * 1000) % 9000 + 1000}"
            dummy_plate = f"B {dummy_numbers} SPCT"
            return postprocess_plate(dummy_plate)

        try:
            # Gunakan greedy decoding (num_beams=1) + CUDA FP16 autocast di GPU (~2-3x lebih cepat: ~100-150ms)
            pil_img = Image.fromarray(crop_rgb)
            pixel_values = self.trocr_processor(pil_img, return_tensors="pt").pixel_values.to(self.device, non_blocking=True)
            amp_ctx = torch.amp.autocast('cuda', dtype=torch.float16) if self.device == 'cuda' else contextlib.nullcontext()
            with torch.inference_mode(), amp_ctx:
                generated_ids = self.trocr_model.generate(
                    pixel_values,
                    max_new_tokens=12,
                    num_beams=1,
                    repetition_penalty=1.05
                )
            raw_text = self.trocr_processor.batch_decode(generated_ids, skip_special_tokens=True)[0]
            pp = postprocess_plate(raw_text)

            # Fallback jika hanya membaca angka pajak baris bawah atau format TNKB belum valid
            if (pp['final'].replace(' ', '').isdigit() or not pp['valid']) and crop_rgb.shape[0] >= 30:
                top_h = int(crop_rgb.shape[0] * 0.75)
                top_crop = crop_rgb[:top_h, :]
                top_pil = Image.fromarray(top_crop)
                top_pixels = self.trocr_processor(top_pil, return_tensors="pt").pixel_values.to(self.device, non_blocking=True)
                with torch.inference_mode(), amp_ctx:
                    top_ids = self.trocr_model.generate(
                        top_pixels,
                        max_new_tokens=12,
                        num_beams=1,
                        repetition_penalty=1.05
                    )
                top_raw = self.trocr_processor.batch_decode(top_ids, skip_special_tokens=True)[0]
                top_pp = postprocess_plate(top_raw)
                if top_pp['valid'] or (any(c.isalpha() for c in top_pp['final']) and len(top_pp['final'].replace(' ', '')) >= 4):
                    pp = top_pp

            return pp
        except Exception as e:
            print(f"[OCR ERROR] {e}")
            return {'raw': '', 'final': 'ERROR', 'formatted': 'ERROR', 'valid': False, 'groups': None}

    def start_scan_trigger(self, gerbang="MASUK", jenis="MOBIL", timeout_sec=15):
        """Memulai sesi pemindaian on-demand saat dipicu oleh Kiosk / Central Core."""
        with self.state_lock:
            self.current_state = "SCANNING"
            self.active_gate = gerbang.upper()
            self.active_vehicle_type = jenis.upper()
            self.scan_start_time = time.time()
            self.scan_timeout_sec = timeout_sec
            self.last_detection_result = None
            self.scan_event.clear()
            # Bangunkan thread inferensi AI seketika (< 1 ms) tanpa menunggu polling tidur
            self.trigger_wake_event.set()

        print(f"\n[TRIGGER DITERIMA] Gerbang: {self.active_gate} | Kendaraan: {self.active_vehicle_type} | Timeout: {timeout_sec}s")
        print("  -> Kamera diaktifkan, memindai plat nomor...")

        # Menunggu hingga plat terdeteksi atau timeout
        completed = self.scan_event.wait(timeout=timeout_sec + 1.0)

        with self.state_lock:
            if completed and self.last_detection_result is not None:
                res = self.last_detection_result
                return {
                    "status": "SUKSES",
                    "platNomor": res["platNomor"],
                    "formatted": res.get("formatted", res["platNomor"]),
                    "jenisKendaraan": self.active_vehicle_type,
                    "gerbang": self.active_gate,
                    "confidence": res.get("confidence", 0.95),
                    "waktuEksekusiMs": res.get("waktuEksekusiMs", 500),
                    "pesan": f"Plat nomor {res['platNomor']} berhasil dideteksi."
                }
            else:
                self.current_state = "TIMEOUT"
                return {
                    "status": "TIMEOUT",
                    "platNomor": None,
                    "jenisKendaraan": self.active_vehicle_type,
                    "gerbang": self.active_gate,
                    "confidence": 0.0,
                    "waktuEksekusiMs": int((time.time() - self.scan_start_time) * 1000),
                    "pesan": f"Waktu pemindaian ({timeout_sec} detik) habis. Plat nomor tidak terdeteksi."
                }

    def record_success_detection(self, plate_result, yolo_conf, elapsed_ms, crop_rgb=None):
        """Mencatat deteksi sukses dan membangunkan thread HTTP pemicu."""
        with self.state_lock:
            if self.current_state != "SCANNING":
                return

            self.current_state = "SUCCESS"
            self.last_detection_result = {
                "platNomor": plate_result["final"],
                "formatted": plate_result["formatted"],
                "confidence": round(float(yolo_conf), 2),
                "waktuEksekusiMs": int(elapsed_ms),
                "timestamp": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
                "crop_rgb": crop_rgb
            }
            self.scan_event.set()

        # Simpan rekaman deteksi ke CSV log
        try:
            write_header = not LOG_CSV_PATH.exists()
            with open(LOG_CSV_PATH, 'a', encoding='utf-8') as f:
                if write_header:
                    f.write("Waktu,Plat_Nomor,Jenis_Kendaraan,Gerbang,Confidence_YOLO,Durasi_Ms\n")
                f.write(f'"{datetime.now().strftime("%Y-%m-%d %H:%M:%S")}","{plate_result["formatted"]}","{self.active_vehicle_type}","{self.active_gate}",{yolo_conf:.2f},{elapsed_ms:.0f}\n')
        except Exception as e:
            print(f"[CSV LOG ERROR] Gagal menulis ke CSV: {e}")

        print(f"🎯 [TERDETEKSI] Plat: {plate_result['formatted']} | Conf: {yolo_conf:.2f} | Durasi: {elapsed_ms:.0f}ms")


# Instansiasi singleton engine ALPR
ALPR_ENGINE = AlprMicroserviceEngine()
# Sinyal penghentian bersih lintas-thread (Ctrl+C pada mode headless tanpa jendela OpenCV)
SHUTDOWN_EVENT = threading.Event()


# ─── 6. HANDLER SERVER HTTP REST API (THREADING) ──────────────────────────────
class ThreadingHTTPServer(ThreadingMixIn, HTTPServer):
    """Server HTTP multi-thread untuk menangani request REST bersamaan."""
    daemon_threads = True


class AlprHttpHandler(BaseHTTPRequestHandler):
    """Handler endpoint REST API untuk melayani komunikasi dengan Central Core."""

    def _set_cors_headers(self, status_code=200, content_type="application/json"):
        """Menambahkan header CORS lengkap untuk komunikasi lintas domain."""
        self.send_response(status_code)
        self.send_header("Content-Type", content_type)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
        self.end_headers()

    def do_OPTIONS(self):
        """Menanggapi preflight check OPTIONS dari browser web."""
        self._set_cors_headers(200)

    def do_GET(self):
        """Menangani permintaan HTTP GET (Status, Health Check, Snapshot JPEG, dan Live MJPEG Stream)."""
        parsed_url = urllib.parse.urlparse(self.path)
        path = parsed_url.path

        if path in ["/health", "/api/alpr/status", "/"]:
            res = ALPR_ENGINE.get_status_payload()
            self._set_cors_headers(200)
            self.wfile.write(json.dumps(res, indent=2).encode('utf-8'))

        elif path == "/api/alpr/frame":
            # Mengembalikan satu frame JPEG terbaru sebagai snapshot kamera gerbang
            jpeg_bytes, _ = ALPR_ENGINE.get_latest_jpeg()
            if jpeg_bytes is None:
                self._set_cors_headers(503)
                self.wfile.write(json.dumps({"error": "Frame kamera belum tersedia"}).encode('utf-8'))
                return
            self.send_response(200)
            self.send_header("Content-Type", "image/jpeg")
            self.send_header("Content-Length", str(len(jpeg_bytes)))
            self.send_header("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0")
            self.send_header("Access-Control-Allow-Origin", "*")
            self.end_headers()
            try:
                self.wfile.write(jpeg_bytes)
            except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError, OSError):
                pass

        elif path == "/api/alpr/video_feed":
            # Mengalirkan video MJPEG secara real-time untuk ditampilkan di menu Operasional Gerbang Dashboard
            self.send_response(200)
            self.send_header("Content-Type", "multipart/x-mixed-replace; boundary=frame")
            self.send_header("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0")
            self.send_header("Pragma", "no-cache")
            self.send_header("Access-Control-Allow-Origin", "*")
            self.end_headers()

            last_sent_time = 0.0
            try:
                while not SHUTDOWN_EVENT.is_set():
                    jpeg_bytes, frame_time = ALPR_ENGINE.get_latest_jpeg()
                    if jpeg_bytes is not None and frame_time != last_sent_time:
                        last_sent_time = frame_time
                        header = (
                            b"--frame\r\n"
                            b"Content-Type: image/jpeg\r\n"
                            + f"Content-Length: {len(jpeg_bytes)}\r\n\r\n".encode("ascii")
                        )
                        self.wfile.write(header)
                        self.wfile.write(jpeg_bytes)
                        self.wfile.write(b"\r\n")
                        self.wfile.flush()
                    time.sleep(0.045)
            except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError, OSError):
                # Klien browser menutup tab atau memutus koneksi stream secara normal
                pass

        else:
            self._set_cors_headers(404)
            self.wfile.write(json.dumps({"error": "Endpoint tidak ditemukan"}).encode('utf-8'))

    def do_POST(self):
        """Menangani permintaan HTTP POST (Pemicu Pemindaian Kamera)."""
        parsed_url = urllib.parse.urlparse(self.path)
        path = parsed_url.path

        # Membaca body request jika ada
        content_length = int(self.headers.get('Content-Length', 0))
        body_data = {}
        if content_length > 0:
            try:
                body_bytes = self.rfile.read(content_length)
                body_data = json.loads(body_bytes.decode('utf-8'))
            except Exception:
                body_data = {}

        # Parsing query params sebagai fallback
        query_params = urllib.parse.parse_qs(parsed_url.query)

        if path == "/api/alpr/scan":
            gerbang = body_data.get("gerbang") or query_params.get("gerbang", ["MASUK"])[0]
            jenis = body_data.get("jenis") or query_params.get("jenis", ["MOBIL"])[0]
            timeout = int(body_data.get("timeout") or query_params.get("timeout", [15])[0])

            # Jalankan siklus pemindaian kamera on-demand
            scan_result = ALPR_ENGINE.start_scan_trigger(gerbang=gerbang, jenis=jenis, timeout_sec=timeout)

            status_http = 200 if scan_result["status"] == "SUKSES" else (408 if scan_result["status"] == "TIMEOUT" else 500)
            self._set_cors_headers(status_http)
            self.wfile.write(json.dumps(scan_result, indent=2).encode('utf-8'))

        elif path == "/api/alpr/stop":
            with ALPR_ENGINE.state_lock:
                ALPR_ENGINE.current_state = "STANDBY"
                ALPR_ENGINE.scan_event.set()
            self._set_cors_headers(200)
            self.wfile.write(json.dumps({"status": "STANDBY", "pesan": "Pemindaian dihentikan."}).encode('utf-8'))

        else:
            self._set_cors_headers(404)
            self.wfile.write(json.dumps({"error": "Endpoint tidak ditemukan"}).encode('utf-8'))

    def log_message(self, format, *args):
        """Menyesuaikan format log HTTP agar rapi di konsol terminal."""
        sys.stderr.write(f"[HTTP] {self.address_string()} - {format % args}\n")


# ─── 7. THREAD WORKER LOOP KAMERA OPENCV (MULTI-THREADED HIGH-FPS) ────────────
def _open_high_fps_camera(cam_index):
    """Membuka webcam dengan prioritas CAP_MSMF + MJPG 30 FPS di Windows agar menembus batas 10 FPS CAP_DSHOW."""
    if sys.platform.startswith('win'):
        backends = [("CAP_MSMF", cv2.CAP_MSMF), ("CAP_DSHOW", cv2.CAP_DSHOW)]
    else:
        backends = [("DEFAULT", cv2.CAP_ANY)]

    for backend_name, backend_flag in backends:
        cap = cv2.VideoCapture(cam_index, backend_flag)
        if not cap.isOpened():
            cap.release()
            continue
        # Aktifkan codec MJPG + target 30 FPS + buffer minimum 1 frame agar latensi rendah dan FPS maksimal
        cap.set(cv2.CAP_PROP_FOURCC, cv2.VideoWriter_fourcc(*'MJPG'))
        cap.set(cv2.CAP_PROP_FRAME_WIDTH, 1280)
        cap.set(cv2.CAP_PROP_FRAME_HEIGHT, 720)
        cap.set(cv2.CAP_PROP_FPS, 30)
        cap.set(cv2.CAP_PROP_BUFFERSIZE, 1)
        actual_w = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
        actual_h = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
        print(f"[CAMERA] ✅ Webcam terbuka via {backend_name} (MJPG {actual_w}x{actual_h} @ target 30 FPS)")
        return cap, True

    return None, False


def opencv_camera_worker():
    """Worker multi-thread berkecepatan tinggi: reader kamera, inferensi AI GPU async, dan encoder MJPEG headless."""
    cam_index = APP_CONFIG.get("camera_index", 0)
    flip_mode = APP_CONFIG.get("default_flip_mode", None)
    show_window = APP_CONFIG.get("show_opencv_window", False)
    show_hud = APP_CONFIG.get("show_hud_overlay", False)
    conf_thresh = float(APP_CONFIG.get("yolo_conf_threshold", 0.45))
    imgsz = APP_CONFIG.get("yolo_imgsz", 384)
    auto_off_delay = APP_CONFIG.get("auto_off_delay_sec", 3.0)

    print(f"\n[CAMERA] Menginisialisasi kamera laptop index {cam_index} (mode High-FPS)...")
    cap, is_cam_open = _open_high_fps_camera(cam_index)

    # Catat status keterbukaan kamera fisik pada engine ALPR agar dapat dipantau oleh Dashboard Web
    with ALPR_ENGINE.state_lock:
        ALPR_ENGINE.camera_open = is_cam_open
        ALPR_ENGINE.camera_active = is_cam_open
    if not is_cam_open:
        print(f"[CAMERA INFO] Webcam index {cam_index} tidak dapat dibuka (mungkin tanpa webcam fisik atau sedang dipakai).")
        print("  -> Microservice tetap aktif dan beralih ke Canvas Simulasi Virtual.")

    window_name = "SPCT AIOT — EDGE ALPR CAMERA MICROSERVICE"
    if show_window:
        cv2.namedWindow(window_name, cv2.WINDOW_NORMAL)
        cv2.resizeWindow(window_name, 960, 540)

    # Buffer bersama antar-thread agar pembacaan kamera, AI GPU/CPU, freeze-on-capture, dan encoding MJPEG sinkron
    stop_workers = threading.Event()
    raw_lock = threading.Lock()
    raw_state = {"frame": None, "seq": 0}
    det_lock = threading.Lock()
    shared_detections = []
    freeze_lock = threading.Lock()
    freeze_state = {"frame": None, "active": False}
    enc_lock = threading.Lock()
    enc_state = {"frame": None, "seq": 0}

    # ── Thread A: Pembaca frame webcam kontinu + auto-reconnect jika kamera sempat dipakai browser ──
    def camera_reader_loop():
        nonlocal cap, is_cam_open
        while not stop_workers.is_set() and not SHUTDOWN_EVENT.is_set():
            if not is_cam_open or cap is None:
                time.sleep(1.5)
                if stop_workers.is_set() or SHUTDOWN_EVENT.is_set():
                    break
                new_cap, opened = _open_high_fps_camera(cam_index)
                if opened and new_cap is not None:
                    cap = new_cap
                    is_cam_open = True
                    with ALPR_ENGINE.state_lock:
                        ALPR_ENGINE.camera_open = True
                        ALPR_ENGINE.camera_active = True
                    print("[CAMERA] ✅ Webcam berhasil tersambung otomatis dan siap streaming.")
                continue

            ret, frm = cap.read()
            if not ret:
                time.sleep(0.02)
                continue
            with raw_lock:
                raw_state["frame"] = frm
                raw_state["seq"] += 1

    # ── Thread B: Inferensi AI CPU/GPU (YOLOv11s + TrOCR) dengan immediate freeze saat tombol ditekan ──
    def ai_inference_loop():
        nonlocal shared_detections
        last_processed_seq = 0
        candidate_plate = None
        candidate_count = 0
        last_scan_start_t = 0.0

        while not stop_workers.is_set():
            with ALPR_ENGINE.state_lock:
                cur_state = ALPR_ENGINE.current_state
                start_t = ALPR_ENGINE.scan_start_time

            if cur_state != "SCANNING":
                candidate_plate = None
                candidate_count = 0
                last_scan_start_t = 0.0
                with det_lock:
                    if shared_detections:
                        shared_detections = []
                # Lepaskan freeze frame saat kembali STANDBY atau TIMEOUT (tetap tahan freeze selama SUCCESS)
                if cur_state != "SUCCESS":
                    with freeze_lock:
                        if freeze_state["active"]:
                            freeze_state["active"] = False
                            freeze_state["frame"] = None
                # Tidur hemat CPU namun langsung bangun dalam < 1 ms begitu trigger_wake_event disetel
                ALPR_ENGINE.trigger_wake_event.wait(timeout=0.05)
                ALPR_ENGINE.trigger_wake_event.clear()
                continue

            # Fallback simulasi jika kamera fisik tidak tersedia
            if not is_cam_open:
                if time.time() - start_t >= 1.5:
                    sim_res = ALPR_ENGINE.recognize_crop(None)
                    ALPR_ENGINE.record_success_detection(sim_res, 0.95, 420)
                time.sleep(0.05)
                continue

            with raw_lock:
                cur_seq = raw_state["seq"]
                frm_ref = raw_state["frame"]

            if frm_ref is None or cur_seq == last_processed_seq:
                time.sleep(0.005)
                continue

            last_processed_seq = cur_seq
            work_frame = cv2.flip(frm_ref, flip_mode) if flip_mode is not None else frm_ref.copy()

            # Seketika saat sesi SCANNING baru dimulai (tombol fisik ESP32 / tombol Kiosk ditekan), langsung potret & freeze frame
            is_first_shot = (start_t != last_scan_start_t)
            if is_first_shot:
                last_scan_start_t = start_t
                shutter_snap = work_frame.copy()
                cv2.putText(
                    shutter_snap,
                    "MEMOTRET & MEMINDAI PLAT...",
                    (20, 40),
                    cv2.FONT_HERSHEY_DUPLEX,
                    0.85,
                    (0, 230, 150),
                    2,
                    cv2.LINE_AA
                )
                with freeze_lock:
                    freeze_state["frame"] = shutter_snap
                    freeze_state["active"] = True

            # Jalankan YOLOv11s pada GPU
            cached = []
            if ALPR_ENGINE.yolo_model is not None:
                try:
                    results = ALPR_ENGINE.yolo_model(
                        work_frame,
                        conf=conf_thresh,
                        imgsz=imgsz,
                        verbose=False,
                        device=ALPR_ENGINE.yolo_device
                    )[0]
                    for box in results.boxes:
                        xyxy = box.xyxy[0].cpu().numpy().astype(int).tolist()
                        conf = float(box.conf[0].cpu())
                        bw = xyxy[2] - xyxy[0]
                        bh = xyxy[3] - xyxy[1]
                        if bh <= 0 or bw <= 0:
                            continue
                        ar = bw / float(bh)
                        # Filter Aspect Ratio TNKB Indonesia (rasio lebar:tinggi 1.8 s.d. 6.0) dan dimensi minimal kotak plat
                        if 1.8 <= ar <= 6.0 and bw >= 50 and bh >= 16:
                            cached.append({'xyxy': xyxy, 'conf': conf})
                except Exception:
                    cached = []

            with det_lock:
                shared_detections = cached

            # Jika plat ditemukan, bekukan (freeze/pause) frame tangkapan di CPU maupun GPU sementara TrOCR membaca plat
            if cached:
                best_det = max(cached, key=lambda d: d['conf'])
                bx1, by1, bx2, by2 = best_det['xyxy']
                frozen_snap = work_frame.copy()
                cv2.rectangle(frozen_snap, (bx1, by1), (bx2, by2), (0, 255, 120), 3)
                cv2.putText(
                    frozen_snap,
                    f"MEMBACA PLAT [{best_det['conf']:.2f}]",
                    (bx1, max(24, by1 - 10)),
                    cv2.FONT_HERSHEY_SIMPLEX,
                    0.65,
                    (0, 255, 120),
                    2,
                    cv2.LINE_AA
                )
                with freeze_lock:
                    freeze_state["frame"] = frozen_snap
                    freeze_state["active"] = True

                crop_rgb, _ = crop_plate(work_frame, best_det['xyxy'])
                t_ocr_start = time.time()
                ocr_res = ALPR_ENGINE.recognize_crop(crop_rgb)
                elapsed_ocr = (time.time() - t_ocr_start) * 1000
                print(
                    f"[ALPR SCAN] YOLO conf={best_det['conf']:.2f} | OCR='{ocr_res.get('formatted') or ocr_res.get('raw', '')}' "
                    f"| valid={ocr_res.get('valid', False)} | {elapsed_ocr:.0f}ms ({ALPR_ENGINE.device.upper()})"
                )

                ocr_confirmed = False
                if ocr_res.get('valid', False):
                    # Setelah lolos filter YOLO conf >= 0.45 dan format TNKB valid, langsung konfirmasi 1x baca (< 1 detik)
                    if best_det['conf'] >= 0.45:
                        ocr_confirmed = True
                    else:
                        if candidate_plate == ocr_res['formatted']:
                            candidate_count += 1
                        else:
                            candidate_plate = ocr_res['formatted']
                            candidate_count = 1
                        if candidate_count >= 2:
                            ocr_confirmed = True

                if ocr_confirmed:
                    # Perbarui teks pada frame beku dengan plat final terkonfirmasi selama masa tahan SUCCESS
                    final_snap = work_frame.copy()
                    cv2.rectangle(final_snap, (bx1, by1), (bx2, by2), (0, 255, 120), 3)
                    cv2.putText(
                        final_snap,
                        f"{ocr_res['formatted']} ({best_det['conf']*100:.0f}%)",
                        (bx1, max(24, by1 - 10)),
                        cv2.FONT_HERSHEY_SIMPLEX,
                        0.75,
                        (0, 255, 120),
                        2,
                        cv2.LINE_AA
                    )
                    with freeze_lock:
                        freeze_state["frame"] = final_snap
                        freeze_state["active"] = True

                    ALPR_ENGINE.record_success_detection(ocr_res, best_det['conf'], elapsed_ocr, crop_rgb)
                    candidate_plate = None
                    candidate_count = 0
                else:
                    # Jika hasil OCR belum valid, lepaskan freeze agar kamera mengambil frame berikutnya
                    with freeze_lock:
                        freeze_state["active"] = False
                        freeze_state["frame"] = None
            elif is_first_shot:
                # Jika bidikan pertama belum menangkap kotak plat, lepaskan freeze agar pengguna dapat menyesuaikan posisi plat
                with freeze_lock:
                    freeze_state["active"] = False
                    freeze_state["frame"] = None

    # ── Thread C: Encoder JPEG MJPEG asinkron ~20 FPS ringan untuk jaringan Wi-Fi LAN ──
    def stream_encoder_loop():
        last_enc_seq = 0
        while not stop_workers.is_set() and not SHUTDOWN_EVENT.is_set():
            with enc_lock:
                cur_seq = enc_state["seq"]
                frm = enc_state["frame"]
            if frm is not None and cur_seq != last_enc_seq:
                last_enc_seq = cur_seq
                ALPR_ENGINE.update_stream_frame(frm, quality=62)
                time.sleep(0.045)
            else:
                time.sleep(0.01)

    threading.Thread(target=camera_reader_loop, daemon=True).start()
    threading.Thread(target=ai_inference_loop, daemon=True).start()
    threading.Thread(target=stream_encoder_loop, daemon=True).start()

    prev_time = time.time()
    smooth_fps = 0.0
    last_disp_seq = -1
    success_hold_until = 0
    dark_bar_cache = None
    dark_bar_width = 0

    print("=" * 65)
    print("🚀 EDGE ALPR MICROSERVICE AKTIF & SIAP MENERIMA PERMINTAAN!")
    print(f"   REST API Server : http://{APP_CONFIG['server_host']}:{APP_CONFIG['server_port']}")
    print(f"   Live Video Feed : http://{APP_CONFIG['server_host']}:{APP_CONFIG['server_port']}/api/alpr/video_feed")
    print(f"   Mode Kamera     : {'Jendela OpenCV Aktif' if show_window else 'Headless (Tanpa UI OpenCV — Langsung ke Kiosk)'}")
    print(f"   Akselerasi AI   : {ALPR_ENGINE.gpu_name or ALPR_ENGINE.device.upper()} (Async Multi-Thread Pipeline)")
    if show_window:
        print("   Shortcut Jendela:")
        print("     [SPACE] : Simulasi pemicu tombol tiket (Manual Trigger)")
        print("     [F]     : Balik Orientasi Kamera (Flip)")
        print("     [Q]     : Berhenti / Tutup Layanan")
    else:
        print("   Tekan [Ctrl+C] di terminal untuk menghentikan layanan.")
    print("=" * 65 + "\n")

    try:
        while not SHUTDOWN_EVENT.is_set():
            if is_cam_open:
                with raw_lock:
                    cur_seq = raw_state["seq"]
                    raw_frm = raw_state["frame"]
                if raw_frm is None or cur_seq == last_disp_seq:
                    if show_window:
                        key = cv2.waitKey(1) & 0xFF
                        if key in [ord('q'), ord('Q'), 27]:
                            print("\n[ALPR] Menghentikan loop kamera...")
                            break
                    time.sleep(0.003)
                    continue
                last_disp_seq = cur_seq
                frame = cv2.flip(raw_frm, flip_mode) if flip_mode is not None else raw_frm.copy()
            else:
                # Kanvas sintetis berlatar belakang gelap jika tanpa webcam fisik (~30 FPS)
                frame = np.full((720, 1280, 3), (20, 24, 30), dtype=np.uint8)
                time.sleep(0.033)

            cur_time = time.time()
            inst_fps = 1.0 / (cur_time - prev_time + 1e-6)
            smooth_fps = inst_fps if smooth_fps == 0.0 else (smooth_fps * 0.85 + inst_fps * 0.15)
            prev_time = cur_time

            # Cek status pemindaian dari engine
            with ALPR_ENGINE.state_lock:
                state = ALPR_ENGINE.current_state
                gate = ALPR_ENGINE.active_gate
                vtype = ALPR_ENGINE.active_vehicle_type
                start_t = ALPR_ENGINE.scan_start_time
                timeout_s = ALPR_ENGINE.scan_timeout_sec
                last_res = ALPR_ENGINE.last_detection_result

            # Logika batas waktu pemindaian (Timeout)
            if state == "SCANNING" and (cur_time - start_t > timeout_s):
                with ALPR_ENGINE.state_lock:
                    ALPR_ENGINE.current_state = "TIMEOUT"
                    ALPR_ENGINE.scan_event.set()
                with freeze_lock:
                    freeze_state["active"] = False
                    freeze_state["frame"] = None
                print("⚠️ [TIMEOUT] Waktu pemindaian 15 detik habis tanpa plat terdeteksi.")

            # Logika Auto-Off setelah sukses deteksi (kembali ke STANDBY setelah delay 3 detik & lepaskan freeze)
            if state == "SUCCESS":
                if success_hold_until == 0:
                    success_hold_until = cur_time + auto_off_delay
                elif cur_time >= success_hold_until:
                    with ALPR_ENGINE.state_lock:
                        ALPR_ENGINE.current_state = "STANDBY"
                    with freeze_lock:
                        freeze_state["active"] = False
                        freeze_state["frame"] = None
                    success_hold_until = 0
                    print("💤 [STANDBY] Kamera kembali ke status standby (hemat daya & siap pemicu berikutnya).")

            # Jika freeze-on-capture aktif (sedang memotret/membaca plat atau menahan hasil SUCCESS), tampilkan frame beku
            with freeze_lock:
                if freeze_state["active"] and freeze_state["frame"] is not None:
                    frame = freeze_state["frame"].copy()

            # Gambar overlay HUD hanya bila diaktifkan secara eksplisit di konfigurasi (default False: video kamera bersih tanpa UI)
            if show_hud:
                with det_lock:
                    detections = list(shared_detections) if state == "SCANNING" else []

                h, w = frame.shape[:2]
                if dark_bar_cache is None or dark_bar_width != w:
                    dark_bar_cache = np.full((65, w, 3), (15, 20, 28), dtype=np.uint8)
                    dark_bar_width = w

                roi = frame[0:65, :]
                cv2.addWeighted(dark_bar_cache, 0.85, roi, 0.15, 0, roi)
                cv2.line(frame, (0, 65), (w, 65), (0, 230, 150), 2)

                cv2.putText(frame, "SPCT AIOT — EDGE ALPR MICROSERVICE", (20, 28),
                            cv2.FONT_HERSHEY_DUPLEX, 0.65, (255, 255, 255), 1, cv2.LINE_AA)

                color_map = {
                    "STANDBY": (180, 180, 180),
                    "SCANNING": (0, 215, 255),
                    "SUCCESS": (0, 255, 120),
                    "TIMEOUT": (0, 100, 255)
                }
                state_color = color_map.get(state, (255, 255, 255))
                cv2.putText(frame, f"STATUS: {state} [{gate} - {vtype}]", (20, 52),
                            cv2.FONT_HERSHEY_SIMPLEX, 0.50, state_color, 2, cv2.LINE_AA)

                cv2.putText(frame, f"FPS: {smooth_fps:.1f} | {ALPR_ENGINE.device.upper()}", (w - 200, 28),
                            cv2.FONT_HERSHEY_SIMPLEX, 0.45, (0, 230, 150), 1, cv2.LINE_AA)

                if state == "SCANNING":
                    sisa_waktu = max(0.0, timeout_s - (cur_time - start_t))
                    cv2.putText(frame, f"TIMEOUT: {sisa_waktu:.1f}s", (w - 200, 52),
                                cv2.FONT_HERSHEY_SIMPLEX, 0.50, (0, 215, 255), 1, cv2.LINE_AA)

                    for det in detections:
                        x1, y1, x2, y2 = det['xyxy']
                        conf = det['conf']
                        cv2.rectangle(frame, (x1, y1), (x2, y2), (0, 255, 120), 2)
                        cv2.putText(frame, f"PLAT [{conf:.2f}]", (x1, max(15, y1 - 8)),
                                    cv2.FONT_HERSHEY_SIMPLEX, 0.45, (0, 255, 120), 1, cv2.LINE_AA)

                if state in ["SUCCESS", "STANDBY"] and last_res is not None:
                    card_w, card_h = 420, 90
                    card_x, card_y = 20, h - card_h - 20
                    cv2.rectangle(frame, (card_x, card_y), (card_x + card_w, card_y + card_h), (20, 24, 30), -1)
                    cv2.rectangle(frame, (card_x, card_y), (card_x + card_w, card_y + card_h), (0, 255, 120), 2)

                    cv2.putText(frame, "PLAT NOMOR TERKONFIRMASI:", (card_x + 15, card_y + 24),
                                cv2.FONT_HERSHEY_SIMPLEX, 0.40, (0, 230, 150), 1, cv2.LINE_AA)
                    cv2.putText(frame, last_res["formatted"], (card_x + 15, card_y + 60),
                                cv2.FONT_HERSHEY_DUPLEX, 0.95, (255, 255, 255), 2, cv2.LINE_AA)
                    cv2.putText(frame, f"Akurasi: {last_res['confidence']*100:.0f}% | {last_res['timestamp']}",
                                (card_x + 15, card_y + 80), cv2.FONT_HERSHEY_SIMPLEX, 0.38, (180, 180, 180), 1, cv2.LINE_AA)

            # Kirim frame terbaru ke thread encoder MJPEG asinkron (non-blocking)
            with enc_lock:
                enc_state["frame"] = frame
                enc_state["seq"] += 1

            if show_window:
                cv2.imshow(window_name, frame)
                key = cv2.waitKey(1) & 0xFF
                if key in [ord('q'), ord('Q'), 27]:
                    print("\n[ALPR] Menghentikan loop kamera...")
                    break
                elif key == ord(' '):
                    print("\n[MANUAL TRIGGER] Tombol [SPACE] ditekan di laptop.")
                    threading.Thread(target=ALPR_ENGINE.start_scan_trigger, kwargs={"gerbang": "MASUK", "jenis": "MOBIL"}, daemon=True).start()
                elif key in [ord('f'), ord('F')]:
                    flip_cycle = [0, -1, 1, None]
                    cur_idx = flip_cycle.index(flip_mode) if flip_mode in flip_cycle else -1
                    flip_mode = flip_cycle[(cur_idx + 1) % len(flip_cycle)]
                    print(f"[CAMERA] Flip mode diubah ke: {flip_mode}")

    finally:
        stop_workers.set()
        with ALPR_ENGINE.state_lock:
            ALPR_ENGINE.camera_open = False
            ALPR_ENGINE.camera_active = False
        if cap is not None:
            cap.release()
        if show_window:
            cv2.destroyAllWindows()
        print("[CAMERA] Kamera berhasil dilepas.")


# ─── 8. ENTRY POINT UTAMA MICROSERVICE ─────────────────────────────────────────
def main():
    # Mengambil alamat IP host server REST API ALPR dari konfigurasi (default 0.0.0.0 agar universal di semua perangkat)
    host = APP_CONFIG.get("server_host", "0.0.0.0")
    # Mengambil nomor port server REST API ALPR (default port 5001)
    port = APP_CONFIG.get("server_port", 5001)

    # 1. Inisialisasi HTTP REST API Server terlebih dahulu agar binding port instan
    server_address = (host, port)
    try:
        # Mengikat socket ThreadingHTTPServer ke alamat IP dan port yang terkonfigurasi
        httpd = ThreadingHTTPServer(server_address, AlprHttpHandler)
    except OSError as bind_err:
        # Jika IP spesifik sedang tidak tersedia pada adapter jaringan aktif, fallback aman ke 0.0.0.0
        if host not in ("0.0.0.0", ""):
            print(f"[HTTP SERVER WARNING] Gagal bind ke {host}:{port} ({bind_err}). Beralih otomatis ke 0.0.0.0:{port}...")
            host = "0.0.0.0"
            APP_CONFIG["server_host"] = host
            httpd = ThreadingHTTPServer((host, port), AlprHttpHandler)
        else:
            # Lempar ulang galat jika binding wildcard juga mengalami kegagalan
            raise
    print(f"\n[HTTP SERVER] Mendengarkan pada http://{host}:{port} ...")

    # 2. Jalankan HTTP Server di background thread
    server_thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    server_thread.start()

    # 3. Jalankan Thread Kamera OpenCV
    cam_thread = threading.Thread(target=opencv_camera_worker, daemon=True)
    cam_thread.start()

    try:
        while server_thread.is_alive() and cam_thread.is_alive():
            cam_thread.join(timeout=0.5)
    except KeyboardInterrupt:
        print("\n[SERVER] Menutup microservice ALPR...")
        SHUTDOWN_EVENT.set()
        cam_thread.join(timeout=3.0)
    finally:
        SHUTDOWN_EVENT.set()
        httpd.server_close()
        print("[SERVER] Microservice ALPR selesai dimatikan.")


if __name__ == "__main__":
    main()
