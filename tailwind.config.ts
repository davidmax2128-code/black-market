import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        nexora: {
          midnight: "rgb(var(--nexora-midnight-rgb) / <alpha-value>)",
          navy: "rgb(var(--nexora-navy-rgb) / <alpha-value>)",
          surface: "rgb(var(--nexora-dark-surface-rgb) / <alpha-value>)",
          elevated: "rgb(var(--nexora-elevated-surface-rgb) / <alpha-value>)",
          blue: "rgb(var(--nexora-blue-rgb) / <alpha-value>)",
          brightBlue: "rgb(var(--nexora-bright-blue-rgb) / <alpha-value>)",
          violet: "rgb(var(--nexora-violet-rgb) / <alpha-value>)",
          cyan: "rgb(var(--nexora-cyan-rgb) / <alpha-value>)",
          white: "rgb(var(--nexora-white-rgb) / <alpha-value>)",
          muted: "rgb(var(--nexora-muted-rgb) / <alpha-value>)",
          success: "rgb(var(--nexora-success-rgb) / <alpha-value>)",
          warning: "rgb(var(--nexora-warning-rgb) / <alpha-value>)",
          error: "rgb(var(--nexora-error-rgb) / <alpha-value>)",
        },
      },
      fontFamily: {
        sans: ["Inter", "system-ui", "-apple-system", "Segoe UI", "sans-serif"],
        mono: ["JetBrains Mono", "ui-monospace", "SFMono-Regular", "monospace"],
      },
      borderRadius: {
        "nexora-card": "var(--nexora-radius-card)",
        "nexora-control": "var(--nexora-radius-control)",
      },
      boxShadow: {
        "nexora-card": "var(--nexora-shadow-card)",
      },
      spacing: {
        "nexora-gutter": "var(--nexora-space-gutter)",
        "nexora-section": "var(--nexora-space-section)",
      },
      transitionDuration: {
        "nexora-fast": "var(--nexora-motion-fast)",
        "nexora-standard": "var(--nexora-motion-standard)",
      },
      transitionTimingFunction: {
        nexora: "var(--nexora-ease-standard)",
      },
    },
  },
  plugins: [],
};

export default config;
