import type { Config } from "tailwindcss";

export default {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        background: "var(--background)",
        foreground: "var(--foreground)",
        fj: {
          bg: "#F7FDFE",
          wash: "#E6F9FD",
          surface: "#FFFFFF",
          ink: "#111B33",
          muted: "#4A5670",
          line: "#CFE4EB",
          accent: "#2F8DB3",
          "accent-deep": "#2A7498",
          amber: "#F2A114",
          pos: "#1C8A5E",
          neg: "#CC4430",
          mist: "#9CC8D8",
        },
      },
    },
  },
  plugins: [],
} satisfies Config;
