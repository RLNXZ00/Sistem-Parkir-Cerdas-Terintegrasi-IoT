/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        // === Warna Semantik Utama SPCT IoT ===
        "bg-primary": "#0f141a",
        "bg-surface": "#121821",
        "eco-success": "#10b981",
        "alert-anomaly": "#ef4444",
        "warning-reserved": "#f59e0b",
        "system-info": "#38bdf8",
        "slot-empty": "#242e3a",
        "text-high-contrast": "#f8fafc",
        "text-muted": "#8b98a8",

        // === Palet Permukaan Modern (Dark Slate Architectural) ===
        "surface": "#0c1117",
        "surface-dim": "#090d11",
        "surface-bright": "#2a3441",
        "surface-container-lowest": "#090d11",
        "surface-container-low": "#0f141a",
        "surface-container": "#141b24",
        "surface-container-high": "#1b2430",
        "surface-container-highest": "#242f3e",
        "on-surface": "#e6edf3",
        "on-surface-variant": "#9fb0c2",
        "inverse-surface": "#e6edf3",
        "inverse-on-surface": "#1e293b",
        "outline": "#64748b",
        "outline-variant": "#232e3c",
        "surface-tint": "#38bdf8",
        "surface-variant": "#212b37",
        "background": "#090d11",
        "on-background": "#e6edf3",

        // === Primary (Biru IoT) ===
        "primary": "#8fd6ff",
        "on-primary": "#003549",
        "primary-container": "#00bfff",
        "on-primary-container": "#004a65",
        "inverse-primary": "#00668a",
        "primary-fixed": "#c3e8ff",
        "primary-fixed-dim": "#7ad0ff",
        "on-primary-fixed": "#001e2c",
        "on-primary-fixed-variant": "#004c69",

        // === Secondary (Hijau Eco) ===
        "secondary": "#7ed99e",
        "on-secondary": "#00391d",
        "secondary-container": "#00703f",
        "on-secondary-container": "#94f0b2",
        "secondary-fixed": "#9af6b8",
        "secondary-fixed-dim": "#7ed99e",
        "on-secondary-fixed": "#00210f",
        "on-secondary-fixed-variant": "#00522d",

        // === Tertiary (Oranye/Amber Warning) ===
        "tertiary": "#ffc184",
        "on-tertiary": "#492900",
        "tertiary-container": "#fb9c24",
        "on-tertiary-container": "#653a00",
        "tertiary-fixed": "#ffdcbd",
        "tertiary-fixed-dim": "#ffb86e",
        "on-tertiary-fixed": "#2c1600",
        "on-tertiary-fixed-variant": "#693c00",

        // === Error ===
        "error": "#ffb4ab",
        "on-error": "#690005",
        "error-container": "#93000a",
        "on-error-container": "#ffdad6",
      },
      fontFamily: {
        "sans": ['"Plus Jakarta Sans"', "system-ui", "-apple-system", "BlinkMacSystemFont", '"Segoe UI"', "sans-serif"],
        "mono": ['"JetBrains Mono"', "ui-monospace", "SFMono-Regular", "Menlo", "Monaco", "Consolas", "monospace"],
        "display-lg": ['"Plus Jakarta Sans"', "sans-serif"],
        "headline-md": ['"Plus Jakarta Sans"', "sans-serif"],
        "body-base": ['"Plus Jakarta Sans"', "sans-serif"],
        "terminal-status": ['"Plus Jakarta Sans"', "sans-serif"],
        "tech-mono": ['"JetBrains Mono"', "monospace"],
      },
      fontSize: {
        "display-lg": ["48px", { lineHeight: "1.15", fontWeight: "700", letterSpacing: "-0.02em" }],
        "headline-md": ["24px", { lineHeight: "1.35", fontWeight: "600", letterSpacing: "-0.015em" }],
        "body-base": ["15px", { lineHeight: "1.6", fontWeight: "400" }],
        "terminal-status": ["32px", { lineHeight: "1.1", fontWeight: "700", letterSpacing: "-0.02em" }],
        "tech-mono": ["16px", { lineHeight: "1.25", letterSpacing: "0.02em", fontWeight: "500" }],
      },
      spacing: {
        "unit": "4px",
        "container-margin": "24px",
        "gutter": "16px",
        "card-padding": "20px",
      },
    },
  },
  plugins: [],
}
