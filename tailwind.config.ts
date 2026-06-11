import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // Tesla-inspired palette.
        tesla: {
          red: "#E82127",
          dark: "#0B0E11",
          panel: "#15191E",
          panel2: "#1C2128",
          border: "#2A3038",
          text: "#E6E8EB",
          muted: "#8A929E",
          green: "#16A34A",
          amber: "#D97706",
        },
      },
      fontFamily: {
        sans: ["var(--font-inter)", "system-ui", "sans-serif"],
      },
    },
  },
  plugins: [],
};

export default config;
