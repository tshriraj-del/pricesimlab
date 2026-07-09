import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        tesla: {
          red: "#E82127",
          dark: "#08090C",
          panel: "#0F1116",
          panel2: "#161920",
          panel3: "#1C2028",
          border: "#232830",
          "border-light": "#2E343D",
          text: "#E8EAED",
          muted: "#7D8694",
          green: "#22C55E",
          amber: "#F59E0B",
          cyan: "#22D3EE",
        },
      },
      fontFamily: {
        sans: ["var(--font-inter)", "system-ui", "sans-serif"],
        mono: ["var(--font-jetbrains)", "ui-monospace", "monospace"],
      },
      backgroundImage: {
        "glow-red": "radial-gradient(ellipse at 50% 0%, rgba(232,33,39,0.08) 0%, transparent 60%)",
        "glow-top": "radial-gradient(ellipse at 50% -20%, rgba(232,33,39,0.12) 0%, transparent 50%)",
        "gradient-panel": "linear-gradient(135deg, rgba(22,25,32,0.9) 0%, rgba(15,17,22,0.95) 100%)",
      },
      boxShadow: {
        glow: "0 0 20px rgba(232,33,39,0.15)",
        "glow-sm": "0 0 10px rgba(232,33,39,0.1)",
        card: "0 2px 8px rgba(0,0,0,0.3), 0 0 1px rgba(255,255,255,0.05) inset",
        "card-hover": "0 4px 16px rgba(0,0,0,0.4), 0 0 1px rgba(255,255,255,0.08) inset",
      },
      animation: {
        "pulse-slow": "pulse 3s cubic-bezier(0.4, 0, 0.6, 1) infinite",
      },
    },
  },
  plugins: [],
};

export default config;
