/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: ["class"],
  content: [
    "./pages/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
    "./app/**/*.{ts,tsx}",
    "./src/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        surface:  { DEFAULT: "#0F1110", 100: "#161918", 200: "#1E2320" },
        accent:   { DEFAULT: "#D99B26", dim: "#B57F1B" },
        verdigris:{ DEFAULT: "#2E9B77", dim: "#227559" },
        danger:   { DEFAULT: "#D9534F", dim: "#B53D3A" },
        warning:  { DEFAULT: "#E09F3E", dim: "#B87E28" },
        safe:     { DEFAULT: "#2E9B77", dim: "#227559" },
        muted:    { DEFAULT: "#8F968E" },
        border:   { DEFAULT: "#2A2F2C" },
      },
      fontFamily: {
        display: ["'Newsreader'", "Georgia", "serif"],
        body:    ["'IBM Plex Sans'", "system-ui", "sans-serif"],
        mono:    ["'IBM Plex Mono'", "monospace"],
      },
      animation: {
        "pulse-slow": "pulse 3s cubic-bezier(0.4, 0, 0.6, 1) infinite",
        "fade-in": "fadeIn 0.3s ease-out",
      },
      keyframes: {
        fadeIn: {
          "0%":   { opacity: "0", transform: "translateY(4px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
      },
    },
  },
  plugins: [],
};
