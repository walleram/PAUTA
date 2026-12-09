import type { Config } from "tailwindcss";

const token = (name: string) => `rgb(var(--pt-${name}-rgb) / <alpha-value>)`;

export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        canvas: token("canvas"),
        surface: {
          1: token("surface-1"),
          2: token("surface-2"),
          3: token("surface-3"),
          4: token("surface-4"),
        },
        line: {
          DEFAULT: token("border"),
          strong: token("border-strong"),
        },
        ink: {
          DEFAULT: token("text"),
          2: token("text-2"),
          3: token("text-3"),
        },
        brass: {
          DEFAULT: token("accent"),
          hover: token("accent-hover"),
          ink: "var(--pt-accent-ink)",
        },
        brand: {
          DEFAULT: token("brand"),
          strong: token("brand-strong"),
          ink: "var(--pt-brand-ink)",
        },
        success: token("success"),
        warning: token("warning"),
        danger: token("danger"),
        info: token("info"),
        take: token("take"),
        revision: token("revision"),
        record: token("record"),
        focus: token("focus"),
      },
      fontFamily: {
        sans: ["Inter", "ui-sans-serif", "system-ui", "sans-serif"],
        script: ["Courier Prime", "Courier New", "ui-monospace", "monospace"],
        mono: ["JetBrains Mono", "SFMono-Regular", "Menlo", "monospace"],
      },
      boxShadow: {
        panel: "0 8px 24px rgb(0 0 0 / 28%)",
        dialog: "0 24px 64px rgb(0 0 0 / 45%)",
      },
      transitionDuration: {
        120: "120ms",
        180: "180ms",
        240: "240ms",
      },
    },
  },
  plugins: [],
} satisfies Config;
