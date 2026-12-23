/** @type {import('tailwindcss').Config} */
export default {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        navy: {
          950: "#050914",
          900: "#091122",
          850: "#0E172A",
          800: "#131F38",
          700: "#1C2B4B",
        },
        electric: {
          400: "#38BDF8",
          500: "#0EA5E9",
          600: "#2563EB",
        },
      },
      fontFamily: {
        sans: ["Inter", "system-ui", "-apple-system", "sans-serif"],
        mono: ["JetBrains Mono", "Fira Code", "Consolas", "monospace"],
      },
      boxShadow: {
        glow: "0 0 24px -4px rgba(56, 189, 248, 0.35)",
        "glow-blue": "0 0 32px -6px rgba(37, 99, 235, 0.45)",
      },
    },
  },
  plugins: [],
};
