import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// PAU·TA Studio: Vite sirve la UI y Tauri la embebe en el WebView nativo.
// El puerto es fijo porque `tauri.conf.json` usa `devUrl: http://localhost:1420`.
export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
  },
  build: {
    target: "es2022",
    sourcemap: true,
  },
});
