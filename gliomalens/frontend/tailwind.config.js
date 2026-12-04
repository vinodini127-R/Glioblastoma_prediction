import animate from "tailwindcss-animate";
/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    container: { center: true, padding: "1.25rem", screens: { "2xl": "1280px" } },
    extend: {
      fontFamily: { sans: ["Inter", "system-ui", "sans-serif"], display: ["Poppins", "Inter", "sans-serif"] },
      colors: {
        primary: { DEFAULT: "#2876B8", foreground: "#FFFFFF", light: "#E8F2FC", dark: "#1F5F95" },
        teal: { DEFAULT: "#20A69B", light: "#E3F5F0" },
        lavender: { DEFAULT: "#8C7BD1", light: "#F0ECFC" },
        page: "#F5F9FD",
        ink: { DEFAULT: "#233B53", muted: "#718096" },
        success: "#249B72",
        warning: "#E5A33B",
        danger: "#D9534F",
        border: "#DCE7F3",
        input: "#DCE7F3",
        ring: "#2876B8",
        background: "#F5F9FD",
        foreground: "#233B53",
        muted: { DEFAULT: "#F1F6FB", foreground: "#718096" },
        popover: { DEFAULT: "#FFFFFF", foreground: "#233B53" },
        card: { DEFAULT: "#FFFFFF", foreground: "#233B53" },
      },
      borderRadius: { lg: "16px", md: "12px", sm: "8px", xl: "18px" },
      boxShadow: {
        card: "0 1px 2px rgba(35,59,83,0.04), 0 8px 24px rgba(40,118,184,0.06)",
        lift: "0 4px 10px rgba(35,59,83,0.06), 0 16px 40px rgba(40,118,184,0.12)",
      },
      keyframes: {
        "fade-up": { from: { opacity: 0, transform: "translateY(8px)" }, to: { opacity: 1, transform: "none" } },
        pulseRing: { "0%": { transform: "scale(.9)", opacity: .7 }, "100%": { transform: "scale(1.5)", opacity: 0 } },
      },
      animation: { "fade-up": "fade-up .4s ease-out both", "pulse-ring": "pulseRing 1.6s ease-out infinite" },
    },
  },
  plugins: [animate],
};
