import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        primary: { DEFAULT: "#2457D6", foreground: "#FFFFFF" },
        secondary: { DEFAULT: "#EAF0FF", foreground: "#17233B" },
        card: { DEFAULT: "#FFFFFF", foreground: "#17233B" },
        border: "#DCE4F0", foreground: "#17233B", "muted-foreground": "#526077",
        canvas: "#F6F8FC", surface: "#FFFFFF", ink: "#17233B", muted: "#526077",
        line: "#DCE4F0", accent: "#2457D6", "accent-hover": "#1947BB",
        documents: "#335BB5", analysis: "#6946A3", writing: "#9B4B1E", web: "#176C5A",
        success: "#17694D", warning: "#935500", danger: "#B42332"
      },
      fontFamily: { sans: ["Inter", "Arial", "sans-serif"] },
      borderRadius: { card: "16px", control: "10px" },
      maxWidth: { content: "1200px" }
    }
  },
  plugins: []
};
export default config;
