/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        serif: ['"Playfair Display"', "Georgia", "Cambria", "serif"],
        sans: ["Manrope", "-apple-system", "BlinkMacSystemFont", "sans-serif"],
        mono: ['"IBM Plex Mono"', "ui-monospace", "SFMono-Regular", "monospace"],
      },
      colors: {
        bg: {
          primary: "var(--bg-primary)",
          secondary: "var(--bg-secondary)",
          card: "var(--bg-card)",
          elevated: "var(--bg-elevated)",
          blush: "var(--bg-blush)",
        },
        brand: {
          burgundy: "#501B3D",
          plum: "#3D0C2E",
          purple: "#7B2465",
          lavender: "#C99AE5",
          apricot: "#FFAB65",
          blush: "#F3DFE2",
          ivory: "#FCF5EF",
          surface: "#FFFAF8",
        },
        border: {
          subtle: "var(--border-subtle)",
          strong: "var(--border-strong)",
        },
        text: {
          primary: "var(--text-primary)",
          secondary: "var(--text-secondary)",
          muted: "var(--text-muted)",
        },
        accent: {
          primary: "var(--accent-primary)",
          secondary: "var(--accent-secondary)",
          lavender: "#C99AE5",
          apricot: "#FFAB65",
        },
        severity: {
          critical: "#9F1D35",
          "critical-bg": "#FBE3E6",
          high: "#A84A12",
          "high-bg": "#FDECE0",
          medium: "#8B5E0B",
          "medium-bg": "#FBF2DA",
          low: "#6A2A88",
          "low-bg": "#F2E8FA",
          secure: "#216944",
          "secure-bg": "#E8F3EC",
        },
      },
      boxShadow: {
        editorial: "0 1px 2px rgba(61, 12, 46, 0.04), 0 8px 24px -12px rgba(61, 12, 46, 0.09)",
        "editorial-hover": "0 4px 12px rgba(61, 12, 46, 0.06), 0 14px 32px -14px rgba(61, 12, 46, 0.14)",
        plum: "0 18px 40px -18px rgba(61, 12, 46, 0.45)",
      },
      borderRadius: {
        xl: "1rem",
        lg: "0.75rem",
        md: "0.5rem",
        sm: "0.375rem",
      },
    },
  },
  plugins: [],
};
