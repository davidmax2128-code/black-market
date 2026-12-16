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
      fontSize: {
        "nexora-xs": "var(--nexora-font-xs)",
        "nexora-sm": "var(--nexora-font-sm)",
        "nexora-base": "var(--nexora-font-base)",
        "nexora-lg": "var(--nexora-font-lg)",
        "nexora-display": "var(--nexora-font-display)",
      },
      borderRadius: {
        "nexora-card": "var(--nexora-radius-card)",
        "nexora-control": "var(--nexora-radius-control)",
      },
      boxShadow: {
        "nexora-card": "var(--nexora-shadow-card)",
      },
      spacing: {
        "nexora-1": "var(--nexora-space-1)",
        "nexora-2": "var(--nexora-space-2)",
        "nexora-3": "var(--nexora-space-3)",
        "nexora-4": "var(--nexora-space-4)",
        "nexora-5": "var(--nexora-space-5)",
        "nexora-6": "var(--nexora-space-6)",
        "nexora-7": "var(--nexora-space-7)",
        "nexora-8": "var(--nexora-space-8)",
        "nexora-gutter": "var(--nexora-space-gutter)",
        "nexora-section": "var(--nexora-space-section)",
      },
      zIndex: {
        "nexora-sidebar": "var(--nexora-z-sidebar)",
        "nexora-topbar": "var(--nexora-z-topbar)",
        "nexora-mobile-nav": "var(--nexora-z-mobile-nav)",
        "nexora-overlay": "var(--nexora-z-overlay)",
        "nexora-dialog": "var(--nexora-z-dialog)",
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
