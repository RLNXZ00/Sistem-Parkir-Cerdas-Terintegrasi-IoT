package com.spct.controller; // Nama package modul pengontrol halaman pembayaran mobile SPCT IoT

// Import anotasi dan tipe media HTTP Spring Web
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

// Kelas pengontrol publik MobilePaymentPageController untuk melayani halaman bayar QRIS di browser HP via URL pendek /p/{code}
@RestController // Menandai kelas sebagai controller pengembali respons HTML mobile
public class MobilePaymentPageController
{
    // Method GET /p/{code} untuk menampilkan antarmuka pembayaran QRIS mobile begitu QR Code OLED dipindai kamera HP
    @GetMapping(value = "/p/{code}", produces = MediaType.TEXT_HTML_VALUE)
    public ResponseEntity<String> renderHalamanBayarMobile(@PathVariable String code)
    {
        // Membersihkan kode transaksi agar hanya menyisakan huruf dan angka (aman terhadap XSS)
        String safeCode = code != null ? code.replaceAll("[^A-Za-z0-9]", "").toUpperCase() : "";

        // Menyusun halaman HTML mandiri responsif tanpa dependensi CDN luar agar terbuka instan di Wi-Fi lokal
        String html = """
            <!DOCTYPE html>
            <html lang="id">
            <head>
              <meta charset="UTF-8" />
              <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0" />
              <title>Bayar Parkir QRIS — SPCT IoT</title>
              <style>
                * { box-sizing: border-box; margin: 0; padding: 0; }
                body {
                  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
                  background: #0b1120;
                  color: #f8fafc;
                  min-height: 100vh;
                  display: flex;
                  align-items: center;
                  justify-content: center;
                  padding: 16px;
                }
                .phone-card {
                  width: 100%;
                  max-width: 420px;
                  background: #111827;
                  border: 1px solid #1f2937;
                  border-radius: 20px;
                  overflow: hidden;
                  box-shadow: 0 20px 50px rgba(0, 0, 0, 0.5);
                }
                .top-bar {
                  background: linear-gradient(135deg, #065f46, #047857);
                  padding: 18px 20px;
                  display: flex;
                  align-items: center;
                  justify-content: space-between;
                }
                .top-bar h1 { font-size: 16px; font-weight: 700; letter-spacing: 0.02em; }
                .top-bar p { font-size: 12px; color: #a7f3d0; margin-top: 2px; }
                .qris-tag {
                  background: #ffffff;
                  color: #065f46;
                  font-weight: 800;
                  font-size: 12px;
                  padding: 5px 10px;
                  border-radius: 8px;
                  letter-spacing: 0.06em;
                }
                .body { padding: 20px; display: flex; flex-direction: column; gap: 16px; }
                .amount-box {
                  background: #0b1324;
                  border: 1px solid rgba(16, 185, 129, 0.35);
                  border-radius: 14px;
                  padding: 16px;
                  text-align: center;
                }
                .amount-box .lbl { font-size: 11px; color: #94a3b8; text-transform: uppercase; letter-spacing: 0.08em; }
                .amount-box .val { font-size: 32px; font-weight: 800; color: #34d399; margin-top: 4px; font-variant-numeric: tabular-nums; }
                .details {
                  background: #0f172a;
                  border: 1px solid #1e293b;
                  border-radius: 12px;
                  padding: 12px 14px;
                  display: flex;
                  flex-direction: column;
                  gap: 8px;
                  font-size: 13px;
                }
                .row { display: flex; justify-content: space-between; gap: 8px; }
                .row .k { color: #94a3b8; }
                .row .v { font-weight: 600; color: #f1f5f9; text-align: right; }
                .wallets-title { font-size: 12px; color: #94a3b8; margin-bottom: 8px; font-weight: 600; }
                .wallets { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
                .w-btn {
                  background: #0f172a;
                  border: 1px solid #334155;
                  color: #cbd5e1;
                  padding: 10px 6px;
                  border-radius: 10px;
                  font-size: 12px;
                  font-weight: 600;
                  cursor: pointer;
                }
                .w-btn.active {
                  background: rgba(16, 185, 129, 0.16);
                  border-color: #10b981;
                  color: #6ee7b7;
                }
                .btn-pay {
                  width: 100%;
                  padding: 14px;
                  border: none;
                  border-radius: 12px;
                  background: #10b981;
                  color: #052e16;
                  font-size: 15px;
                  font-weight: 800;
                  cursor: pointer;
                }
                .btn-pay:disabled { opacity: 0.55; cursor: wait; }
                .btn-sec {
                  width: 100%;
                  padding: 11px;
                  border-radius: 12px;
                  background: #1e293b;
                  border: 1px solid #334155;
                  color: #cbd5e1;
                  font-size: 13px;
                  font-weight: 600;
                  cursor: pointer;
                  text-align: center;
                  text-decoration: none;
                  display: block;
                }
                .state-box {
                  text-align: center;
                  padding: 20px 10px;
                  display: flex;
                  flex-direction: column;
                  align-items: center;
                  gap: 10px;
                }
                .circle {
                  width: 64px;
                  height: 64px;
                  border-radius: 50%;
                  display: flex;
                  align-items: center;
                  justify-content: center;
                  font-size: 30px;
                  font-weight: 800;
                }
                .circle.ok { background: rgba(16, 185, 129, 0.2); color: #34d399; border: 2px solid #10b981; }
                .circle.err { background: rgba(244, 63, 94, 0.18); color: #fb7185; border: 2px solid #f43f5e; }
                .note { font-size: 12px; color: #94a3b8; text-align: center; line-height: 1.5; }
              </style>
            </head>
            <body>
              <div class="phone-card">
                <div class="top-bar">
                  <div>
                    <h1 id="merchantName">SPCT IoT Smart Parking</h1>
                    <p>Pembayaran Gerbang Keluar Otomatis</p>
                  </div>
                  <span class="qris-tag">QRIS</span>
                </div>
                <div class="body" id="content">
                  <div class="state-box">
                    <div class="note">Memuat rincian tagihan parkir...</div>
                  </div>
                </div>
              </div>

              <script>
                const CODE = "__SAFE_CODE__";
                let selectedWallet = "GoPay";
                let detailData = null;

                function rp(v) {
                  return "Rp " + Math.max(0, Number(v) || 0).toLocaleString("id-ID");
                }

                function durasi(m) {
                  const n = Math.max(0, Number(m) || 0);
                  if (n < 60) return n + " menit";
                  const j = Math.floor(n / 60);
                  const s = n % 60;
                  return s > 0 ? j + " jam " + s + " mnt" : j + " jam";
                }

                function renderSuccess(d) {
                  const c = document.getElementById("content");
                  c.innerHTML = `
                    <div class="state-box">
                      <div class="circle ok">✓</div>
                      <h2 style="font-size:20px;color:#34d399;">Pembayaran Berhasil!</h2>
                      <p class="note">Palang Gerbang Keluar <strong>${d.gate || 3}</strong> sedang terbuka otomatis. Silakan melintas dengan hati-hati.</p>
                    </div>
                    <div class="details">
                      <div class="row"><span class="k">Plat Nomor</span><span class="v">${d.platNomor || "-"}</span></div>
                      <div class="row"><span class="k">Total Dibayar</span><span class="v" style="color:#34d399;">${rp(d.totalBiaya ?? d.nominalTagihan)}</span></div>
                      <div class="row"><span class="k">Metode</span><span class="v">${d.metodePembayaran || "QRIS"}</span></div>
                      <div class="row"><span class="k">Status</span><span class="v" style="color:#34d399;">LUNAS</span></div>
                    </div>
                    <p class="note">Layar OLED gerbang akan otomatis kembali ke tampilan awal setelah palang tertutup.</p>
                  `;
                }

                function renderError(msg) {
                  const c = document.getElementById("content");
                  c.innerHTML = `
                    <div class="state-box">
                      <div class="circle err">!</div>
                      <h2 style="font-size:18px;color:#fda4af;">Sesi Tidak Aktif</h2>
                      <p class="note">${msg || "Kode QR sudah kedaluwarsa atau telah selesai."}</p>
                    </div>
                  `;
                }

                function renderCheckout(d) {
                  detailData = d;
                  if (d.merchantName) document.getElementById("merchantName").textContent = d.merchantName;
                  const wallets = ["GoPay", "DANA", "OVO", "ShopeePay", "BCA Mobile", "BRI QRIS"];
                  const isMidtrans = d.paymentProvider === "MIDTRANS_SANDBOX" && d.midtransQrImageUrl;
                  const c = document.getElementById("content");
                  c.innerHTML = `
                    <div class="amount-box">
                      <div class="lbl">Total Tagihan Parkir</div>
                      <div class="val">${rp(d.nominalTagihan)}</div>
                    </div>
                    <div class="details">
                      <div class="row"><span class="k">Plat Nomor</span><span class="v">${d.platNomor || "-"}</span></div>
                      <div class="row"><span class="k">Kendaraan</span><span class="v">${d.jenisKendaraan || "-"} · Gerbang ${d.gate || 3}</span></div>
                      <div class="row"><span class="k">Slot Parkir</span><span class="v">${d.idSlot || "-"}</span></div>
                      <div class="row"><span class="k">Durasi</span><span class="v">${durasi(d.durasiMenit)}</span></div>
                      <div class="row"><span class="k">Order / Invoice</span><span class="v" style="font-size:11px;">${d.midtransOrderId || d.qrisInvoiceId || "-"}</span></div>
                    </div>
                    <div>
                      <div class="wallets-title">Pilih Aplikasi Pembayaran QRIS:</div>
                      <div class="wallets" id="walletGrid">
                        ${wallets.map(w => `<button type="button" class="w-btn ${w === selectedWallet ? "active" : ""}" data-w="${w}">${w}</button>`).join("")}
                      </div>
                    </div>
                    <button type="button" class="btn-pay" id="btnPayNow">Bayar Sekarang (${rp(d.nominalTagihan)})</button>
                    ${isMidtrans ? `<button type="button" class="btn-sec" id="btnMidtransSim">Atau Bayar di Midtrans Simulator ↗</button>` : ""}
                    <p class="note">Begitu pembayaran selesai, palang gerbang keluar akan terbuka otomatis.</p>
                  `;

                  document.querySelectorAll(".w-btn").forEach(btn => {
                    btn.addEventListener("click", () => {
                      selectedWallet = btn.dataset.w;
                      document.querySelectorAll(".w-btn").forEach(b => b.classList.remove("active"));
                      btn.classList.add("active");
                    });
                  });

                  document.getElementById("btnPayNow").addEventListener("click", async (e) => {
                    const btn = e.currentTarget;
                    btn.disabled = true;
                    btn.textContent = "Memproses Pembayaran...";
                    try {
                      const res = await fetch(`/api/iot/payment-gateway/qris/mobile/${encodeURIComponent(CODE)}/pay`, {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ wallet: selectedWallet })
                      });
                      const data = await res.json();
                      if (res.ok && data.status === "SUKSES") {
                        renderSuccess(data);
                      } else {
                        btn.disabled = false;
                        btn.textContent = `Bayar Sekarang (${rp(d.nominalTagihan)})`;
                        alert(data.pesan || "Pembayaran gagal diproses.");
                      }
                    } catch {
                      btn.disabled = false;
                      btn.textContent = `Bayar Sekarang (${rp(d.nominalTagihan)})`;
                      alert("Gagal terhubung ke server SPCT.");
                    }
                  });

                  const simBtn = document.getElementById("btnMidtransSim");
                  if (simBtn) {
                    simBtn.addEventListener("click", async () => {
                      if (navigator.clipboard && d.midtransQrImageUrl) {
                        try { await navigator.clipboard.writeText(d.midtransQrImageUrl); } catch {}
                      }
                      window.open(d.midtransSimulatorUrl || "https://simulator.sandbox.midtrans.com/v2/qris/index", "_blank");
                    });
                  }
                }

                async function loadDetail(isPoll = false) {
                  try {
                    const res = await fetch(`/api/iot/payment-gateway/qris/mobile/${encodeURIComponent(CODE)}`, { cache: "no-store" });
                    const data = await res.json().catch(() => ({}));
                    if (data.status === "LUNAS") {
                      renderSuccess(data);
                      return true;
                    }
                    if (res.ok && data.status === "MENUNGGU_PEMBAYARAN") {
                      if (!isPoll) renderCheckout(data);
                      return false;
                    }
                    if (!isPoll) renderError(data.pesan);
                    return true;
                  } catch {
                    if (!isPoll) renderError("Tidak dapat terhubung ke server SPCT.");
                    return false;
                  }
                }

                loadDetail(false).then((done) => {
                  if (!done) {
                    const timer = setInterval(async () => {
                      const finished = await loadDetail(true);
                      if (finished) clearInterval(timer);
                    }, 1500);
                  }
                });
              </script>
            </body>
            </html>
            """.replace("__SAFE_CODE__", safeCode);

        return ResponseEntity.ok()
            .contentType(MediaType.TEXT_HTML)
            .body(html);
    }
}
