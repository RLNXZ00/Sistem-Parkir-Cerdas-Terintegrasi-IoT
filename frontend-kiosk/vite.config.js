import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
  server: {
    // Ekspos Kiosk ke jaringan LAN Wi-Fi agar dapat dibuka langsung dari Laptop GPU tanpa parameter --host
    host: true,
    // Kunci port 5174 khusus untuk Aplikasi Kiosk agar tidak bentrok dengan Dashboard Web (5173)
    port: 5174,
    strictPort: true,
    proxy: {
      '/api': {
        target: 'http://localhost:8081',
        changeOrigin: true,
      }
    }
  }
})
