import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        bolt: {
          50: "#eff6ff",
          100: "#dbeafe",
          200: "#bfdbfe",
          300: "#93c5fd",
          400: "#60a5fa",
          500: "#3b82f6",
          600: "#2563eb",
          700: "#1d4ed8",
          800: "#1e40af",
          900: "#1e3a8a",
          accent: "#0070f3",
        },
        surface: {
          50: "#f8fafc",
          100: "#f1f5f9",
          200: "#e2e8f0",
          800: "#131b2e",
          900: "#0b101e",
          950: "#040711",
        },
      },
      fontFamily: {
        sans: ["var(--font-inter)", "-apple-system", "BlinkMacSystemFont", "system-ui", "sans-serif"],
        mono: ["var(--font-mono)", "monospace"],
      },
      backgroundImage: {
        "bolt-mesh": "radial-gradient(ellipse 90% 70% at 50% -20%, rgba(37, 99, 235, 0.45), rgba(14, 165, 233, 0.2), transparent 75%)",
        "bolt-glow": "radial-gradient(circle 500px at 50% 20%, rgba(59, 130, 246, 0.3), transparent 70%)",
      },
    },
  },
  plugins: [],
};

export default config;
